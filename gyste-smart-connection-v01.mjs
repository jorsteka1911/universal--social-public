// GYSTE Smart Connection. Pure RTP telemetry and a per-peer adaptive controller.
// Thresholds are beta policy, not WebRTC guarantees. Never modify a source audio track.
export const SMART_SAMPLE_MS=2500;
export const SMART_TIERS=Object.freeze([
 Object.freeze({name:"normal",maxBitrate:420000,maxFramerate:15,scale:1,active:true}),
 Object.freeze({name:"reducido",maxBitrate:180000,maxFramerate:10,scale:1.5,active:true}),
 Object.freeze({name:"bajo",maxBitrate:80000,maxFramerate:6,scale:2,active:true}),
 // r226: nunca se apaga el vídeo a propósito (la otra persona veía una imagen congelada).
 Object.freeze({name:"mínimo",maxBitrate:30000,maxFramerate:3,scale:3,active:true}),
]);
const valid=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
const max=(...xs)=>{const a=xs.filter(valid);return a.length?Math.max(...a):null;};
const kind=s=>s.kind||s.mediaType;
const lossDelta=(now,old)=>{
 if(!old||!valid(now.timestamp)||!valid(old.timestamp)||now.timestamp<=old.timestamp||
   !valid(now.packetsLost)||!valid(old.packetsLost)||!valid(now.packetsReceived)||!valid(old.packetsReceived))return null;
 const lost=now.packetsLost-old.packetsLost,received=now.packetsReceived-old.packetsReceived;
 return lost>=0&&received>=0&&lost+received>=12?lost/(lost+received):null;
};
const types=new Set(["host","srflx","prflx","relay"]);
export function smartStats(report,previous=new Map()){
 const rows=new Map();report?.forEach?.(s=>{if(typeof s?.id==="string")rows.set(s.id,s);});
 const transport=[...rows.values()].find(s=>s.type==="transport"&&s.selectedCandidatePairId);
 let pair=transport&&rows.get(transport.selectedCandidatePairId);
 if(!pair)pair=[...rows.values()].find(s=>s.type==="candidate-pair"&&(s.selected||s.nominated)&&s.state==="succeeded");
 const downstream=[],upstream=[],jitters=[],rtts=[];
 let cpuLimited=false,videoFrozen=false,videoStill=null,audioFlowing=null;
 const counters=new Map();
 for(const s of rows.values()){
  const m=kind(s)||kind(rows.get(s.localId)||{});
  if(s.type==="outbound-rtp"&&m==="video"&&s.qualityLimitationReason==="cpu")cpuLimited=true;
  if((s.type==="inbound-rtp"||s.type==="remote-inbound-rtp")&&(m==="audio"||m==="video")){
   if(m==="audio"){
    const old=previous.get(s.id),delta=lossDelta(s,old);
    if(s.type==="inbound-rtp"&&old&&s.timestamp>old.timestamp&&valid(s.packetsReceived)&&valid(old.packetsReceived))audioFlowing=!!audioFlowing||s.packetsReceived>old.packetsReceived;
    if(s.type==="remote-inbound-rtp"){
     // RTCP receiver reports describe what the peer receives from our sender.
     // A repeated report is not a new loss sample. Some engines omit packet totals.
     const linked=rows.get(s.localId);
     if((!linked||(linked.type==="outbound-rtp"&&kind(linked)==="audio"))&&old&&valid(s.timestamp)&&valid(old.timestamp)&&s.timestamp>old.timestamp){
      upstream.push(delta??(valid(s.fractionLost)&&s.fractionLost<=1?s.fractionLost:null));
      jitters.push(s.jitter);rtts.push(s.roundTripTime);
     }
    }else{downstream.push(delta);jitters.push(s.jitter);}
   }
   if(s.type==="inbound-rtp"&&m==="video"){
    const old=previous.get(s.id);
    // Browser freeze counter only: a deliberately paused renderer or omitted stat isn't treated as failure.
    if(old&&s.timestamp>old.timestamp&&valid(s.freezeCount)&&valid(old.freezeCount)&&s.freezeCount>old.freezeCount)videoFrozen=true;
    if(old&&s.timestamp>old.timestamp&&valid(s.framesDecoded)&&valid(old.framesDecoded)&&s.framesDecoded>0)videoStill=videoStill!==false&&s.framesDecoded===old.framesDecoded;
   }
   counters.set(s.id,{timestamp:s.timestamp,packetsLost:s.packetsLost,packetsReceived:s.packetsReceived,freezeCount:s.freezeCount,framesDecoded:s.framesDecoded});
  }
 }
 const candidateType=id=>{const t=rows.get(id)?.candidateType;return types.has(t)?t:null;};
 const incomingAudioLoss=max(...downstream),outgoingAudioLoss=max(...upstream);
 return {audioLoss:max(incomingAudioLoss,outgoingAudioLoss),incomingAudioLoss,outgoingAudioLoss,jitter:max(...jitters),rtt:max(pair?.currentRoundTripTime,...rtts),bandwidth:valid(pair?.availableOutgoingBitrate)?pair.availableOutgoingBitrate:null,cpuLimited,videoFrozen,videoStill,audioFlowing,local:candidateType(pair?.localCandidateId),remote:candidateType(pair?.remoteCandidateId),counters};
}

