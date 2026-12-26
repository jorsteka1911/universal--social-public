"""Overlapping Realtime/ICE interruption: real Chromium RTP and ICE, injected state events."""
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
async ({path,mode,callerPath}) => {
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const channels=new Map();
  let restartCalls=0, acceptedAnswer=false, phase="initial", forced=false;
  const nativeState=Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype,"connectionState").get;
  const iceOfferFragments=[];
  const ends=[],restartAnswers=[];let answerReceivedAt=null;
  const ufrag=sdp=>sdp?.match(/^a=ice-ufrag:(.+)$/m)?.[1]?.trim();
  const RealPC=RTCPeerConnection, pcs=[], remoteApplies=[];
  // Media transport is real Chromium WebRTC over UDP loopback only.
  // Never query a public STUN server or production database from this test.
  window.RTCPeerConnection=function(){
    const pc=new RealPC({iceServers:[]}), slot=pcs.push(pc)-1;
    Object.defineProperty(pc,"connectionState",{get(){
      const native=nativeState.call(pc);
      return forced&&native!=="closed"?"disconnected":native;
    }});
    const restartIce=pc.restartIce.bind(pc);
    pc.restartIce=()=>{restartCalls++;restartIce();};
    remoteApplies[slot]=0;
    const setRemote=pc.setRemoteDescription.bind(pc);
    pc.setRemoteDescription=async(...args)=>{
      remoteApplies[slot]++;
      await setRemote(...args);
      if(phase==="restart"&&args[0]?.type==="answer"&&restartCalls>0){acceptedAnswer=true;answerReceivedAt=performance.now();}
    };
    return pc;
  };
  const a="00000000-0000-4000-8000-000000000001", b="00000000-0000-4000-8000-000000000002";
  const {mountGysteGroupCalls:mount}=await import("/"+path);
  const callerMount=callerPath?(await import("/"+callerPath)).mountGysteGroupCalls:mount;
  const acc={a:0,b:0}, totals={offer:0,answer:0,accept:0,ready:0,ice:0}, sdp={offer:[],answer:[]};
  const store=new Map(), listeners=new Map();
  let selectedCall=null;
  function channel(id){
    const cb={};
    listeners.set(id,cb);
    return {
      on(_event,{event},fn){cb[event]=fn;return this;},
      subscribe(fn){channels.set(id,fn);queueMicrotask(()=>fn("SUBSCRIBED"));return this;},
      async send({event,payload}){
        const {kind,to}=payload;
        if(kind==="offer")iceOfferFragments.push(ufrag(payload.sdp));
        if(kind==="end")ends.push(payload.id);
        if(kind==="answer"&&phase==="restart"&&payload.round>0){
          restartAnswers.push({round:payload.round,sdp:payload.sdp});
          if(restartAnswers.length===1&&["recover-answer-lost","hangup-answer-retry"].includes(mode))return "ok";
          if(restartAnswers.length===1&&mode==="recover-answer-ack"){
            queueMicrotask(()=>listeners.get(to)?.[event]?.({payload}));return "timed out";
          }
        }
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
    const ctrl=(label==="a"?callerMount:mount)({uid,peer,host:el,db:db(uid),valid:()=>true});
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
  const real=()=>pcs.map(pc=>nativeState.call(pc));
  let before;
  for(let i=0;i<60;i++){
    await wait(100);before=await receiveStats();
    if(before.length===2&&before.every(x=>x.audio>=8&&x.video>=8))break;
  }
  if(before?.length!==2||!before.every(x=>x.audio>=8&&x.video>=8))throw Error("Initial duplex audio/video required");
  const initialFragment=iceOfferFragments.at(-1);
  // Only trigger/recovery decisions see the synthetic state. Media transport,
  // SDP, actual ICE gathering/negotiation and decoded packets are Chromium's.
  forced=true;phase="restart";const restartStarted=performance.now();
  pcs.forEach(pc=>pc.dispatchEvent(new Event("connectionstatechange")));
  const error=mode==="closed"?"CLOSED":"CHANNEL_ERROR";
  channels.get(a)(error);channels.get(b)(error);
  const during=[!A.get("end").hidden,!B.get("end").hidden];
  if(mode==="hangup")A.get("end").click();
  if(mode!=="closed"){
    await wait(180);
    channels.get(a)("SUBSCRIBED");channels.get(b)("SUBSCRIBED");
  }
  let after=null, afterNegotiation=null;
  if(mode==="hangup-answer-retry"){
    for(let i=0;i<60&&restartAnswers.length===0;i++)await wait(100);
    B.get("end").click();await wait(2200);
  }else if(mode.startsWith("recover")&&during.every(Boolean)){
    for(let i=0;i<60&&!acceptedAnswer;i++)await wait(100);
    afterNegotiation=await receiveStats();
    if(acceptedAnswer)forced=false;
    for(let i=0;i<30;i++){
      await wait(100);after=await receiveStats();
      if(acceptedAnswer&&real().every(s=>s==="connected")&&after.every((x,j)=>x.audio-afterNegotiation[j].audio>=10&&x.video-afterNegotiation[j].video>=4))break;
    }
    if(mode==="recover-answer-ack")await wait(1700);
  }else await wait(2000); // exceeds the first ICE retry delay; ended calls must not restart.
  const result={mode,during,before,after,afterNegotiation,real:real(),restartCalls,initialFragment,
    latestFragment:iceOfferFragments.at(-1),acceptedAnswer,ends:ends.length,answerMs:answerReceivedAt===null?null:Math.round(answerReceivedAt-restartStarted),restartAnswers:restartAnswers.length,sameAnswer:restartAnswers.every(x=>x.round===restartAnswers[0]?.round&&x.sdp===restartAnswers[0]?.sdp),remoteApplies,
    endVisible:[!A.get("end").hidden,!B.get("end").hidden]};
  A.ctrl.dispose();B.ctrl.dispose();return result;
}

"""

def run(case, url, chromium):
    path, mode, candidate, *mixed = case
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chromium, headless=True,
            args=["--no-sandbox", "--allow-loopback-in-peer-connection",
                "--disable-features=WebRtcHideLocalIpsWithMdns", "--disable-dev-shm-usage",
                "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
                "--autoplay-policy=no-user-gesture-required"])
        page = browser.new_context(permissions=["microphone", "camera"]).new_page()
        page.goto(url + "/__call_fixture")
        r = page.evaluate(SCENARIO, dict(path=path, mode=mode,callerPath=mixed[0] if mixed else None))
        browser.close()
    if candidate and mode.startswith("recover"):
        assert r["during"]==[True,True] and r["endVisible"]==[True,True], (case,r)
        assert r["restartCalls"]==1 and r["acceptedAnswer"] and r["real"]==["connected","connected"], (case,r)
        assert r["initialFragment"] and r["latestFragment"]!=r["initialFragment"], (case,r)
        assert all(after["audio"]-reference["audio"]>=10 and after["video"]-reference["video"]>=4
            for reference,after in zip(r["afterNegotiation"], r["after"])), (case,r)
        assert r["ends"]==0, (case,r)
        if mode.startswith("recover-answer-"):
            assert r["restartAnswers"]==2 and r["sameAnswer"] and r["remoteApplies"]==[2,2] and r["answerMs"]<6000,(case,r)
    elif mode=="hangup-answer-retry":
        assert r["restartAnswers"]==1 and not r["acceptedAnswer"] and r["endVisible"]==[False,False] and r["real"]==["closed","closed"],(case,r)
    elif not candidate and mode=="recover-answer-lost":
        assert not r["acceptedAnswer"] and r["restartAnswers"]==1 and r["restartCalls"]==1,(case,r)
    else:
        assert r["during"]==([True,True] if mode=="hangup" else [False,False]), (case,r)
        assert r["endVisible"]==[False,False] and r["real"]==["closed","closed"], (case,r)
        assert r["restartCalls"]==0 and not r["acceptedAnswer"], (case,r)
    return dict(path=path, callerPath=mixed[0] if mixed else path, **r)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium")
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--baseline", help="Optional original engine filename next to candidate.")
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("--mixed-caller", help="Optional previous engine filename to use at the offering peer.")
    args = parser.parse_args()
    if args.baseline and (Path(args.baseline).name != args.baseline or
                          not (args.root / args.baseline).is_file()):
        parser.error("Baseline must be an engine module in --root")
    candidate = "gyste-calls-v02.mjs"
    cases = [(candidate, m, True) for m in ["recover", "hangup", "closed","recover-answer-lost","recover-answer-ack","hangup-answer-retry"]]
    if args.baseline:
        cases += [(args.baseline, m, False) for m in ["recover", "closed"]]
    if args.mixed_caller:
        if Path(args.mixed_caller).name!=args.mixed_caller or not (args.root/args.mixed_caller).is_file():
            parser.error("Previous engine must be in --root")
        cases += [(candidate,"recover-answer-lost",True,args.mixed_caller),(candidate,"recover-answer-ack",True,args.mixed_caller)]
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
