"""Actual WebRTC/audio in Chromium, simulated private signaling/DB."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

SCENARIO = r"""
async ({path,loss,speed}) => {
  const RealPC=RTCPeerConnection, pcs=[], remoteApplies=[];
  // Media transport is real Chromium WebRTC over UDP loopback only.
  // Never query a public STUN server or production database from this test.
  window.RTCPeerConnection=function(){
    const pc=new RealPC({iceServers:[]}), slot=pcs.push(pc)-1;
    remoteApplies[slot]=0;
    const setRemote=pc.setRemoteDescription.bind(pc);
    pc.setRemoteDescription=(...args)=>{remoteApplies[slot]++;return setRemote(...args);};
    return pc;
  };
  const realInterval=window.setInterval.bind(window);
  // Only virtualize the cadence of the ready signal, not browser ICE or RTP.
  window.setInterval=(cb,delay,...args)=>realInterval(cb,delay===2500?speed:delay,...args);
  const a="00000000-0000-4000-8000-000000000001", b="00000000-0000-4000-8000-000000000002";
  const {mountGysteGroupCalls:mount}=await import("/"+path);
  const acc={a:0,b:0}, totals={offer:0,answer:0,accept:0,ready:0,ice:0}, sdp={offer:[],answer:[]};
  const store=new Map(), listeners=new Map();
  let selectedCall=null;
  function channel(id){
    const cb={};
    listeners.set(id,cb);
    return {
      on(_event,{event},fn){cb[event]=fn;return this;},
      subscribe(fn){queueMicrotask(()=>fn("SUBSCRIBED"));return this;},
      async send({event,payload}){
        const {kind,to}=payload;
        if(kind in totals){
          totals[kind]++;
          if(sdp[kind])sdp[kind].push(payload.sdp);
          if(totals[kind]===1&&loss===kind)return "ok";
          if(totals[kind]===1&&loss===kind+"-ack")return "timed out";
        }
        queueMicrotask(()=>listeners.get(to)?.[event]?.({payload}));
        return "ok";
      }
    };
  }
  function db(id){return {
    channel(){return channel(id);},removeChannel(){},
    from(table){
      const params={};
      const q={
        select(){return this;},gt(){return this;},order(){return this;},limit(){return this;},
        eq(key,value){params[key]=value;return this;},
        then(fn){fn({data:[],error:null});},
        async maybeSingle(){
          if(table==="gyste_call_invites"){
            return {data:params.call_id?store.get(params.call_id)||null:[...store.values()].find(x=>x.caller_id===params.caller_id&&x.recipient_id===params.recipient_id&&x.status===params.status)||null,error:null};
          }
          return {data:null,error:null};
        }
      };return q;
    }
  };}
  function host(uid,peer,label){
    const el=document.createElement("div");
    for(const n of "status audio video accept reject end mute cam local remote add pick approve deny extra note flip diag diagout".split(" ")){
      const item=document.createElement(["local","remote","extra"].includes(n)?"video":n==="status"?"p":"button");
      item.dataset["call"+n[0].toUpperCase()+n.slice(1)]="";
      if(item.tagName==="VIDEO"){item.playsInline=true; item.muted=n==="local";}
      el.appendChild(item);
    }
    el.addEventListener("gyste-call-start",({detail})=>{
      selectedCall=detail.id;
      store.set(detail.id,{caller_id:uid,recipient_id:peer,call_id:detail.id,video:detail.video,status:"pending",expires_at:new Date(Date.now()+45000).toISOString()});
    });
    el.addEventListener("gyste-call-accepted",({detail})=>{
      acc[label]++;const row=store.get(detail.id);if(row)row.status="accepted";
    });
    document.body.append(el);
    const ctrl=mount({uid,peer,host:el,db:db(uid),valid:()=>true});
    return {get:n=>el.querySelector("[data-call-"+n+"]"),ctrl};
  }
  const A=host(a,b,"a"),B=host(b,a,"b");
  await new Promise(r=>setTimeout(r,25));
  A.get("audio").click();
  const started=Date.now();
  while(B.get("accept").hidden && Date.now()-started<1800)await new Promise(r=>setTimeout(r,25));
  B.get("accept").click();
  let audio=[0,0], status=[];
  for(let i=0;i<60;i++){
    await new Promise(r=>setTimeout(r,100));
    status=[A.get("status").textContent,B.get("status").textContent];
    if(pcs.length!==2)continue;
    audio=await Promise.all(pcs.map(async p=>[...(await p.getStats()).values()].reduce((v,x)=>v+(x.type==="inbound-rtp"&&x.kind==="audio"?x.packetsReceived:0),0)));
    if(audio.every(x=>x>=4))break;
  }
  const result={audio,status,totals,rawSame:Object.values(sdp).every(xs=>xs.every(x=>x===xs[0])),remoteApplies,accepts:acc.b,server:store.get(selectedCall)?.status??null};
  A.ctrl.dispose();B.ctrl.dispose();return result;
}
"""

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if self.path == "/__call_fixture":
            body = b"<!doctype html><meta charset=utf-8><title>Call signaling fixture</title>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html;charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()

def run(case, url, chromium):
    path, loss, expected = case
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chromium, headless=True,
            args=["--no-sandbox","--allow-loopback-in-peer-connection","--disable-features=WebRtcHideLocalIpsWithMdns","--disable-dev-shm-usage","--use-fake-device-for-media-stream",
                  "--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
        ctx=browser.new_context(permissions=["microphone"])
        page=ctx.new_page()
        page.goto(url+"/__call_fixture")
        actual=page.evaluate(SCENARIO,dict(path=path,loss=loss,speed=550))
        browser.close()
    connected=min(actual["audio"], default=0)>=4
    assert connected==expected,(case,actual)
    assert actual["rawSame"],(case,actual)
    assert max(actual["remoteApplies"], default=0) <= 1,(case,actual)
    if expected:
        assert actual["remoteApplies"] == [1,1],(case,actual)
    assert actual["server"] == ("pending" if loss == "accept-ack" and not expected else "accepted"),(case,actual)
    return {"variant":path,"dropped":loss,"connected":connected,**actual}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", help="Path to installed Chromium; omit to use Playwright Chromium.")
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="Directory holding the engine and its modules.")
    parser.add_argument("--candidate", default="gyste-calls-v02.mjs")
    parser.add_argument("--baseline", help="Optional original module filename in the same root.")
    parser.add_argument("--include-accept-patch",action="store_true")
    parser.add_argument("--jobs", type=int, default=2)
    args=parser.parse_args()
    for name in (args.candidate,args.baseline):
        if name and (Path(name).name != name or not (args.root / name).is_file()):
            parser.error(f"Engine module not found under --root: {name}")
    httpd=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(args.root)))
    Thread(target=httpd.serve_forever,daemon=True).start()
    cases=[(args.candidate,"none",True)]
    if args.baseline:
        cases.append((args.baseline,"none",True))
    losses=["offer","answer","offer-ack","answer-ack"]
    if args.include_accept_patch:
        losses.append("accept-ack")
    for loss in losses:
        if args.baseline:
            cases.append((args.baseline,loss,False))
        cases.append((args.candidate,loss,True))
    try:
        with ThreadPoolExecutor(args.jobs) as pool:
            for record in pool.map(lambda case:run(case,"http://127.0.0.1:"+str(httpd.server_port),args.chromium),cases):
                print(json.dumps(record,ensure_ascii=False),flush=True)
    finally:
        httpd.shutdown()

if __name__=="__main__":
    main()
