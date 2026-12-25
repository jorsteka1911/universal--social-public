"""Call startup regression: synthetic signaling/users with real local Chromium WebRTC."""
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
async ({path,loss,speed,mode='normal'}) => {
  let mediaAsked=0, invited=0, joined=0, starts=0, earlyStarts=0, ends=0;
  let letAJoin=null,removed=0,aCreates=0,staleCallbacks=0,oldA=null;
  const getMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=async constraints=>{
    mediaAsked++;
    if(mode==="denied")throw new DOMException("Denied by test","NotAllowedError");
    return getMedia(constraints);
  };
  if(mode==="timeout"||mode==="callee-query-stalled"||mode==="block-hung"||mode==="callee-block-hung") {
    const timeout=window.setTimeout.bind(window);
    window.setTimeout=(cb,ms,...a)=>timeout(cb,ms===12000?180:(mode==="callee-query-stalled"||mode==="block-hung"||mode==="callee-block-hung")&&(ms===10000||ms===14000)?220:ms,...a);
  }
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
  window.setInterval=(cb,delay,...args)=>realInterval(cb,delay===2500?speed:["callee-closed","callee-query-stalled"].includes(mode)&&delay===4000?200:delay,...args);
  const a="00000000-0000-4000-8000-000000000001", b="00000000-0000-4000-8000-000000000002";
  const {mountGysteGroupCalls:mount}=await import("/"+path);
  const acc={a:0,b:0}, totals={offer:0,answer:0,accept:0,ready:0,ice:0}, sdp={offer:[],answer:[]};
  const store=new Map(), listeners=new Map();
  let selectedCall=null,bCreates=0,bReads=0,aborts=0,lateRead=null,blockReads=0,blockAborts=0,blockLate=[],blockHealthy=false;
  function channel(id){
    const cb={};
    if(id===a)aCreates++;else bCreates++;
    listeners.set(id,cb);
    return {
      on(_event,{event},fn){cb[event]=fn;return this;},
      subscribe(fn){
        if(id===b&&mode==="callee-closed"){
          queueMicrotask(()=>fn(bCreates===1?"CLOSED":"SUBSCRIBED"));
        }else if(id===a&&mode.startsWith("closed")){
          if(aCreates===1){oldA={fn,cb};queueMicrotask(()=>fn("CLOSED"));}
          else if(mode==="closed-retry"&&aCreates===2)queueMicrotask(()=>fn("CLOSED"));
          else queueMicrotask(()=>fn("SUBSCRIBED"));
        }else if(id===a&&mode!=="normal"&&mode!=="denied"&&mode!=="callee-closed"&&mode!=="callee-query-stalled"&&mode!=="block-hung"&&mode!=="callee-block-hung"){
          joined++;letAJoin=()=>fn("SUBSCRIBED");
          if(mode==="rejoin")queueMicrotask(()=>fn("TIMED_OUT"));
        }else queueMicrotask(()=>fn("SUBSCRIBED"));
        return this;
      },
      async send({event,payload}){
        const {kind,to}=payload;
        if(kind==="invite"){invited++;if(["callee-closed","callee-query-stalled"].includes(mode))return "ok";}
        if(kind==="end")ends++;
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
    channel(){return channel(id);},async removeChannel(){
      if(id===a)removed++;
      await new Promise(r=>setTimeout(r,20));
      return mode==="closed-cleanup-error"&&id===a&&removed===1?"timed out":"ok";
    },
    from(table){
      const params={};let signal;
      const q={
        abortSignal(s){signal=s;return this;},select(){return this;},gt(){return this;},order(){return this;},limit(){return this;},
        eq(key,value){params[key]=value;return this;},
        then(fn){
          if(table==="gyste_blocks"&&((id===a&&mode==="block-hung")||(id===b&&mode==="callee-block-hung"))){
            blockReads++;if(!blockHealthy){signal?.addEventListener("abort",()=>blockAborts++,{once:true});blockLate.push(fn);return;}
          }
          fn({data:[],error:null});
        },
        async maybeSingle(){
          if(table==="gyste_call_invites"){
            if(id===b&&mode==="callee-query-stalled"&&++bReads===1){signal?.addEventListener("abort",()=>aborts++,{once:true});return new Promise(r=>{lateRead=r;});}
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
      selectedCall=detail.id;starts++;if(!mediaAsked)earlyStarts++;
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
  const before=A.get("audio").disabled;
  A.get("audio").click();
  const earlyStatus=A.get("status").textContent;
  if(mode==="cancel"){
    await new Promise(r=>setTimeout(r,45));
    A.get("end").click();
    letAJoin();
    await new Promise(r=>setTimeout(r,140));
    const result={before,mediaAsked,invited,starts,earlyStarts,ends,joined,status:A.get("status").textContent,enabled:!A.get("audio").disabled};
    A.ctrl.dispose();B.ctrl.dispose();return result;
  }
  if(mode==="closed-retry"||mode==="closed-cleanup-error"){
    await new Promise(r=>setTimeout(r,150));
    window.initialAttempt={status:A.get("status").textContent,enabled:!A.get("audio").disabled,uninvited:!starts&&!mediaAsked&&!invited};
    A.get("audio").click();
  }
  if(mode==="block-hung"){
    await new Promise(r=>setTimeout(r,350));
    const status=A.get("status").textContent,enabled=!A.get("audio").disabled,uninvited=!starts&&!mediaAsked&&!invited;
    window.initialAttempt={status,enabled,uninvited,blockReads,blockAborts};
    blockHealthy=true;A.get("audio").click();
    // Late stale blocked row from first timed-out lookup must not overwrite new result.
    if(enabled)for(const late of blockLate)late({data:[{blocked_id:b}],error:null});
  }
  if(mode==="timeout"){
    await new Promise(r=>setTimeout(r,310));
    const status=A.get("status").textContent;
    const enabled=!A.get("audio").disabled, uninvited=!starts&&!mediaAsked&&!invited;
    letAJoin();
    await new Promise(r=>setTimeout(r,40));
    A.get("audio").click();
    window.initialAttempt={status,enabled,uninvited};
  }
  if(mode==="slow"||mode==="rejoin"){
    await new Promise(r=>setTimeout(r,160));
    letAJoin();
  }
  if(mode==="denied"){
    await new Promise(r=>setTimeout(r,140));
    const result={before,mediaAsked,invited,starts,earlyStarts,ends,joined,status:A.get("status").textContent,enabled:!A.get("audio").disabled};
    A.ctrl.dispose();B.ctrl.dispose();return result;
  }
  if(mode.startsWith("closed")){
    await new Promise(r=>setTimeout(r,100));
    if(oldA){oldA.fn("CLOSED");if(selectedCall)oldA.cb["group-v2"]?.({payload:{id:selectedCall,from:b,to:a,kind:"end",v:2}});staleCallbacks++;}
  }
  const started=Date.now();
  while(B.get("accept").hidden && Date.now()-started<1800)await new Promise(r=>setTimeout(r,25));
  const calleeRecovered=!B.get("accept").hidden, calleeCreatesBeforeAccept=bCreates;
  B.get("accept").click();
  if(mode==="callee-block-hung"){
    await new Promise(r=>setTimeout(r,350));
    window.initialAttempt={status:B.get("status").textContent,enabled:!B.get("accept").hidden,uninvited:acc.b===0&&mediaAsked===1,blockReads,blockAborts};
    blockHealthy=true;B.get("accept").click();
    for(const late of blockLate)late({data:[{blocked_id:a}],error:null});
  }
  if(calleeRecovered&&lateRead&&selectedCall)lateRead({data:{...store.get(selectedCall),call_id:crypto.randomUUID(),status:"pending"},error:null});
  let audio=[0,0], status=[];
  for(let i=0;i<60;i++){
    await new Promise(r=>setTimeout(r,100));
    status=[A.get("status").textContent,B.get("status").textContent];
    if(pcs.length!==2)continue;
    audio=await Promise.all(pcs.map(async p=>[...(await p.getStats()).values()].reduce((v,x)=>v+(x.type==="inbound-rtp"&&x.kind==="audio"?x.packetsReceived:0),0)));
    if(audio.every(x=>x>=4))break;
  }
  const result={before,earlyStatus,joined,removed,aCreates,bCreates,bReads,aborts,blockReads,blockAborts,calleeRecovered,calleeCreatesBeforeAccept,staleCallbacks,mediaAsked,invited,starts,earlyStarts,initialAttempt:window.initialAttempt??null,audio,status,totals,rawSame:Object.values(sdp).every(xs=>xs.every(x=>x===xs[0])),remoteApplies,accepts:acc.b,server:store.get(selectedCall)?.status??null};
  A.ctrl.dispose();B.ctrl.dispose();return result;
}

"""

def run(case, url, chromium):
    path, mode, loss = case
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chromium, headless=True,
            args=["--no-sandbox", "--allow-loopback-in-peer-connection",
                "--disable-features=WebRtcHideLocalIpsWithMdns", "--disable-dev-shm-usage",
                "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
                "--autoplay-policy=no-user-gesture-required"])
        page = browser.new_context(permissions=["microphone"]).new_page()
        page.goto(url + "/__call_fixture")
        r = page.evaluate(SCENARIO, dict(path=path, mode=mode, loss=loss, speed=550))
        browser.close()
    if path == "gyste-calls-v02.mjs":
        assert not r["before"] and not r["earlyStarts"], (case, r)
        if mode in ("denied", "cancel"):
            assert r["enabled"] and not r["starts"] and not r["invited"] and not r["ends"], (case, r)
            if mode == "denied":
                assert r["mediaAsked"] == 1 and "Permite el micrófono" in r["status"], (case, r)
            else:
                assert not r["mediaAsked"], (case, r)
        else:
            assert r["starts"] == r["invited"] == r["accepts"] == 1, (case, r)
            assert min(r["audio"], default=0) >= 4 and r["rawSame"] and r["remoteApplies"] == [1,1], (case, r)
        if mode=="callee-query-stalled":
            assert r["aborts"]==1 and r["bReads"]>=2 and r["calleeRecovered"], (case,r)
        if mode=="callee-closed":
            assert r["calleeRecovered"] and r["calleeCreatesBeforeAccept"]==1 and r["bCreates"]==2, (case,r)
        if mode.startswith("closed"):
            assert r["aCreates"] == (3 if mode=="closed-retry" else 2) and r["removed"] == r["aCreates"]-1+(mode=="closed-cleanup-error") and r["staleCallbacks"]==1, (case,r)
        if mode in ("block-hung","callee-block-hung"):
            initial=r["initialAttempt"]
            assert initial["enabled"] and initial["uninvited"] and "seguridad" in initial["status"] and initial["blockReads"]==1 and initial["blockAborts"]==1,(case,r)
        if mode in ("timeout","closed-retry","closed-cleanup-error"):
            initial = r["initialAttempt"]
            assert "No se pudo conectar" in initial["status"] and initial["uninvited"] and initial["enabled"], (case, r)
    elif mode in ("slow", "rejoin"):
        assert r["before"] and not r["starts"] and not r["invited"], (case, r)
    elif mode == "denied":
        assert r["starts"] == 1 and r["earlyStarts"] == 1 and not r["invited"], (case, r)
    return dict(path=path, mode=mode, loss=loss, **r)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium")
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--baseline", help="Optional original module filename alongside the candidate.")
    parser.add_argument("--jobs", type=int, default=2)
    args = parser.parse_args()
    if args.baseline and (Path(args.baseline).name != args.baseline or
                          not (args.root / args.baseline).is_file()):
        parser.error("Baseline must be a module in --root")
    candidate = "gyste-calls-v02.mjs"
    cases = [(candidate, m, "none") for m in ["normal", "slow", "rejoin", "denied", "cancel", "timeout", "closed", "closed-retry", "closed-cleanup-error", "callee-closed","callee-query-stalled", "block-hung","callee-block-hung"]]
    cases += [(candidate, "normal", l) for l in ["offer", "answer", "offer-ack", "answer-ack", "accept-ack"]]
    if args.baseline:
        cases += [(args.baseline, m, "none") for m in ["slow", "rejoin", "denied"]]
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