export function smartStep(state,stats,{dataSaver=false,legs=1}={}){
 const min=dataSaver?1:0;
 const share=stats.bandwidth===null?null:stats.bandwidth/Math.max(1,legs);
 const over=(x,t)=>valid(x)&&x>=t,under=(x,t)=>valid(x)&&x<t;
 const cleanVoice=valid(stats.audioLoss)&&stats.audioLoss<.03
   &&valid(stats.jitter)&&stats.jitter<.05&&valid(stats.rtt)&&stats.rtt<.6&&!stats.cpuLimited;
 // r226: 200-400 ms of delay is normal between Spain and Cuba; delay alone must not block recovery.
 // A clean measured audio path can safely test/hold the low video tier
 // even if the bandwidth estimator has not recovered during audio-only.
 const probe=state.tier===3&&cleanVoice,holdLow=state.tier===2&&cleanVoice;
 const critical=(!holdLow&&under(share,85000))||over(stats.audioLoss,.12)||over(stats.jitter,.12)||over(stats.rtt,1.10);
 const weak=critical||(!holdLow&&under(share,180000))||over(stats.audioLoss,.05)||over(stats.jitter,.07)||over(stats.rtt,.8)||stats.cpuLimited;
 const good=valid(share)&&share>(state.tier===2?180000:300000)&&valid(stats.rtt)&&stats.rtt<.6
   &&(!valid(stats.jitter)||stats.jitter<.05)&&(!valid(stats.audioLoss)||stats.audioLoss<.02)&&!stats.cpuLimited;
 let tier=Math.max(min,state.tier),bad=weak&&!probe?state.bad+1:0,healthy=good||probe?state.healthy+1:0;
 if(bad>=2){tier=Math.min(3,Math.max(critical?2:min,tier+1));bad=healthy=0;}
 else if(healthy>=(probe&&!good?5:4)&&tier>min){tier--;bad=healthy=0;}
 return {tier,bad,healthy};
}

export function preferSmartOpus(pc,Receiver=globalThis.RTCRtpReceiver){
 try{
  const codecs=Receiver?.getCapabilities?.("audio")?.codecs;
  if(!Array.isArray(codecs)||!codecs.some(c=>c.mimeType?.toLowerCase()==="audio/opus"))return false;
  const isOpus=c=>c.mimeType?.toLowerCase()==="audio/opus";
  const ordered=[...codecs.filter(isOpus),...codecs.filter(c=>!isOpus(c))];
  for(const t of pc.getTransceivers?.()||[])if(t.sender?.track?.kind==="audio")t.setCodecPreferences?.(ordered);
  return true;
 }catch{return false;}
}

export function createSmartConnection(pc){
 let state={tier:0,bad:0,healthy:0},previous=new Map(),sample=null,writing=false,closed=false,applied=-1,appliedSender=null,groupSize=0,defaultActive=new WeakMap();
 const tier=()=>applied>=0?applied:0;
 async function check(options={}){
  if(closed||writing||pc.connectionState!=="connected"||typeof pc.getStats!=="function")return false;
  writing=true;
  try{
   const report=await pc.getStats();
   if(closed||pc.connectionState!=="connected")return false;
   sample=smartStats(report,previous);previous=sample.counters;
   state=smartStep(state,sample,options);
   const sender=(pc.getSenders?.()||[]).find(x=>x.track?.kind==="video");
   const legs=Math.max(1,options.legs||1);
   if(!sender||!sender.track.enabled||typeof sender.setParameters!=="function"||
     (state.tier===applied&&sender===appliedSender&&groupSize===legs))return false;
   const p=sender.getParameters?.();
   if(!Array.isArray(p?.encodings)||!p.encodings.length)return false;
   if(!defaultActive.has(sender))defaultActive.set(sender,p.encodings.map(e=>e.active!==false));
   const initial=defaultActive.get(sender),t=SMART_TIERS[state.tier];
   p.encodings.forEach((e,i)=>{
    e.maxBitrate=Math.max(12000,Math.floor(t.maxBitrate/(legs*p.encodings.length)));
    e.maxFramerate=t.maxFramerate;e.scaleResolutionDownBy=t.scale;
    if(i<initial.length)e.active=initial[i]&&t.active;
   });
   await sender.setParameters(p);
   if(closed||pc.connectionState!=="connected")return false;
   applied=state.tier;appliedSender=sender;groupSize=legs;
   return true;
  }catch{return false;}
  finally{writing=false;}
 }
 return {check,tier,videoPaused:()=>!SMART_TIERS[tier()].active,diagnostics:()=>sample?{tier:SMART_TIERS[tier()].name,audioLoss:sample.audioLoss,incomingAudioLoss:sample.incomingAudioLoss,outgoingAudioLoss:sample.outgoingAudioLoss,jitter:sample.jitter,rtt:sample.rtt,bandwidth:sample.bandwidth,local:sample.local,remote:sample.remote,videoFrozen:sample.videoFrozen,videoStill:sample.videoStill,audioFlowing:sample.audioFlowing}:null,close(){closed=true;previous.clear();sample=null;}};
}

export function smartShouldRecover(pc){
 return !!pc&&(["disconnected","failed"].includes(pc.connectionState)||["disconnected","failed"].includes(pc.iceConnectionState));
}
