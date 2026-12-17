"""Camera toggle/flip regression: real Chromium camera, rendering, and WebRTC over loopback."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
from gyste_call_initial_signaling import Handler

SCENARIO = r"""
async ({path,mode}) => {
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  let releaseFlip=null, observed=null, watched=false;
  const NativeReplace=RTCRtpSender.prototype.replaceTrack;
  RTCRtpSender.prototype.replaceTrack=async function(track){
    if(watched && this.track?.kind==="video" && track?.kind==="video"){
      watched=false;observed={replacementEnabledWhileWaiting:track.enabled};
      await new Promise(resolve=>{releaseFlip=resolve;});
    }
    return NativeReplace.call(this,track);
  };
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
  A.get("video").click();
  const started=Date.now();
  while(B.get("accept").hidden && Date.now()-started<1800)await new Promise(r=>setTimeout(r,25));
  B.get("accept").click();
  const receiveStats=async()=>await Promise.all(pcs.map(async p=>[...(await p.getStats()).values()].reduce((v,x)=>{
    if(x.type==="inbound-rtp"&&x.kind==="audio")v.audio+=x.packetsReceived||0;
    if(x.type==="inbound-rtp"&&x.kind==="video")v.video+=x.framesDecoded||0;
    return v;
  },{audio:0,video:0})));
  const initialTrack=A.get("local").srcObject?.getVideoTracks()[0];
  const canvas=document.createElement("canvas");canvas.width=32;canvas.height=24;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  const image=()=>{
    const el=B.get("remote");
    if(!el.videoWidth)return {lit:0,signature:0};
    ctx.drawImage(el,0,0,32,24);
    const rgba=ctx.getImageData(0,0,32,24).data;
    let lit=0,signature=0;
    for(let i=0;i<rgba.length;i+=4){
      if(rgba[i]+rgba[i+1]+rgba[i+2]>90)lit++;
      signature=(Math.imul(signature,31)+rgba[i]+rgba[i+1]*4+rgba[i+2]*16)|0;
    }
    return {lit,signature};
  };
  let before;
  for(let i=0;i<60;i++){
    await wait(100);before=await receiveStats();
    if(before.length===2&&before.every(x=>x.audio>=8&&x.video>=8)&&image().lit>=20)break;
  }
  if(before?.length!==2||!before.every(x=>x.audio>=8&&x.video>=8)||image().lit<20)throw Error("Initial duplex audio and moving video are required");
  if(mode==="on")A.get("cam").click(); // camera initially off for the on-race
  watched=true;A.get("flip").click();
  for(let i=0;i<80&&!releaseFlip;i++)await wait(25);
  if(!releaseFlip)throw Error("Browser never began the real replacement");
  // While replaceTrack is awaiting, the camera button must still work.
  if(mode!=="steady")A.get("cam").click();
  const intent=A.get("local").srcObject.getVideoTracks()[0].enabled;
  releaseFlip();let track=initialTrack;
  for(let i=0;i<80&&track===initialTrack;i++){
    await wait(25);track=A.get("local").srcObject.getVideoTracks()[0];
  }
  if(track===initialTrack)throw Error("Browser never adopted a replacement");
  await wait(1200);
  const pictures=[];
  for(let i=0;i<6;i++){await wait(120);pictures.push(image());}
  const after=await receiveStats();
  const result={mode,intent,trackEnabled:track.enabled,oldStopped:initialTrack.readyState==="ended",
    senderOwnsTrack:pcs.some(pc=>pc.getSenders().some(s=>s.track===track)),
    before,after,pictures,status:[A.get("status").textContent,B.get("status").textContent],...observed};
  A.ctrl.dispose();B.ctrl.dispose();return result;
}

"""

def run(case, url, chromium):
    path, mode, candidate = case
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chromium, headless=True,
            args=["--no-sandbox", "--allow-loopback-in-peer-connection",
                "--disable-features=WebRtcHideLocalIpsWithMdns", "--disable-dev-shm-usage",
                "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
                "--autoplay-policy=no-user-gesture-required"])
        page = browser.new_context(permissions=["microphone", "camera"]).new_page()
        page.goto(url + "/__call_fixture")
        r = page.evaluate(SCENARIO, dict(path=path, mode=mode))
        browser.close()
    assert r["oldStopped"] and r["senderOwnsTrack"], (case, r)
    assert all(after["audio"] - before["audio"] >= 20 for before, after in zip(r["before"], r["after"])), (case, r)
    assert all(s.startswith("Conectado") for s in r["status"]), (case, r)
    assert r["intent"] == (mode != "off"), (case, r)
    assert r["trackEnabled"] == (r["intent"] if candidate else not r["intent"]), (case, r)
    if candidate:
        assert not r["replacementEnabledWhileWaiting"], (case, r)
    if r["trackEnabled"]:
        assert all(p["lit"] >= 20 for p in r["pictures"]), (case, r)
        assert len({p["signature"] for p in r["pictures"]}) >= 2, (case, r)
        assert all(after["video"] - before["video"] >= 8 for before, after in zip(r["before"], r["after"])), (case, r)
    else:
        assert all(p["lit"] == 0 for p in r["pictures"]), (case, r)
    return dict(path=path, **r)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium")
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--baseline", help="Optional original engine filename next to candidate.")
    parser.add_argument("--jobs", type=int, default=2)
    args = parser.parse_args()
    if args.baseline and (Path(args.baseline).name != args.baseline or
                          not (args.root / args.baseline).is_file()):
        parser.error("Baseline must be an engine module in --root")
    candidate = "gyste-calls-v02.mjs"
    cases = [(candidate, m, True) for m in ["off", "on", "steady"]]
    if args.baseline:
        cases += [(args.baseline, m, False) for m in ["off", "on"]]
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(args.root)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with ThreadPoolExecutor(args.jobs) as pool:
            for outcome in pool.map(lambda case: run(case, "http://127.0.0.1:" + str(server.server_port), args.chromium), cases):
                print(json.dumps(outcome, ensure_ascii=False), flush=True)
    finally:
        server.shutdown()

if __name__ == "__main__":
    main()
