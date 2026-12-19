const assert=require("node:assert/strict");
const http=require("node:http");
const dgram=require("node:dgram");
const fs=require("node:fs");
const path=require("node:path");
const { chromium }=require("playwright");
const candidateRoot=path.resolve(__dirname,"../..");
const baselineRoot=process.env.GYSTE_ICE_BASELINE&&path.resolve(process.env.GYSTE_ICE_BASELINE);
const trees={patch:candidateRoot,main:baselineRoot};
const html=`<!DOCTYPE html><meta charset="utf-8"><section id="a"></section><section id="b"></section><script type="module">
const qp=new URLSearchParams(location.search);
const kind=qp.get('kind');
const pair=qp.get('tree');
const one=pair==="mix-a"?"patch":pair==="mix-b"?"main":pair;
const two=pair==="mix-a"?"main":pair==="mix-b"?"patch":pair;
const [modA,modB]=await Promise.all([one,two].map(engine=>import("/gyste-calls-v02.mjs?engine="+engine)));
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
for(const name of ["a","b"]){
 const host=document.getElementById(name);
 for(const n of ["status","audio","video","accept","reject","end","mute","cam","local","remote","add","pick","approve","deny","extra","note","flip","diag","diagout"]){
  const media=["local","remote","extra"].includes(n);
  const el=document.createElement(media?"video":["status","note","diagout","pick"].includes(n)?"div":"button");
  el.setAttribute("data-call-"+n,"");el.textContent=n;if(media){el.playsInline=true;el.autoplay=true;if(n==="local")el.muted=true;}host.append(el);
 }
}
const Native=window.RTCPeerConnection;
const pcs=[];
window.RTCPeerConnection=function(c){
 const pc=new Native({...c,iceServers:[]}); // isolated local test: explicitly no STUN server
 pc.addEventListener("icecandidate",e=>events.push(["native-ice",!!e.candidate,e.candidate?.address])); pcs.push(pc);return pc;
};
const subscribers=new Map(),initial={},events=[],errors=[];const introduced=new Set();let callId=null;
window.addEventListener("unhandledrejection",e=>errors.push(String(e.reason)));
function bus(uid){
 return {
  from(){ return {select(){return this},eq(){return this},order(){return this},limit(){return this},maybeSingle(){return Promise.resolve({data:null,error:null})},then(r,j){return Promise.resolve({data:[],error:null}).then(r,j)}} },
  rpc:async()=>({data:null,error:null}),
  removeChannel:async()=>{subscribers.delete(uid);return "ok";},
  channel(){return {on(t,o,f){if(o.event==="group-v2")subscribers.set(uid,f);return this},subscribe(f){queueMicrotask(()=>f("SUBSCRIBED"));return this},async send({payload:p}){
    if(p.kind==="ice")return "ok"; // Do not let native candidates bypass the loopback proxy.
    callId=p.id;if(["offer","answer","restart","ice"].includes(p.kind))events.push([p.kind,p.round||0,p.from===a?"a":"b"]);
    if(["offer","answer"].includes(p.kind)&&!p.round)initial[p.kind]=p;
    const rx=subscribers.get(p.to);
    setTimeout(()=>{
      if(p.kind==="offer"&&p.round&&initial[kind]){
        const stale={...initial[kind],sid:crypto.randomUUID()};
        events.push(["injected-"+kind,p.round]);
        subscribers.get(stale.to)?.({payload:stale});
      }
      rx?.({payload:p});
    },0);
    return "ok";
  }}}
 }
}
const calls=[modA.mountGysteGroupCalls({uid:a,peer:b,host:document.querySelector("#a"),valid:()=>true,db:bus(a)}),modB.mountGysteGroupCalls({uid:b,peer:a,host:document.querySelector("#b"),valid:()=>true,db:bus(b)})];
window.ready=true;
window.iceLoopback=async()=>{
 if(!callId||pcs.length!==2||pcs.some(pc=>pc.signalingState!=="stable"))return;
 const native=[];
 for(const pc of pcs){
  const ufrag=pc.localDescription?.sdp?.split(String.fromCharCode(10)).find(l=>l.startsWith("a=ice-ufrag:"))?.slice(12).trim();
  if(!ufrag)return;
  const from=pc.localDescription.type==="offer"?a:b;
  const to=from===a?b:a;
  const found=[...(await pc.getStats()).values()].find(x=>x.type==="local-candidate"&&x.address==="0.0.0.0"&&x.protocol==="udp"&&x.usernameFragment===ufrag);
  if(!found)return;
  native.push({ufrag,from,to,port:found.port});
 }
 const key=native.map(x=>x.ufrag).join(":");
 if(introduced.has(key))return;
 introduced.add(key);
 const addrs=await (await fetch("/pair?a="+native[0].port+"&b="+native[1].port)).json();
 for(let i=0;i<2;i++){
  const {ufrag,from,to}=native[i];
  subscribers.get(to)?.({payload:{id:callId,from,to,v:2,sid:crypto.randomUUID(),kind:"ice",candidate:{candidate:"candidate:1 1 udp 2122260223 127.0.0.1 "+addrs[i]+" typ host ufrag "+ufrag,sdpMid:"0",sdpMLineIndex:0}}});
 }
};
window.restart=()=>{
 const pc=pcs.find(pc=>pc.localDescription?.type==="offer");
 const old=pc.restartIce.bind(pc);
 Object.defineProperty(pc,"connectionState",{configurable:true,get:()=>"disconnected"});
 pc.restartIce=()=>{delete pc.connectionState;old()};
 pc.dispatchEvent(new Event("connectionstatechange"));
};
window.report=async()=>{
 const rows=await Promise.all(pcs.map(async pc=>{
  const stats=await pc.getStats();
  const audio=[...stats.values()].find(x=>x.type==="inbound-rtp"&&(x.kind||x.mediaType)==="audio");
  const transport=[...stats.values()].find(x=>x.type==="transport");
  const pair=stats.get(transport?.selectedCandidatePairId);
  return {sig:pc.signalingState,ice:pc.iceConnectionState,
    local:/a=ice-ufrag:([^\\r\\n]+)/.exec(pc.localDescription?.sdp||"")?.[1],
    remote:/a=ice-ufrag:([^\\r\\n]+)/.exec(pc.remoteDescription?.sdp||"")?.[1],
    transportUfrag:transport?.iceLocalUsernameFragment??null,
    gather:pc.iceGatheringState,allCand:[...stats.values()].filter(x=>x.type==="local-candidate").map(({address,port,protocol,candidateType,usernameFragment})=>({address,port,protocol,candidateType,usernameFragment})),pair:pair?.id??null,candidate:stats.get(pair?.localCandidateId)?.usernameFragment??null,
    packets:audio?.packetsReceived??0,energy:audio?.totalAudioEnergy??0};
 }));
 return {rows,events,errors};
};
</script>`;
(async()=>{
 async function until(page,on,ms){const start=Date.now(); for(;;){const r=await page.evaluate(async()=>{await iceLoopback();return report()});if(on(r))return r;if(Date.now()-start>ms)throw Error(JSON.stringify(r));await page.waitForTimeout(100);}}
 let active=[];
 function drop(){for(const sock of active)sock.close();active=[];}
 const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,"http://127.0.0.1");
  if(u.pathname==="/pair"){
   const ports=["a","b"].map(k=>Number(u.searchParams.get(k)));
   if(ports.some(p=>!Number.isInteger(p)||p<1024||p>65535)){res.statusCode=400;return res.end();}
   const sockets=ports.map(()=>dgram.createSocket("udp4"));
   try{
    await Promise.all(sockets.map(socket=>new Promise((resolve,reject)=>{socket.once("error",reject);socket.bind(0,"127.0.0.1",resolve)})));
    sockets.forEach((socket,i)=>socket.on("message",(buf,r)=>{if(r.address==="127.0.0.1"&&r.port===ports[1-i])sockets[1-i].send(buf,ports[i],"127.0.0.1",()=>{});}));
    active.push(...sockets);
    res.setHeader("Content-Type","application/json");return res.end(JSON.stringify(sockets.map(x=>x.address().port)));
   }catch(e){for(const x of sockets)try{x.close()}catch{};res.statusCode=500;return res.end();}
  }
  if(u.pathname==="/"){res.setHeader("Content-Type","text/html");return res.end(html);}
  if(!/^\/gyste-[\w-]+\.mjs$/.test(u.pathname)){res.statusCode=404;return res.end();}
  try{
   const source=u.searchParams.get("engine")||"patch";
   const body=fs.readFileSync(path.join(trees[source],u.pathname));
   res.setHeader("Content-Type","text/javascript");
   return res.end(body);
  }catch{res.statusCode=404;return res.end();}
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 let b;
 try {
 const executablePath=process.env.CHROMIUM_BIN||process.env.GYSTE_CHROMIUM_EXE||(fs.existsSync("/opt/pw-browsers/chromium")?"/opt/pw-browsers/chromium":await require("@sparticuz/chromium").executablePath());
 b=await chromium.launch({executablePath,args:["--no-sandbox","--disable-dev-shm-usage","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--allow-loopback-in-peer-connection","--force-webrtc-ip-handling-policy=default","--disable-features=WebRtcHideLocalIpsWithMdns"]});
 for(const [tree,kind] of [...(baselineRoot?[["main","offer"],["main","answer"],["mix-a","answer"],["mix-b","offer"]]:[]),["patch","offer"],["patch","answer"],["patch","none"]]){
  drop(); const expectsRecovery=tree!=="main";
  const page=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const pageErrors=[];page.on("pageerror",e=>pageErrors.push(String(e)));
  const url="http://127.0.0.1:"+server.address().port+"/?tree="+tree+"&kind="+kind;
  await page.goto(url);
  await page.waitForFunction(()=>window.ready,{},{timeout:5000});
  await page.locator("#a [data-call-audio]").tap();
  await page.locator("#b [data-call-accept]").tap();
  const before=await until(page,({rows})=>rows.length===2&&rows.every(x=>["connected","completed"].includes(x.ice)&&x.packets>10&&x.energy>0),9000);
  drop();
  await page.waitForTimeout(500);
  const cut=await page.evaluate(()=>report());
  await page.waitForTimeout(350);
  const stopped=await page.evaluate(()=>report());
  assert.deepEqual(stopped.rows.map(x=>x.packets),cut.rows.map(x=>x.packets),"old link must stop delivering media");
  await page.evaluate(()=>restart());
  await until(page,({events})=>events.some(x=>x[0]==="offer"&&x[1]===1),12000);
  if(expectsRecovery){
   await until(page,({rows})=>rows.length===2&&rows.every((x,i)=>x.sig==="stable"&&["connected","completed"].includes(x.ice)&&x.local!==before.rows[i].local&&x.remote!==before.rows[i].remote&&x.pair&&x.pair!==before.rows[i].pair&&x.packets>before.rows[i].packets+10&&x.energy>before.rows[i].energy),8500);
  }else await page.waitForTimeout(1250);
  const firstAfter=await page.evaluate(()=>report());
  const after=expectsRecovery?await until(page,({rows})=>rows.every((x,i)=>x.pair===firstAfter.rows[i].pair&&x.candidate===x.local&&x.packets>firstAfter.rows[i].packets+15&&x.energy>firstAfter.rows[i].energy),3000):firstAfter;
  if(tree==="main")assert.deepEqual(after.rows.map(x=>x.packets),stopped.rows.map(x=>x.packets));

  if(kind!=="none")assert.ok(after.events.some(x=>x[0]==="injected-"+kind));
  if(tree==="main")assert.ok(after.rows.some(x=>x.sig==="have-local-offer"),"baseline unexpectedly accepts current answer");
  assert.deepEqual([...pageErrors,...after.errors],[],"unexpected browser errors");
  console.log(JSON.stringify({tree,kind,before:before.rows.map(x=>x.packets),stopped:stopped.rows.map(x=>x.packets),firstAfter:firstAfter.rows.map(x=>x.packets),after:after.rows.map(x=>x.packets),newPair:after.rows.map((x,i)=>x.pair!==before.rows[i].pair)}));
  await page.close();
 }
 }finally{drop();await b?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
