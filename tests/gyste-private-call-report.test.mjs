import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createLocalCallTrace, collectLocalAudioDelta, localCallReport, localPeerState } from "../gyste-call-private-report.mjs";

const eng=readFileSync(new URL("../gyste-calls-v02.mjs",import.meta.url),"utf8");
const fixture=eng.match(/ const copyReport=document.createElement[\s\S]*?(?= const players=)/)?.[0];
assert.ok(fixture,"test loads actual browser copy path from the engine");
assert.match(eng,/if\(c&&alive\(\)\)try\{retainPrivateReport\(c,message\)/);

const address="203.0.113.42",account="real-account-never-export",endpoint="private-candidate",sdp="v=0 private media description";
function stats({sent=12,recv=15,inId="in",outId="out",selected=true}={}){
 const es=[
  {id:"trans",type:"transport",selectedCandidatePairId:selected?"pair":undefined,dtlsState:"connected",address},
  {id:"pair",type:"candidate-pair",localCandidateId:"local",remoteCandidateId:"remote",nominated:true,state:"succeeded"},
  {id:"local",type:"local-candidate",candidateType:"relay",protocol:"udp",relayProtocol:"tls",address,url:endpoint},
  {id:"remote",type:"remote-candidate",candidateType:"srflx",protocol:"udp",address},
  {id:inId,type:"inbound-rtp",kind:"audio",packetsReceived:recv,rid:account},
  {id:outId,type:"outbound-rtp",mediaType:"audio",packetsSent:sent,ssrc:99},
  {id:"screen",type:"outbound-rtp",kind:"video",packetsSent:3000,sdp},
 ];
 return new Map(es.map(x=>[x.id,x]));
}
function peer(reports){
 return {connectionState:"connected",iceConnectionState:"completed",iceGatheringState:"complete",signalingState:"stable",getStats:async()=>reports.shift()};
}
const parse=value=>JSON.parse(value.slice(value.indexOf("\n")+1));
test("measures directional audio RTP deltas and exact selected candidate type only",async()=>{
 const pc=peer([stats(),stats({sent:17,recv:22})]);
 const [link]=await collectLocalAudioDelta([pc],()=>true,{windowMs:1,deadlineMs:10});
 assert.deepEqual(link.route,{local:"relay",remote:"srflx",transport:"udp",relay_transport:"tls"});
 assert.deepEqual([link.audio.sent,link.audio.received],[5,7]);
 const text=localCallReport({phase:"active",mode:"video",direction:"incoming",legs:[link]});
 for(const v of [address,account,endpoint,sdp,'"ssrc"','"candidatePairId"'])assert.ok(!text.includes(v));
});
test("distinguishes measured zero from unavailable and never claims a merely nominated route",async()=>{
 const [v]=await collectLocalAudioDelta([peer([stats({selected:false}),stats({selected:false,inId:"new"})])],()=>true,{windowMs:1});
 assert.equal(v.route,null);assert.equal(v.audio.sent,0);assert.equal(v.audio.received,null);
 const [reset]=await collectLocalAudioDelta([peer([stats(),stats({sent:2})])],()=>true,{windowMs:1});
 assert.equal(reset.audio.sent,null);assert.equal(reset.audio.received,0);
});
test("bounded getStats timeout means unavailable, never zero",async()=>{
 const pc={getStats:()=>new Promise(()=>{})};
 const [v]=await collectLocalAudioDelta([pc],()=>true,{windowMs:1,deadlineMs:8});
 assert.deepEqual(v.audio,{sample_ms:null,sent:null,received:null});assert.equal(v.route,null);
});
test("allowlist reconstructs all output, without generic report fields",()=>{
 const value=localCallReport({phase:"active",result:account,mode:"video",phone:account,sdp,address,callId:account,invite:account,
  trace:{elapsed_ms:630.123,stages_ms:{connected:310,unsafe:account}},
  legs:[{states:{connection:"connected",ice:account,debug:account},route:{local:"host",remote:address,transport:"udp",relay_transport:endpoint},audio:{sent:23,received:-1}}]});
 const result=parse(value);
 assert.equal(result.phase,"active");assert.equal(result.result,null);assert.equal(result.elapsed_ms,600);assert.deepEqual(result.stages_ms,{connected:300});
 assert.equal(result.links[0].audio.received,null);assert.equal(result.links[0].states.ice,null);assert.equal(result.links[0].route.remote,null);
 for(const x of [address,account,endpoint,sdp])assert.ok(!value.includes(x));
});
function harness({sample,deny=false}={}){
 const writes=[];let current=true, state;
 const make=()=>({hidden:false,value:"",disabled:false,focus(){this.focused=true;},select(){this.selected=true;},setAttribute(){}});
 const pc=peer([]),call={id:account,owner:"local",phase:"active",video:false,legs:new Map([[account,{pc}]]),localTrace:createLocalCallTrace()};
 const context={document:{createElement:make,hidden:false},diagout:{after(){}},call,uid:"local",peer:account,alive:()=>current,channels:new Map(),
  localPeerState,localCallReport,collectLocalAudioDelta:sample||asyncNoStats,
  navigator:{onLine:true,clipboard:{writeText:async text=>{if(deny)throw new Error("blocked");writes.push(text);}}},
  setTimeout,clearTimeout,VERSION_MSG:"version",BLOCK_END_MSG:"block",ui(){}};
 function asyncNoStats(){return Promise.resolve([{states:localPeerState(pc)}]);}
 state=vm.runInNewContext(fixture+"\n ({btn:copyReport,status:copyReportStatus,box:copyReportText,retain:retainPrivateReport,reset:resetPrivateReport})",context);
 return {writes,state,change:()=>{current=false;context.call=null;},end:message=>{state.retain(call,message);context.call=null;}};
}
test("does not sample or copy unless clicked, and clipboard output is local and redacted",async()=>{
 let sampled=0; const x=harness({sample:async()=>{sampled++;return [];}});
 assert.equal(sampled,0);assert.equal(x.writes.length,0);
 await x.state.btn.onclick();assert.equal(sampled,1);assert.equal(x.writes.length,1);
 assert.ok(!x.writes[0].includes(account));assert.match(x.state.status.textContent,/no se ha enviado/i);
});
test("account/navigation changes during sample discard data before clipboard or fallback",async()=>{
 let resolve;const x=harness({sample:()=>new Promise(r=>{resolve=r;})});
 const click=x.state.btn.onclick();x.change();resolve([]);await click;
 assert.equal(x.writes.length,0);assert.equal(x.state.box.value,"");assert.equal(x.state.box.hidden,true);
});
test("manual fallback works and suspended audio has no fabricated counters",async()=>{
 const x=harness({deny:true});x.end("La invitación o conexión agotó el tiempo.");
 try{
  await x.state.btn.onclick();
  assert.equal(x.writes.length,0);assert.equal(x.state.box.selected,true);
  const out=parse(x.state.box.value);assert.equal(out.phase,"ended");assert.equal(out.result,"timed_out");
  assert.deepEqual(out.links[0].audio,{sample_ms:null,sent:null,received:null});
 }finally{x.state.reset();}
});
