// Run: node tests/browser/call-microphone-recovery.cjs (Playwright + Chromium).
// Local signaling and UDP relay; uses real browser WebRTC with generated A/V.
const assert=require("node:assert/strict");
const http=require("node:http");
const dgram=require("node:dgram");
const fs=require("node:fs");
const path=require("node:path");
const { chromium }=require("playwright");
const base=path.resolve(__dirname,"../..");
const entry=fs.readFileSync(path.join(base,"index.html"),"utf8");
const panel=entry.match(/<section id="gyste-chat-calls"[\s\S]*?<\/section>/)?.[0];
assert.ok(panel,"calls panel not found in index.html");
const modulePath=entry.match(/import\("(\/gyste-calls-v02\.mjs[^"]*)"\)/)?.[1];
assert.ok(modulePath,"calls import not found in index.html");
const html=`<!DOCTYPE html><meta charset="utf-8">${["a","b"].map(id=>panel.replace('id="gyste-chat-calls"', 'id="'+id+'"')).join("")}<script type="module">
import {mountGysteGroupCalls} from ${JSON.stringify(modulePath)};
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
const Native=window.RTCPeerConnection;
const pcs=[];
window.RTCPeerConnection=function(c){
 const pc=new Native({...c,iceServers:[]}); // isolated local test: explicitly no STUN server
 pc.addEventListener("icecandidate",e=>events.push(["native-ice",!!e.candidate,e.candidate?.address])); pcs.push(pc);return pc;
};
const subscribers=new Map(),events=[],errors=[];const introduced=new Set();let callId=null;
window.addEventListener("unhandledrejection",e=>errors.push(String(e.reason)));
function bus(uid){
 return {
  from(){ return {select(){return this},eq(){return this},order(){return this},limit(){return this},maybeSingle(){return Promise.resolve({data:null,error:null})},then(r,j){return Promise.resolve({data:[],error:null}).then(r,j)}} },
  rpc:async()=>({data:null,error:null}),
  removeChannel:async()=>{subscribers.delete(uid);return "ok";},
  channel(){return {on(t,o,f){if(o.event==="group-v2")subscribers.set(uid,f);return this},subscribe(f){queueMicrotask(()=>f("SUBSCRIBED"));return this},async send({payload:p}){
    callId=p.id;if(["offer","answer","restart","ice"].includes(p.kind))events.push([p.kind,p.round||0,p.from===a?"a":"b"]);
    const rx=subscribers.get(p.to);
    setTimeout(()=>rx?.({payload:p}),0);
    return "ok";
  }}}
 }
}
const calls=[mountGysteGroupCalls({uid:a,peer:b,host:document.querySelector("#a"),valid:()=>true,db:bus(a)}),mountGysteGroupCalls({uid:b,peer:a,host:document.querySelector("#b"),valid:()=>true,db:bus(b)})];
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
const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
window.denyNextMic=false;
navigator.mediaDevices.getUserMedia=async constraints=>{
 if(denyNextMic&&constraints.audio&&constraints.video===false){
  denyNextMic=false;throw new DOMException("Test: permission denied","NotAllowedError");
 }
 return gum(constraints);
};
const callerPc=()=>pcs.find(pc=>pc.localDescription?.type==="offer");
const callerTrack=kind=>callerPc().getSenders().find(s=>s.track?.kind===kind).track;
window.senderTracks=()=>({audio:callerTrack("audio").id,video:callerTrack("video").id,enabled:callerTrack("audio").enabled});
window.cutMic=(alreadyMuted)=>{
 const track=callerTrack("audio");
 if(alreadyMuted&&track.enabled)throw Error("Expected explicit mute");
 const old=senderTracks();
 // stop() itself does not emit ended. Inject the same event a revoked
 // hardware capture source would deliver while ICE stays connected.
 track.stop();track.dispatchEvent(new Event("ended"));
 return old;
};
window.report=async()=>{
 const rows=await Promise.all([...pcs].sort((a,b)=>a===callerPc()?-1:b===callerPc()?1:0).map(async pc=>{
  const stats=await pc.getStats();
  const audio=[...stats.values()].find(x=>x.type==="inbound-rtp"&&(x.kind||x.mediaType)==="audio");
  const transport=[...stats.values()].find(x=>x.type==="transport");
  const pair=stats.get(transport?.selectedCandidatePairId);
  return {sig:pc.signalingState,ice:pc.iceConnectionState,pair:pair?.id??null,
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
  const file=selected&&u.pathname==="/gyste-calls-v02.mjs"?selected:path.join(base,u.pathname);
  res.setHeader("Content-Type","text/javascript");
  fs.createReadStream(file).on("error",()=>{res.statusCode=404;res.end();}).pipe(res);

 });
  const selected=process.env.GYSTE_ENGINE_BASE||null;
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined,args:["--no-sandbox","--disable-dev-shm-usage","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--allow-loopback-in-peer-connection","--force-webrtc-ip-handling-policy=default","--disable-features=WebRtcHideLocalIpsWithMdns"]});
 try {
  const page=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  page.on("pageerror",e=>console.error("PAGE",String(e)));
  const url="http://127.0.0.1:"+server.address().port+"/";
  await page.goto(url);
  await page.waitForFunction(()=>window.ready,{},{timeout:5000});
  await page.locator("#a [data-call-video]").tap();
  await page.locator("#b [data-call-accept]").tap();
  const before=await until(page,({rows})=>rows.length===2&&rows.every(x=>["connected","completed"].includes(x.ice)&&x.packets>10&&x.energy>0.005),9000);
  const old=await page.evaluate(()=>window.cutMic(false));
  await page.waitForTimeout(500);
  const silenceStart=await page.evaluate(()=>report());
  await page.waitForTimeout(500);
  const silenceEnd=await page.evaluate(()=>report());
  const rx=before.rows[1];
  assert.ok(["connected","completed"].includes(silenceEnd.rows[1].ice),"ICE must remain connected to isolate microphone loss");
  const silenceDelta=silenceEnd.rows[1].energy-silenceStart.rows[1].energy;
  assert.ok(silenceDelta<0.0005,"recipient still received non-silent audio after simulated microphone loss: "+silenceDelta);
  const recover=page.getByRole("button",{name:"Volver a conectar el micrófono"}).first();
  if(selected){
   assert.equal(await recover.count(),0,"unexpected recovery action in baseline");
   console.log(JSON.stringify({baseline:true,beforeEnergy:rx.energy,silencedEnergyDelta:silenceDelta}));
   return;
  }
  assert.ok(await recover.isVisible());
  assert.ok(await page.locator("#a [data-call-mute]").isDisabled());
  await page.evaluate(()=>denyNextMic=true);
  await recover.tap();
  await page.waitForFunction(()=>document.querySelector("#a [data-call-note]").textContent.startsWith("No se pudo reactivar"));
  await recover.tap();
  await page.waitForFunction(()=>document.querySelector("#a [data-call-note]").textContent==="Micrófono conectado de nuevo.");
  const after=await until(page,({rows,errors})=>!errors.length&&rows[1].packets>silenceEnd.rows[1].packets+8&&rows[1].energy>silenceEnd.rows[1].energy+0.001,3500);
  const tracks=await page.evaluate(()=>window.senderTracks());
  assert.notEqual(tracks.audio,old.audio);
  assert.equal(tracks.video,old.video);
  assert.deepEqual(after.rows.map(row=>row.pair),before.rows.map(row=>row.pair));
  assert.equal(await recover.isVisible(),false);
  assert.equal(await page.locator("#a [data-call-mute]").isEnabled(),true);
  await page.locator("#a [data-call-mute]").tap();
  await page.evaluate(()=>window.cutMic(true));
  await recover.tap();
  await page.waitForFunction(()=>document.querySelector("#a [data-call-note]").textContent.includes("sigue silenciado"));
  assert.equal((await page.evaluate(()=>senderTracks())).enabled,false);
  assert.equal(await page.locator("#a [data-call-mute]").textContent(),"Activar micrófono");
  await page.locator("#a [data-call-end]").tap();
  await page.waitForFunction(()=>!document.querySelector("#b [data-call-remote]").srcObject);
  console.log(JSON.stringify({baseline:false,cameraKept:tracks.video===old.video,afterEnergyDelta:after.rows[1].energy-silenceEnd.rows[1].energy,oldConnectionKept:true,mutedPreserved:true,permissionDenialRetried:true}));
 }finally{drop();await b.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
