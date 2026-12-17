// Keep this module independent of signup, storage, network and clipboard.
// Only fields named here can leave the call diagnostics UI.
const enums={
 phase:["outgoing","incoming","joining","active","ended"],
 result:["finished","timed_out","not_ready","permissions","failed","blocked","rejected","handled_elsewhere","terminal","version_mismatch"],
 invite:["pending","accepted","rejected","cancelled","expired"],
 peer:["new","connecting","connected","disconnected","failed","closed"],
 ice:["new","checking","connected","completed","failed","disconnected","closed"],
 gathering:["new","gathering","complete"],
 signaling:["stable","have-local-offer","have-remote-offer","have-local-pranswer","have-remote-pranswer","closed"],
 candidate:["host","srflx","prflx","relay"],
 protocol:["udp","tcp"],
 relay:["udp","tcp","tls"],
};
const allowed=(kind,value)=>enums[kind].includes(value)?value:null;
const elapsed=value=>typeof value==="number"&&Number.isFinite(value)&&value>=0?Math.round(Math.min(value,3600000)/100)*100:null;

export function createLocalCallTrace(now=performance.now()){
 const milestones={};
 return {
  mark(name,at=performance.now()){
   if(["invite_sent_locally","invite_received","media_available","accepted_locally","accept_signal_received","connected"].includes(name)&&!(name in milestones)){
    milestones[name]=elapsed(at-now);
   }
  },
  state:()=>({elapsed_ms:elapsed(performance.now()-now),stages_ms:{...milestones}}),
 };
}
function inspectPair(report){
 const all=[...report.values()];
 const transport=all.find(s=>s.type==="transport"&&s.selectedCandidatePairId)||null;
 let pair=transport?.selectedCandidatePairId?report.get(transport.selectedCandidatePairId):null;
 if(pair?.type!=="candidate-pair")pair=all.find(s=>s.type==="candidate-pair"&&s.selected===true)||null;
 if(!pair)return null;
 const local=report.get(pair.localCandidateId),remote=report.get(pair.remoteCandidateId);
 return {
  local:local?.type==="local-candidate"?allowed("candidate",local.candidateType):null,
  remote:remote?.type==="remote-candidate"?allowed("candidate",remote.candidateType):null,
  transport:local?.type==="local-candidate"?allowed("protocol",local.protocol):null,
  relay_transport:local?.type==="local-candidate"&&local.candidateType==="relay"?allowed("relay",local.relayProtocol):null,
 };
}
function packets(report,type,field){
 const rows=new Map();
 for(const entry of report.values()){
  if(entry.type===type&&(entry.kind||entry.mediaType)==="audio"&&entry.isRemote!==true&&
     typeof entry.id==="string"&&Number.isSafeInteger(entry[field])&&entry[field]>=0)rows.set(entry.id,entry[field]);
 }
 return rows;
}
function diff(before,after){
 if(!before?.size||before.size!==after?.size)return null;
 let count=0;
 for(const [id,b] of before){
  const a=after.get(id);
  if(a===undefined||a<b)return null;
  count+=a-b;
 }
 return Number.isSafeInteger(count)?count:null;
}
async function read(pc,deadline){
 let timer;
 try{
  return await Promise.race([
   Promise.resolve(pc.getStats()),
   new Promise(resolve=>{timer=setTimeout(()=>resolve(null),deadline);}),
  ]);
 }catch{return null;}
 finally{clearTimeout(timer);}
}
export function localPeerState(pc){
 return {
  connection:allowed("peer",pc?.connectionState),ice:allowed("ice",pc?.iceConnectionState),
  gathering:allowed("gathering",pc?.iceGatheringState),signaling:allowed("signaling",pc?.signalingState),
 };
}
export async function collectLocalAudioDelta(links,isCurrent,{windowMs=1000,deadlineMs=550}={}){
 const pcs=links.slice(0,2);
 const previous=await Promise.all(pcs.map(pc=>read(pc,deadlineMs)));
 if(!isCurrent())return null;
 const started=performance.now();
 if(pcs.length)await new Promise(resolve=>setTimeout(resolve,windowMs));
 if(!isCurrent())return null;
 const after=await Promise.all(pcs.map(pc=>read(pc,deadlineMs)));
 if(!isCurrent())return null;
 const measured=elapsed(performance.now()-started);
 return pcs.map((pc,i)=>{
  const before=previous[i],now=after[i];
  const sent=before&&now?diff(packets(before,"outbound-rtp","packetsSent"),packets(now,"outbound-rtp","packetsSent")):null;
  const received=before&&now?diff(packets(before,"inbound-rtp","packetsReceived"),packets(now,"inbound-rtp","packetsReceived")):null;
  return {states:localPeerState(pc),route:now?inspectPair(now):null,
   audio:{sample_ms:sent!==null||received!==null?measured:null,sent,received}};
 });
}
export function localCallReport({trace,phase,result,mode,direction,invite,realtime,online,foreground,legs}){
 // Rebuild every field to keep arbitrary data out, including when a
 // future caller passes a larger or differently shaped stats object.
 const plainLegs=(Array.isArray(legs)?legs:[]).slice(0,2).map(l=>{
  const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  return {
   states:{connection:allowed("peer",l.states?.connection),ice:allowed("ice",l.states?.ice),
    gathering:allowed("gathering",l.states?.gathering),signaling:allowed("signaling",l.states?.signaling)},
   route:l.route?{local:allowed("candidate",l.route.local),remote:allowed("candidate",l.route.remote),
    transport:allowed("protocol",l.route.transport),relay_transport:allowed("relay",l.route.relay_transport)}:null,
   audio:{sample_ms:elapsed(l.audio?.sample_ms),sent:count(l.audio?.sent),received:count(l.audio?.received)},
  };
 });
 const stages={};
 for(const k of ["invite_sent_locally","invite_received","media_available","accepted_locally","accept_signal_received","connected"]){
  const v=elapsed(trace?.stages_ms?.[k]);if(v!==null)stages[k]=v;
 }
 const safe={
  elapsed_ms:elapsed(trace?.elapsed_ms),stages_ms:stages,phase:allowed("phase",phase),result:allowed("result",result),
  mode:mode==="video"?"video":"voice",direction:direction==="incoming"?"incoming":"outgoing",
  server_invite:allowed("invite",invite),realtime_ready:realtime===true,
  browser_online:typeof online==="boolean"?online:null,browser_visible:foreground===true,links:plainLegs,
 };
 return "GYSTE · diagnóstico local de llamada (v1)\n"+JSON.stringify(safe,null,2);
}
