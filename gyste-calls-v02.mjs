// Experimental direct mesh, at most three participants. Each pair uses a private authorized Realtime topic. r164: free STUN (Google+Cloudflare); TURN only if /api/turn has free credentials configured. Signaling checked by gyste-call-signal-gate.mjs (one gate per leg). r101: version-marked signaling (v:2), camera flip, ICE restart recovery, getStats diagnostics, per-user invite notices (only while Gyste is open) and blocked-contact checks. r105 audit (errors 001-006): supervised ICE restarts (watchdog), locked camera flip, single invitation deadline (exp), mid-call block watch, per-user invite notices DISABLED (topic not authorized; push invitations replace them), transport-selected pair in diagnostics. r107 definitive: lifecycle events (gyste-call-start/accepted/rejected/end) for the persisted push invitations — created and resolved ONLY through the server RPCs gyste_call_invite_create/accept/reject/cancel — and intake of external (push) invitations with the server-sealed expiry.
import {preparePhoneBell,playPhoneBell,PHONE_BELL_REPEAT_MS} from './gyste-call-bell-v01.mjs?v=r176';
import {createSmartConnection,preferSmartOpus,smartShouldRecover,SMART_SAMPLE_MS} from "./gyste-smart-connection-v01.mjs?v=r226";
import {mountCallTools,paintLook,cleanLook} from './gyste-call-tools-v01.mjs?v=r240-looks';
import {createGroupRoster} from './gyste-group-roster-v01.mjs';
import {loadIce,currentIce} from './gyste-ice-v01.mjs?v=r164';
void loadIce();
import {createCallSignalGate} from './gyste-call-signal-gate.mjs';
import {planIceRecovery,nextFacing,summarizeStats,diagLines,supervisionDelayMs,planWatchdog,createOperationLock,inviteDeadline,inviteRemainingMs,answerDecision,externalInviteDecision} from './gyste-call-reconnect-v01.mjs';
import {BLOCK_WATCH_INTERVAL_MS,legsToCut} from './gyste-call-blockwatch-v01.mjs';
// Invites announced on the per-user topic while another chat is open.
// Module scope on purpose: it survives moving between chats within the
// same page session, so the callee can still answer inside the 45 s
// window. It is only a notice: the negotiation stays on the pair topic.
const pendingInvites=new Map();
// ERROR 005: the per-user topic ("gyste-call:v1:<uid>") is NOT
// authorized by the live Supabase policies (confirmed by ChatGPT:
// only pair topics with two sorted UUIDs are authorized). Invite
// notices on that topic are therefore DISABLED explicitly: no
// channel is created, no subscription is attempted, nothing fails
// silently and no data is used on it. The code paths stay in place,
// inert, until the push-based invitation system (Mission 1) replaces
// them; do not re-enable this flag without a policy change confirmed
// in Supabase.
import {collectLocalAudioDelta,createLocalCallTrace,localCallReport,localPeerState} from "./gyste-call-private-report.mjs";
// r176: hora del servidor (index.html mide la diferencia con el reloj del teléfono); sin ella, la del teléfono.
const serverNow=()=>{try{const t=globalThis.gysteServerNow?.();if(Number.isFinite(t))return t;}catch{}return Date.now();};
const INVITE_NOTICES_ENABLED=false;
function mountGroupCalls({db,uid,peer,host,valid,createGroupRoster,externalInvite}){
 const $=n=>host.querySelector("[data-call-"+n+"]"),status=$("status"),audio=$("audio"),video=$("video"),accept=$("accept"),reject=$("reject"),end=$("end"),mute=$("mute"),cam=$("cam"),local=$("local"),remote=$("remote"),add=$("add"),pick=$("pick"),approve=$("approve"),deny=$("deny"),extra=$("extra"),note=$("note"),flip=$("flip"),diag=$("diag"),diagout=$("diagout");
 const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
 if(![uid,peer].every(uuid)||uid===peer||!globalThis.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia){status.textContent="Llamadas no disponibles en este navegador.";return;}
 let disposed=false,call=null,serial=Promise.resolve(),opening=false,ending=false;const channels=new Map();
 let diagTimer=null,smartTimer=null,blockTimer=null,lastVersionNotice=0,blocked=new Set(),blockedAt=0,blockEpoch=0,blockRead=null,inviteCh=null,invitePollTimer=null,invitePollController=null;
 const finishedInvites=new Set();
 const flipLock=createOperationLock();
 let videoWatchTimer=null;
 const BLOCK_END_MSG="Llamada finalizada: has bloqueado a esta persona.";
 const BLOCK_CUT_MSG="Has bloqueado a esta persona: se ha cortado su conexión.";
 const VERSION_MSG="La otra persona usa una versión anterior de Gyste; la llamada no puede conectarse.";
 const alive=()=>!disposed&&host.isConnected&&valid();
 const say=t=>{if(alive())status.textContent=t;};
 // Native playback volume is local to the player. Never boost above 1
 // or override the listener's chosen volume while the call is running.
 const restore=document.createElement("button");
 restore.type="button";restore.className="secondary";restore.hidden=true;
 restore.textContent="Restaurar sonido de llamada";
 const playbackHint=document.createElement("p");
 playbackHint.className="muted";playbackHint.hidden=true;playbackHint.setAttribute("role","status");
 note.before(restore,playbackHint);
 const recoverMic=document.createElement("button");
 recoverMic.type="button";recoverMic.className="secondary";recoverMic.hidden=true;
 recoverMic.textContent="Volver a conectar el micrófono";
 note.before(recoverMic);
 for(const [el,k] of [[restore,"callRestore"],[recoverMic,"callRecover"],[playbackHint,"callHint"]])if(el.dataset)el.dataset[k]=""; // r173
 // The separate copy action never exports the visible freeform diagnostic.
 const copyReport=document.createElement("button"),copyReportStatus=document.createElement("p"),copyReportText=document.createElement("textarea");
 copyReport.type="button";copyReport.className="secondary";copyReport.hidden=true;copyReport.textContent="Copiar diagnóstico";
 copyReportStatus.className="muted";copyReportStatus.setAttribute("role","status");copyReportStatus.hidden=true;
 copyReportText.className="field";copyReportText.rows=8;copyReportText.readOnly=true;copyReportText.hidden=true;
 copyReportText.setAttribute("aria-label","Diagnóstico local para copiar manualmente");
 note.before(copyReport,copyReportStatus,copyReportText);
 if(copyReport.dataset)copyReport.dataset.callCopy=""; // r173: diseño de videollamada a pantalla completa
 // r224: filtros, ventana pequeña y botones a la derecha. Si falla, la llamada sigue igual.
 let tools=null;
 try{tools=mountCallTools({host,local,add,flip,onLook:look=>{const c=call;if(c)for(const l of c.legs.values())tell(c,l.other,"look",{look});}});}catch{}
 let lastPrivateReport=null,privateReportExpiry=null,reportJob=null;
 function clearPrivateCopy(){
  reportJob=null;copyReport.disabled=false;copyReportStatus.hidden=copyReportText.hidden=true;
  copyReportStatus.textContent=copyReportText.value="";
 }
 function resetPrivateReport(){
  clearTimeout(privateReportExpiry);privateReportExpiry=null;lastPrivateReport=null;
  clearPrivateCopy();
 }
 const privateReportInput=(c,legs)=>({
  trace:c.localTrace.state(),phase:c.phase,mode:c.video?"video":"voice",direction:c.owner===uid?"outgoing":"incoming",
  invite:c.localInviteState,realtime:channels.get(peer)?.ready,online:navigator.onLine,foreground:!document.hidden,legs,
 });
 function privateEndKind(message){
  if(message===VERSION_MSG)return "version_mismatch";
  if(message===BLOCK_END_MSG||message==="Has bloqueado a esta persona.")return "blocked";
  if(message==="Invitación rechazada")return "rejected";
  if(message==="Llamada atendida en otro dispositivo.")return "handled_elsewhere";
  if(message==="La invitación ya no está disponible.")return "terminal";
  if(message==="La invitación o conexión agotó el tiempo.")return "timed_out";
  if(message==="No se pudo conectar al canal de llamadas. Comprueba Internet y vuelve a intentar.")return "not_ready";
  if(["Permite el micrófono para iniciar la llamada.","Permite el micrófono y la cámara para iniciar la videollamada.","No se pudo acceder al micrófono o cámara.","No se pudo acceder al micrófono.","No se pudo acceder al micrófono o la cámara."].includes(message))return "permissions";
  if(["No se pudo iniciar la llamada.","No se pudo establecer la conexión.","Conexión perdida. No se pudo reconectar.","Conexión interrumpida"].includes(message))return "failed";
  return "finished";
 }
 function retainPrivateReport(c,message){
  clearPrivateCopy();clearTimeout(privateReportExpiry);
  const links=[...c.legs.values()].map(l=>{
   const prior=c.localLastSample?.get(l.pc);
   return {states:localPeerState(l.pc),route:prior?.route,audio:prior?.audio};
  });
  lastPrivateReport={text:localCallReport({...privateReportInput(c,links),phase:"ended",result:privateEndKind(message)})};
  privateReportExpiry=setTimeout(()=>{lastPrivateReport=null;clearPrivateCopy();if(alive())ui();},120000);
 }
 copyReport.onclick=async()=>{
  const subject=call||lastPrivateReport;if(!subject||!alive()||reportJob)return;
  clearPrivateCopy();const job={};reportJob=job;
  const current=()=>reportJob===job&&alive()&&(call||lastPrivateReport)===subject;
  copyReport.disabled=true;copyReportStatus.hidden=false;copyReportStatus.textContent="Preparando diagnóstico local…";
  try{
   let text=subject.text;
   if(call===subject){
    const pcs=[...subject.legs.values()].map(l=>l.pc);
    const sameLinks=()=>current()&&subject.legs.size===pcs.length&&pcs.every(pc=>[...subject.legs.values()].some(l=>l.pc===pc));
    const links=await collectLocalAudioDelta(pcs,sameLinks);
    if(!current())return;
    if(links===null){copyReportStatus.textContent="Cambió la conexión. Toca de nuevo para medir la llamada actual.";return;}
    subject.localLastSample=new Map(pcs.map((pc,i)=>[pc,links[i]]));
    text=localCallReport(privateReportInput(subject,links));
   }
   if(!current())return;
   try{
    if(!navigator.clipboard?.writeText)throw Error();
    await navigator.clipboard.writeText(text);
    if(current())copyReportStatus.textContent="Diagnóstico copiado. No se ha enviado a nadie.";
   }catch{
    if(!current())return;
    copyReportText.value=text;copyReportText.hidden=false;copyReportText.focus();copyReportText.select();
    copyReportStatus.textContent="El navegador no permitió copiar. Selecciona y copia el texto mostrado.";
   }
  }catch{if(current())copyReportStatus.textContent="No se pudo preparar el diagnóstico. Vuelve a tocar Copiar diagnóstico.";}
  finally{if(reportJob===job){reportJob=null;copyReport.disabled=false;}}
 };
 const players=[remote,extra];
 const audibleSource=el=>!!el.srcObject?.getAudioTracks().some(track=>track.readyState==="live");
 const needsRestore=el=>audibleSource(el)&&(el.paused||el.muted||el.volume<1);
 function updateRemotePlayback(){
  if(!alive())return;
  const needs=!!call&&players.some(needsRestore);
  restore.hidden=playbackHint.hidden=!needs;
  const message=needs?"Puedes reactivar el sonido y devolver el reproductor a su volumen normal. El volumen del teléfono se ajusta con sus botones.":"";
  if(playbackHint.textContent!==message)playbackHint.textContent=message;
 }
 function playRemote(el,reset=false){
  if(!el.srcObject)return;
  if(reset){try{el.muted=false;el.volume=1;}catch{}}
  try{Promise.resolve(el.play()).then(updateRemotePlayback,updateRemotePlayback);}catch{updateRemotePlayback();}
 }
 function detachRemote(el){
  el.srcObject=null;
  // New calls and newly assigned participant slots start at native defaults.
  try{el.muted=false;el.volume=1;}catch{}
  paintLook(el,"normal");
 }
 const playbackEvents=["play","playing","pause","volumechange","emptied"];
 for(const el of players)for(const event of playbackEvents)el.addEventListener(event,updateRemotePlayback);
 restore.onclick=()=>{if(!alive()||!call)return;for(const el of players)if(needsRestore(el))playRemote(el,true);updateRemotePlayback();};

 function versionNotice(){const now=Date.now();if(now-lastVersionNotice<5000)return;lastVersionNotice=now;say(VERSION_MSG);}
 function invalidateBlockRead(){
  blockedAt=0;blockEpoch++;const job=blockRead;blockRead=null;job?.controller.abort();
 }
 async function refreshBlocked(force=false){
  if(!alive())return false;
  if(!force&&Date.now()-blockedAt<30000)return true;
  if(blockRead)return blockRead.promise;
  // A single stalled block-status GET must not freeze outgoing buttons or
  // the serialized signaling handler. Keep the cache only from a successful,
  // current read; fail closed when starting/accepting without confirmation.
  const controller=new AbortController(),job={controller,promise:null},epoch=blockEpoch;
  blockRead=job;
  const cancelled=new Promise(resolve=>controller.signal.addEventListener("abort",()=>resolve(null),{once:true}));
  const timer=setTimeout(()=>controller.abort(),10000);
  job.promise=Promise.resolve().then(async()=>{
   try{
    if(controller.signal.aborted||!alive())return false;
    let query=db.from("gyste_blocks").select("blocked_id").eq("blocker_id",uid);
    if(typeof query?.abortSignal==="function")query=query.abortSignal(controller.signal);
    const result=await Promise.race([Promise.resolve(query),cancelled]);
    if(!alive()||controller.signal.aborted||blockRead!==job||epoch!==blockEpoch||result?.error||!Array.isArray(result?.data))return false;
    blocked=new Set(result.data.map(x=>x.blocked_id).filter(uuid));blockedAt=Date.now();
    return true;
   }catch{return false;}
   finally{clearTimeout(timer);if(blockRead===job)blockRead=null;}
  });
  return job.promise;
 }
 const isBlocked=id=>blocked.has(id);
 // Mid-call block watch (delivered as r102; confirmed by the r105
 // audit as error 004). Blocks were only checked when a call starts,
 // is received or is accepted. If I block someone DURING an
 // established call, that leg must be cut: checkBlockedLegs re-reads
 // my blocks (forced, so the 30 s cache never delays a cut) and cuts
 // every leg whose peer is now blocked, always via leaveLeg, which
 // closes the RTCPeerConnection itself (the media stops, not just
 // the signaling), clears that leg's timers and drops the peer from
 // c.allowed, so no further signal from them is processed and the
 // recovery never reconnects a cut leg. Cutting a leg that is
 // already closed is a no-op. Triggers: renegotiation signals (in
 // receive), a 25 s periodic watch while a call is up, returning to
 // the foreground, and the "gyste-blocks-changed" event index.html
 // dispatches when a block or unblock succeeds in this same page
 // (immediate cache invalidation). The opposite direction (the peer
 // blocks ME mid-call) cannot be read by my client: the live
 // Supabase policies enforce it on signaling, and the peer's own
 // client cuts my leg with this same change.
 function cutBlockedLeg(other){
  const c=call;if(!c||(!c.legs.has(other)&&!c.allowed.has(other)))return;
  const ends=(c.legs.size<=1&&c.legs.has(other))||other===c.owner;
  // If I own the call and the blocked peer is the main participant,
  // leaveLeg ends the call with its generic "main call ended" text;
  // the block notice below replaces it so the user sees why it ended.
  const mainLeg=c.owner===uid&&other===c.initial;
  leaveLeg(other,ends?BLOCK_END_MSG:BLOCK_CUT_MSG);
  if(mainLeg&&call!==c)say(BLOCK_END_MSG);
 }
 async function checkBlockedLegs(c){
  if(call!==c)return;
  await refreshBlocked(true);if(call!==c)return;
  for(const other of legsToCut([...c.legs.keys()],blocked)){if(call!==c)break;cutBlockedLeg(other);}
 }
 function startBlockWatch(c){
  if(blockTimer)return;
  blockTimer=setInterval(()=>{if(call!==c){clearInterval(blockTimer);blockTimer=null;return;}void checkBlockedLegs(c);},BLOCK_WATCH_INTERVAL_MS);
 }
 let ringContext=null,ringTimer=null,ringNodes=new Set(),bellLoad=null;
 const ringing=()=>call?.phase==="incoming"||(call?.phase==="outgoing"&&!!call.stream&&!!call.exp);
 function unlockRing(){try{
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  if(window.gysteUnlockCallAudio)window.gysteUnlockCallAudio();
  if(!ringContext||ringContext.state==="closed")ringContext=window.gysteCallAudioContext||new AC();
  if(ringContext.state!=="running")void ringContext.resume().then(()=>{if(ringing()&&!ringNodes.size)ringPulse();}).catch(()=>{});
 }catch{}}
 function stopRing(){const wasRinging=ringTimer!==null;clearInterval(ringTimer);ringTimer=null;for(const o of ringNodes){try{o.stop();}catch{}}ringNodes.clear();if(wasRinging)try{navigator.vibrate?.(0);}catch{}}
 function ringPulse(){try{
  if(!ringing())return;
  if(call.phase==="incoming"&&!document.hidden)try{navigator.vibrate?.([800,250,800]);}catch{}
  if(!ringContext||ringContext.state!=="running"||ringNodes.size)return;
  const incoming=call.phase==="incoming";
  if(playPhoneBell(ringContext,ringNodes,incoming)||bellLoad)return;
  const ctx=ringContext,c=call;
  bellLoad=preparePhoneBell(ctx).then(()=>{
   if(alive()&&call===c&&ringing()&&ringContext===ctx)playPhoneBell(ctx,ringNodes,call.phase==="incoming");
  }).catch(()=>{/* la vibración sigue disponible para quien recibe */}).finally(()=>{bellLoad=null;});
 }catch{}}
 function syncRing(){if(ringing()){if(ringTimer===null){unlockRing();ringPulse();ringTimer=setInterval(()=>{if(ringContext?.state!=="running")unlockRing();ringPulse();},PHONE_BELL_REPEAT_MS);}}else stopRing();}
 function ui(){
  syncRing();
  const c=call;const busy=!!c||opening||ending;audio.disabled=video.disabled=busy;
  if(host.dataset)host.dataset.callBusy=busy?"1":"0";
  // r172: una videollamada en curso ocupa toda la pantalla (CSS en index.html,
  // .call-panel[data-videocall-live="1"]). Sin barra de reproductor en vídeo; en
  // llamadas de voz se conservan los controles nativos del audio remoto.
  if(host.dataset){
   host.dataset.videocallLive=c?.video?"1":"0";host.dataset.videocallPhase=c?.phase||"";
   // r173: los botones solo se ocultan con la videollamada conectada (al tocar la
   // imagen o 5 s después de conectar); al aceptar, llamar o reconectar se ven siempre.
   if(!c?.video||c.phase!=="active")host.dataset.videocallUi="on";
   else if(!c.uiTimer)c.uiTimer=setTimeout(()=>{if(call===c&&c.phase==="active"&&!c.uiTouched)host.dataset.videocallUi="off";},5000);
  }
  remote.controls=extra.controls=!c?.video;
  accept.hidden=reject.hidden=c?.phase!=="incoming";end.hidden=!c;mute.hidden=!c?.stream;cam.hidden=!c?.stream?.getVideoTracks().length;
  const mic=c?.stream?.getAudioTracks()[0];const micLost=mic?.readyState==="ended";
  mute.disabled=!!micLost;recoverMic.hidden=!micLost;recoverMic.disabled=!c||c.phase!=="active"||c.micLock.active();
  flip.hidden=!c?.stream?.getVideoTracks().length;flip.disabled=flipLock.active();if(c?.stream)flip.textContent=c.facing==="user"?"Cámara trasera":"Cámara frontal";
  copyReport.hidden=!c&&!lastPrivateReport;copyReport.textContent=c?"Copiar diagnóstico":"Copiar diagnóstico de la última llamada";diag.hidden=!c;if(!c){diagout.hidden=true;diagout.textContent="";}
  local.hidden=!c?.stream?.getVideoTracks().length;remote.hidden=!remote.srcObject;extra.hidden=!extra.srcObject;updateRemotePlayback();
  add.hidden=!(c?.owner===uid&&c?.phase==="active"&&c?.roster?.snapshot().members.length===2&&!c?.roster?.snapshot().pending&&!c?.guest&&!c.micLock.active()&&[...c.legs.values()].some(l=>l.pc.connectionState==="connected"));
  tools?.sync({live:!!c?.video&&c.phase!=="incoming",camera:!!c?.stream?.getVideoTracks().length,remoteVisible:!remote.hidden});
  pick.hidden=add.hidden||!c?.picking;approve.hidden=deny.hidden=!c?.proposal;
 }
 function channel(other){
  if(!uuid(other)||other===uid)throw Error("Contacto inválido");
  if(channels.has(other))return channels.get(other);
  const ch=db.channel("gyste-call:v1:"+[uid,other].sort().join(":"),{config:{private:true,broadcast:{self:false,ack:true}}});
  const state={ch,ready:false,wait:null,settle:null,closed:false,reopening:null};channels.set(other,state);
  ch.on("broadcast",{event:"group-v2"},({payload})=>{serial=serial.then(()=>channels.get(other)===state&&!state.closed&&!state.reopening?receive(other,payload):undefined).catch(()=>{if(alive())say("No se pudo procesar una señal de llamada.");});});
  // v01 (r98 and earlier) signals on the same topic with event "call":
  // it never hears "group-v2", so detect it and say why instead of
  // leaving the user in "Llamando…" until the 45 s timer.
  ch.on("broadcast",{event:"call"},({payload})=>{serial=serial.then(()=>{if(channels.get(other)!==state||state.closed||state.reopening||!payload||payload.from!==other||payload.to!==uid)return;versionNotice();if(call&&call.phase!=="active"&&(other===peer||call.legs.has(other)||call.owner===other))finish(VERSION_MSG,true);}).catch(()=>{});});
  ch.subscribe(s=>{if(!alive()||channels.get(other)!==state)return;state.ready=s==="SUBSCRIBED";state.closed=s==="CLOSED";if(state.ready){state.settle?.(true);if(!call)say("Canal de llamadas disponible.");else {const l=call.legs.get(other);if(l&&["disconnected","failed"].includes(l.pc.connectionState))scheduleRecovery(call,l);}}else if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(s)){if(state.closed)state.settle?.(false);if(call?.legs.has(other)){const l=call.legs.get(other);if(!state.closed&&call.phase==="active"&&l.pc.connectionState==="connected"){
     say("Audio y vídeo conectados; recuperando señalización…");
    }else if(!state.closed&&call.phase==="active"&&["disconnected","failed"].includes(l.pc.connectionState)){
     // Preserve the leg for the existing ICE-state/rejoin recovery handlers.
     say("Conexión interrumpida. Reconectando…");
    }else leaveLeg(other,"Conexión interrumpida");}}ui();});
  return state;
 }
 // Realtime retries a transient subscription error. Never reuse a rejected
 // startup promise after the channel has subscribed successfully.
 async function waitReady(other,reopen=true){
  if(!alive())throw Error("Pantalla cerrada");
  const st=channel(other);
  if(st.reopening){await st.reopening;return waitReady(other,false);}
  if(st.ready)return st;
  if(st.closed){
   // A terminal CLOSED is not a transient join failure. Recreate once on
   // demand, after the old topic is removed; the SDK removes by topic.
   // No background retry loop or second subscription for the same peer.
   if(!reopen)throw Error("Canal no disponible");
   st.reopening=Promise.resolve().then(async()=>{
    const result=await db.removeChannel(st.ch);
    if(result!=="ok"||!alive()||channels.get(other)!==st)throw Error("Canal no disponible");
    channels.delete(other);channel(other);
   });
   try{await st.reopening;}finally{st.reopening=null;}
   return waitReady(other,false);
  }
  if(!st.wait){
   st.wait=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>st.settle?.(false),12000);
    st.settle=ok=>{clearTimeout(timer);st.wait=null;st.settle=null;if(ok)resolve(st);else reject(Error("Canal no disponible"));};
   });
  }
  return st.wait;
 }
 async function send(c,to,kind,data={},current=()=>true){
  if(!alive()||!current())throw Error("Pantalla cerrada");const st=await waitReady(to,kind!=="end");if(!alive()||!st.ready||(kind!=="end"&&call!==c)||!current())throw Error("Canal no disponible");
  const res=await st.ch.send({type:"broadcast",event:"group-v2",payload:{id:c.id,from:uid,to,kind,...data,v:2,...((kind==="offer"||kind==="answer"||kind==="ice")?{sid:crypto.randomUUID()}:{})}});if(res!=="ok")throw Error("Señal no confirmada");
 }
 const tell=(c,to,kind,data)=>{void send(c,to,kind,data).catch(()=>{});};
 // Per-user invite notice topic ("gyste-call:v1:<uid>"): was used
 // ONLY to announce "you have an incoming call from X" while the
 // callee had another chat open; negotiation always stayed on the
 // pair topic. ERROR 005: ChatGPT confirmed the live policies do NOT
 // authorize this topic, so both helpers are disabled explicitly via
 // INVITE_NOTICES_ENABLED (no attempt, no silent failure, no data);
 // push invitations (Mission 1) replace this mechanism.
 function announceInvite(to,c){
  if(!INVITE_NOTICES_ENABLED)return;
  try{
   const ch=db.channel("gyste-call:v1:"+to,{config:{private:true,broadcast:{self:false,ack:true}}});
   const done=()=>{void db.removeChannel(ch);};const timer=setTimeout(done,8000);
  ch.subscribe(s=>{if(s==="SUBSCRIBED"){void ch.send({type:"broadcast",event:"call-invite",payload:{id:c.id,from:uid,to,kind:"invite",video:c.video,exp:c.exp||0,v:2}}).catch(()=>{}).finally(()=>{clearTimeout(timer);done();});}else if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(s)){clearTimeout(timer);done();}});
  }catch{}
 }
 async function onAnnounce(p){
  if(!alive()||!p||p.kind!=="invite"||p.v!==2||p.to!==uid||!uuid(p.from)||!uuid(p.id)||typeof p.video!=="boolean"||p.from===uid)return;
  if(p.from===peer||call)return;
  pendingInvites.set(p.from,{id:p.id,video:p.video,exp:typeof p.exp==="number"?p.exp:0,at:Date.now()});
  note.textContent="📞 Llamada entrante de "+await profileName(p.from)+": abre su chat para responder.";
 }
 function listenInvites(){
  if(!INVITE_NOTICES_ENABLED)return;
  try{
   inviteCh=db.channel("gyste-call:v1:"+uid,{config:{private:true,broadcast:{self:false,ack:true}}});
   inviteCh.on("broadcast",{event:"call-invite"},({payload})=>{void onAnnounce(payload);});
   inviteCh.subscribe(()=>{});
  }catch{inviteCh=null;}
 }
 function create(id,owner,initial,withVideo,phase){
  resetPrivateReport();const localTrace=createLocalCallTrace();if(phase==="incoming")localTrace.mark("invite_received");
  return {id,owner,initial,localTrace,localInviteState:null,localLastSample:null,video:withVideo,phase,stream:null,micLock:createOperationLock(),legs:new Map(),allowed:new Set([owner,initial]),roster:owner===uid?createGroupRoster(owner,initial):null,proposal:null,pendingTimer:null,timer:null,picking:false,count:0,guest:null,gateWarned:false,facing:"user",exp:0,guestExp:0};}
 // ERROR 003: one single deadline per invitation. c.exp is stamped
 // by whoever creates the invitation (see inviteDeadline in the
 // reconnect module) and every timer on every device derives from
 // it; no side ever starts a fresh 45 s of its own. exp=0 (no
 // invitation deadline yet) falls back to a plain 45 s from now.
 function setTimer(c){clearTimeout(c.timer);const ms=c.exp?Math.max(0,c.exp-serverNow()):45000;c.timer=setTimeout(()=>{if(call===c&&c.phase!=="active")finish("La invitación o conexión agotó el tiempo.",true)},ms);}
 function clearPending(c){clearTimeout(c.pendingTimer);c.pendingTimer=null;}
 function finish(message,notify=false){
  const c=call;if(c)invitePollController?.abort();
  const unannounced=c?.owner===uid&&c.phase==="outgoing"&&!c.exp;
  if(unannounced)opening=false;
  const peers=c&&notify&&!unannounced?[...new Set([...c.allowed,...(c.guest?[c.guest]:[])])].filter(other=>other!==uid):[];
  if(peers.length)ending=true;
  if(c&&alive())try{retainPrivateReport(c,message);}catch{resetPrivateReport();}
  call=null;
  if(c){finishedInvites.add(c.id);if(finishedInvites.size>128)finishedInvites.delete(finishedInvites.values().next().value);}
  const complete=()=>{ending=false;ui();if(c&&!unannounced){try{host.dispatchEvent(new CustomEvent("gyste-call-end",{detail:{id:c.id,incoming:c.owner!==uid}}));}catch{}}};
  clearInterval(videoWatchTimer);videoWatchTimer=null;clearInterval(smartTimer);smartTimer=null;clearInterval(diagTimer);diagTimer=null;clearInterval(blockTimer);blockTimer=null;diagout.hidden=true;diagout.textContent="";
  if(c){clearTimeout(c.timer);clearTimeout(c.uiTimer);clearPending(c);for(const l of c.legs.values()){clearInterval(l.retry);clearTimeout(l.reconnect);clearTimeout(l.watchdog);clearTimeout(l.answerRetry);l.smart?.close();l.pc.close();}c.stream?.getTracks().forEach(t=>t.stop());}
  local.srcObject=null;for(const el of players)detachRemote(el);tools?.notice("");mute.textContent="Silenciar";cam.textContent="Apagar cámara";flip.textContent="Cámara trasera";note.textContent="";say(message);ui();
  if(!peers.length){if(!ending)complete();return;}
  let timer=null;
  const deadline=new Promise(resolve=>{timer=setTimeout(resolve,1500);});
  void Promise.race([Promise.allSettled(peers.map(other=>send(c,other,"end"))),deadline]).finally(()=>{clearTimeout(timer);complete();});
 }
 function leaveLeg(other,message){
  const c=call;if(!c)return;const l=c.legs.get(other);if(l){clearInterval(l.retry);clearTimeout(l.reconnect);clearTimeout(l.watchdog);clearTimeout(l.answerRetry);l.smart?.close();l.pc.close();detachRemote(l.el);c.legs.delete(other);}c.allowed.delete(other);
  if(c.owner===uid&&c.roster){if(other===c.initial){finish("La llamada principal terminó.",true);return;}c.roster.remove(other);if(other===c.guest)c.guest=null;for(const p of c.allowed)if(p!==uid)tell(c,p,"left",{member:other});}
  if(other===c.owner||c.legs.size===0)finish(message,false);else {say(message);ui();}
 }
 function watchMicrophone(c,track){
  track?.addEventListener?.("ended",()=>{
   if(call!==c||c.stream?.getAudioTracks()[0]!==track)return;
   note.textContent="El micrófono se desconectó. Puedes reactivarlo sin colgar.";
   ui();
  },{once:true});
 }
 async function media(c){
  if(c.stream)return c.stream;
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:c.video?{width:{ideal:640},height:{ideal:480},frameRate:{ideal:15,max:20},facingMode:"user"}:false});
  if(!alive()||call!==c){stream.getTracks().forEach(t=>t.stop());throw Error("Cancelada");}
  c.stream=stream;c.localTrace.mark("media_available");watchMicrophone(c,stream.getAudioTracks()[0]);local.srcObject=stream;void local.play().catch(()=>{});if(c.video)videoWatchTimer=setInterval(()=>void checkVideo(c),5000);ui();return stream;
 }
 function leg(c,other){
  if(call!==c||!c.stream||!c.allowed.has(other)||other===uid||c.legs.size>=2&&!c.legs.has(other))throw Error("Participante no autorizado");
  if(c.legs.has(other))return c.legs.get(other);
  const el=[...c.legs.values()].some(l=>l.el===remote)?extra:remote;
  const pc=new RTCPeerConnection({iceServers:currentIce()});
  const newGate=()=>createCallSignalGate({selfId:uid,peerId:other,callId:c.id,role:uid<other?"caller":"callee"});
  const l={pc,el,other,remoteSet:false,offered:false,descriptionSent:false,initialDescription:null,in:[],out:[],retry:null,attempts:0,remoteReady:false,localReady:false,gate:newGate(),newGate,iceRestarts:0,reconnect:null,watchdog:null,answerRetry:null,restartRound:0,peerRound:0};c.legs.set(other,l);startBlockWatch(c);c.stream.getTracks().forEach(t=>pc.addTrack(t,c.stream));preferSmartOpus(pc);l.smart=createSmartConnection(pc);
  if(smartTimer===null)smartTimer=setInterval(()=>void checkSmart(c),SMART_SAMPLE_MS);
  pc.ontrack=e=>{if(call!==c||!c.legs.has(other))return;const stream=e.streams[0];if(stream){if(el.srcObject!==stream)el.srcObject=stream;}else{if(!el.srcObject)el.srcObject=new MediaStream();if(!el.srcObject.getTracks().includes(e.track))el.srcObject.addTrack(e.track);}ui();playRemote(el);};
  pc.onicecandidate=e=>{if(call!==c||!e.candidate)return;const candidate=e.candidate.toJSON();if(!l.descriptionSent){if(l.out.length<128)l.out.push(candidate);}else tell(c,other,"ice",{candidate});};
  pc.onconnectionstatechange=()=>{if(call!==c||!c.legs.has(other))return;const state=pc.connectionState;
   if(state==="connected"){clearInterval(l.retry);clearTimeout(l.reconnect);l.reconnect=null;clearTimeout(l.watchdog);l.watchdog=null;l.iceRestarts=0;c.phase="active";c.localTrace.mark("connected");clearTimeout(c.timer);void checkSmart(c);say("Conectado · "+(1+[...c.legs.values()].filter(x=>x.pc.connectionState==="connected").length)+" participantes");ui();const look=tools?.look();if(look&&look!=="normal")tell(c,l.other,"look",{look});}
   else if(state==="disconnected"||state==="failed"){if(host.dataset)host.dataset.videocallUi="on";say(state==="disconnected"?"Conexión interrumpida. Reconectando…":"Conexión perdida. Reconectando…");scheduleRecovery(c,l);}
  };
  return l;
 }
 // ICE recovery: only the offering side (uid menor, the same side that
 // creates offers) restarts ICE, so the two sides never offer at once.
 // The receiving side waits for the "restart" signal. Bounded: at most
 // ICE_MAX_RESTARTS restarts per leg (see gyste-call-reconnect-v01.mjs),
 // then the leg ends with a visible "Conexión perdida" message.
 function scheduleRecovery(c,l){
  if(call!==c||l.reconnect||!["joining","active"].includes(c.phase))return;
  const plan=planIceRecovery({selfId:uid,peerId:l.other,restarts:l.iceRestarts});
  if(plan.action==="giveup"){leaveLeg(l.other,"Conexión perdida. No se pudo reconectar.");return;}
  l.reconnect=setTimeout(()=>{
   l.reconnect=null;if(call!==c||!c.legs.has(l.other)||l.pc.connectionState==="connected")return;
   if(plan.action==="wait"){leaveLeg(l.other,"Conexión perdida. No se pudo reconectar.");return;}
   void restartLeg(c,l).then(()=>{if(call===c&&c.legs.has(l.other))armWatchdog(c,l);}).catch(()=>{if(call===c&&c.legs.has(l.other))scheduleRecovery(c,l);});
  },plan.delayMs);
 }
 // ERROR 001: supervision watchdog. restartLeg only guarantees the
 // new offer was SENT; if the connection never comes back and no
 // further connectionstatechange fires (the pc may already sit in
 // "failed", so no new event is generated), nothing would schedule
 // the next attempt and recovery stalled after attempt 1. After each
 // sent attempt this watchdog checks the leg: connected -> stop;
 // attempts left -> scheduleRecovery again (attempts 2 and 3 really
 // happen); attempts exhausted -> end the leg visibly. The waiting
 // side arms the same watchdog when a "restart" signal arrives (see
 // receive), with its 25 s window: if the announced offer never
 // lands, it gives up instead of waiting forever.
 function armWatchdog(c,l,delayMs){
  clearTimeout(l.watchdog);
  l.watchdog=setTimeout(()=>{
   l.watchdog=null;if(call!==c||!c.legs.has(l.other))return;
   const d=planWatchdog({connectionState:l.pc.connectionState,restarts:l.iceRestarts,offerer:uid<l.other});
   if(d.action==="retry")scheduleRecovery(c,l);
   else if(d.action==="giveup")leaveLeg(l.other,"Conexión perdida. No se pudo reconectar.");
  },typeof delayMs==="number"?delayMs:supervisionDelayMs(l.iceRestarts));
 }
 async function restartLeg(c,l){
  l.iceRestarts++;const round=++l.restartRound;
  // Announce first: the other side recreates its gate before the new
  // offer arrives (the gate accepts only one description per leg, so a
  // restart needs a fresh gate on both sides, in channel order).
  await send(c,l.other,"restart",{round});
  if(call!==c||!c.legs.has(l.other))return;
  l.gate=l.newGate();l.offered=false;l.remoteSet=false;l.descriptionSent=false;
  l.pc.restartIce();
  await l.pc.setLocalDescription(await l.pc.createOffer());
  // ERROR 001-B: the leg has an outstanding offer again, so
  // offered MUST go back to true BEFORE the offer is sent (the
  // answer can only be generated after the peer sees the offer, and
  // the receive guard drops answers while offered is false). The
  // pre-fix code never restored it: every restart answer was
  // discarded by our own engine and reconnection never completed.
  // The offer carries the negotiation round; the answer echoes it
  // and answerDecision only accepts the current round.
  l.offered=true;
  await desc(c,l,"offer",{round});
  say("Reconectando…");
 }
 async function deliverDescription(c,l,payload){
  const current=()=>alive()&&call===c&&c.legs.get(l.other)===l&&payload.round===l.restartRound;
  await send(c,l.other,payload.kind,payload.data,current);
  if(!current())return;
  l.descriptionSent=true;for(const candidate of l.out.splice(0))tell(c,l.other,"ice",{candidate});
 }
 async function deliverInitialDescription(c,l){
  const payload=l.initialDescription;
  if(!payload||payload.inFlight||l.restartRound!==0||l.pc.connectionState==="connected"||
   (payload.kind==="offer"&&l.remoteSet)||!alive()||call!==c||c.legs.get(l.other)!==l)return;
  payload.inFlight=true;
  try{await deliverDescription(c,l,payload);}catch{/* The next ready heartbeat can retry. */}
  finally{payload.inFlight=false;}
 }
 async function desc(c,l,kind,extra={}){
  const payload={kind,data:{sdp:l.pc.localDescription.sdp,...extra},round:l.restartRound,inFlight:false};
  if(payload.round!==0){
   if(kind!=="answer"){await deliverDescription(c,l,payload);return;}
   // A server ACK does not prove the offering browser received this answer.
   // One exact retransmission, with the same SDP/ICE round, avoids waiting
   // for a second restart if that answer is lost. It is safe for mixed
   // versions: a peer that already applied the answer ignores duplicates.
   const current=()=>alive()&&call===c&&c.legs.get(l.other)===l&&l.restartRound===payload.round&&l.remoteSet;
   try{await deliverDescription(c,l,payload);}
   finally{
    if(current()){
     clearTimeout(l.answerRetry);
     l.answerRetry=setTimeout(()=>{
      l.answerRetry=null;
      if(current())void deliverDescription(c,l,payload).catch(()=>{});
     },1200);
    }
   }
   return;
  }
  // Broadcast ACK is from the server, not from the other browser. Keep the
  // original initial SDP intact and re-deliver it within the existing bounded
  // ready heartbeat. Never generate another offer or change the ICE round.
  l.initialDescription=payload;
  await deliverInitialDescription(c,l);
 }
 async function remoteDesc(l,type,sdp){await l.pc.setRemoteDescription({type,sdp});l.remoteSet=true;for(const x of l.in.splice(0))await l.pc.addIceCandidate(x).catch(()=>{});}
 async function offer(c,l){if(l.offered)return;l.offered=true;await l.pc.setLocalDescription(await l.pc.createOffer());await desc(c,l,"offer");}
 async function connect(c,other){
  const l=leg(c,other);if(l.localReady||l.connecting)return;l.connecting=true;await waitReady(other);if(call!==c)return;
  l.localReady=true;l.connecting=false;
  const ping=()=>{if(call!==c||!c.legs.has(other)||++l.attempts>15){clearInterval(l.retry);if(call===c&&l.pc.connectionState!=="connected")leaveLeg(other,"No se pudo conectar con un participante.");return;}tell(c,other,"ready");void deliverInitialDescription(c,l);};
  ping();l.retry=setInterval(ping,2500);
  if(l.remoteReady&&uid<other)await offer(c,l);
 }
 async function start(withVideo){
  if(call||opening||ending||!alive())return;invitePollController?.abort();const startToken=Symbol();opening=startToken;say("Preparando la llamada…");ui();
  const confirmed=await refreshBlocked();
  if(!alive()||call||opening!==startToken){if(opening===startToken)opening=false;ui();return;}
  if(!confirmed){opening=false;say("No se pudo comprobar la seguridad del contacto. Comprueba Internet y vuelve a intentar.");ui();return;}
  if(isBlocked(peer)){opening=false;say("Has bloqueado a esta persona. Desbloquéala en Seguridad para poder llamarla.");ui();return;}
  const c=call=create(crypto.randomUUID(),uid,peer,withVideo,"outgoing");
  async function prepareChannel(){
   try{await waitReady(peer);return alive()&&call===c;}
   catch{if(call===c)finish("No se pudo conectar al canal de llamadas. Comprueba Internet y vuelve a intentar.",false);return false;}
  }
  try{
   say("Conectando el canal de llamadas…");ui();
   if(!await prepareChannel())return;
   say("Solicitando permiso…");
   try{await media(c);}catch(e){
    if(call===c)finish(e?.name==="NotAllowedError"?(withVideo?"Permite el micrófono y la cámara para iniciar la videollamada.":"Permite el micrófono para iniciar la llamada."):(withVideo?"No se pudo acceder al micrófono o la cámara.":"No se pudo acceder al micrófono."),false);
    return;
   }
   if(!alive()||call!==c)return;
   // Do not invite the other device or start its deadline until local media
   // and signaling are ready. The permission dialog can outlast the first join.
   if(!channels.get(peer)?.ready){
    say("Recuperando el canal de llamadas…");
    if(!await prepareChannel())return;
   }
   c.exp=inviteDeadline(serverNow());c.localTrace.mark("invite_sent_locally");
   try{host.dispatchEvent(new CustomEvent("gyste-call-start",{detail:{id:c.id,peer,video:withVideo,startedAt:Date.now()}}));}catch{}
   setTimer(c);ui();
   await send(c,peer,"invite",{video:withVideo,owner:uid,initial:peer,exp:c.exp});announceInvite(peer,c);
   if(call===c&&c.phase==="outgoing")say("Llamando… esperando que la otra persona acepte.");
  }catch{if(call===c)finish("No se pudo iniciar la llamada.",true);}finally{if(opening===startToken)opening=false;ui();}
 }
 audio.onclick=()=>{unlockRing();void start(false);};video.onclick=()=>{unlockRing();void start(true);};
 accept.onclick=async()=>{
  const c=call;if(c?.phase!=="incoming")return;
  const confirmed=await refreshBlocked();
  if(!alive()||call!==c||c.phase!=="incoming")return;
  if(!confirmed){say("No se pudo comprobar la seguridad del contacto. Intenta aceptar de nuevo.");return;}
  if(isBlocked(c.owner)){finish("Has bloqueado a esta persona.",false);return;}
  c.phase="joining";ui();say("Solicitando permiso…");
  try{await media(c);}catch{if(call===c)finish("No se pudo acceder al micrófono o cámara.",true);return;}
  if(!alive()||call!==c)return;
  const accepted=()=>{c.localTrace.mark("accepted_locally");host.dispatchEvent(new CustomEvent("gyste-call-accepted",{detail:{id:c.id,peer:c.owner}}));};
  try{
   if(c.guest){
    // A third guest must receive the owner's explicit commit before opening media connections.
    await send(c,c.owner,"accept");
    if(call!==c)return;
    accepted();
   }else{
    // Do not block the persisted acceptance on a Realtime server ACK. The caller
    // can recover it from the exact authenticated invite and exchange ready signals.
    accepted();
    if(call!==c)return;
    tell(c,c.owner,"accept");
    say("Conectando audio y vídeo…");
    await connect(c,c.owner);
   }
   if(call===c)setTimer(c);
  }catch{if(call===c)finish("No se pudo establecer la señalización de la llamada.",true);}
 };
 reject.onclick=()=>{if(call)host.dispatchEvent(new CustomEvent("gyste-call-rejected",{detail:{id:call.id,peer}}));finish("Invitación rechazada",true);};end.onclick=()=>finish("Llamada finalizada",true);
 mute.onclick=()=>{const t=call?.stream?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;mute.textContent=t.enabled?"Silenciar":"Activar micrófono";}};
 recoverMic.onclick=async()=>{
  const c=call,old=c?.stream?.getAudioTracks()[0];
  if(!alive()||c?.phase!=="active"||old?.readyState!=="ended"||!c.micLock.tryBegin())return;
  ui();
  let stream,recovered=false;
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
   const track=stream.getAudioTracks()[0];
   if(!alive()||call!==c)return;
   if(!track||track.readyState!=="live")throw Error("Micrófono no disponible");
   track.enabled=old.enabled;
   const legs=[...c.legs.values()];
   const senders=legs.map(l=>l.pc.getSenders().find(s=>s.track===old));
   const canAdopt=()=>alive()&&call===c&&c.legs.size===legs.length&&legs.every(l=>c.legs.get(l.other)===l);
   if(!legs.length||senders.some(s=>!s))throw Error("Falta un canal de audio");
   const changed=[];
   try{
    for(const sender of senders){
     if(!canAdopt())throw Error("Cambió la llamada");
     await sender.replaceTrack(track);changed.push(sender);
    }
    if(!canAdopt()||track.readyState!=="live")throw Error("Cambió la llamada");
   }catch(error){
    if(alive()&&call===c)await Promise.allSettled(changed.map(sender=>sender.replaceTrack(old)));
    throw error;
   }
   c.stream.removeTrack(old);c.stream.addTrack(track);watchMicrophone(c,track);recovered=true;
   note.textContent=track.enabled?"Micrófono conectado de nuevo.":"Micrófono conectado de nuevo; sigue silenciado.";
  }catch{
   if(alive()&&call===c)note.textContent="No se pudo reactivar el micrófono. Revisa el permiso y vuelve a intentarlo.";
  }finally{
   if(!recovered)stream?.getTracks().forEach(t=>t.stop());
   c.micLock.end();if(alive())ui();
  }
 };
 cam.onclick=()=>{const t=call?.stream?.getVideoTracks()[0];if(t){t.enabled=!t.enabled;cam.textContent=t.enabled?"Apagar cámara":"Activar cámara";}};
 flip.onclick=()=>void replaceCamera(call,nextFacing(call?.facing||"user"));
 async function replaceCamera(c,next,automatic=false){
  // ERROR 002: one flip at a time. Without this lock, two quick taps
  // ran two getUserMedia/replaceTrack sequences concurrently and
  // they interfered (each read a different "old" track, one could
  // adopt a track the other had already stopped, tracks leaked).
  // The lock is released in finally, whatever happens. After EVERY
  // await the call identity is re-checked: if the call ended
  // mid-flip, the new track is stopped at once (finish() only stops
  // tracks already in c.stream; the new one is not there yet) and
  // nothing is adopted into a dead call.
  if(!flipLock.tryBegin())return;
  try{
   if(!c?.stream?.getVideoTracks().length||call!==c)return;
   if(automatic&&(!c.stream.getVideoTracks()[0].enabled||document.hidden))return;
   let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:640},height:{ideal:480},frameRate:{ideal:15,max:20},facingMode:next}});}catch{say("No se pudo cambiar de cámara.");return;}
   const track=stream.getVideoTracks()[0];
   if(call!==c||!track){stream.getTracks().forEach(t=>t.stop());return;}
   const old=c.stream.getVideoTracks()[0];if(automatic&&(!old?.enabled||document.hidden)){track.stop();return;}
   // replaceTrack is asynchronous. Keep the candidate dark until all senders
   // switch, and don't copy a stale camera toggle across the await.
   track.enabled=false;
   const senders=[...c.legs.values()].map(l=>l.pc.getSenders().find(s=>s.track?.kind==="video")).filter(Boolean);
   let done=0,aborted=false;
   for(const s of senders){try{await s.replaceTrack(track);done++;}catch{break;}if(call!==c){aborted=true;break;}}
   if(aborted){track.stop();return;}
   if(done<senders.length){for(const s of senders.slice(0,done)){if(call!==c)break;try{await s.replaceTrack(old);}catch{}}track.stop();if(call===c)say("Este navegador no permite cambiar la cámara durante la llamada.");return;}
   if(call!==c){track.stop();return;}
   track.enabled=old?.enabled??true;
   if(old){c.stream.removeTrack(old);old.stop();}
   c.stream.addTrack(track);c.facing=next;local.srcObject=c.stream;void local.play().catch(()=>{});for(const l of c.legs.values()){l.videoSample=null;l.videoStalls=0;}if(automatic)note.textContent="Cámara reiniciada; el audio se conserva.";ui();
  }finally{flipLock.end();if(call)ui();}
 }
 // Only replace an explicitly enabled camera, never the microphone.
 // Missing stats and background suspension are not evidence of a freeze.
 async function checkVideo(c){
  if(call!==c||c.phase!=="active"||document.hidden||c.videoChecking||flipLock.active())return;
  const track=c.stream?.getVideoTracks()[0];if(!track?.enabled)return;
  c.videoChecking=true;
  try{
   let stalled=track.readyState==="ended"||track.muted;
   for(const l of c.legs.values()){
    if(l.pc.connectionState!=="connected"||l.smart?.videoPaused()){l.videoSample=null;l.videoStalls=0;continue;}
    let report;try{report=await l.pc.getStats();}catch{continue;}
    if(call!==c||c.stream.getVideoTracks()[0]!==track)return;
    const values=[];report.forEach(x=>{if(x.type==="outbound-rtp"&&(x.kind||x.mediaType)==="video"&&Number.isFinite(x.framesEncoded))values.push(x.framesEncoded);});
    if(!values.length){l.videoSample=null;l.videoStalls=0;continue;}
    const frames=values.reduce((a,b)=>a+b,0);
    l.videoStalls=l.videoSample!==null&&l.videoSample!==undefined&&frames===l.videoSample?(l.videoStalls||0)+1:0;l.videoSample=frames;
    if(l.videoStalls>=3)stalled=true;
   }
   if(call!==c||!track.enabled||document.hidden)return;
   if(stalled&&Date.now()-(c.lastCameraRecovery||0)>=45000&&(c.cameraRecoveries||0)<3){
    c.lastCameraRecovery=Date.now();c.cameraRecoveries=(c.cameraRecoveries||0)+1;
    note.textContent="El vídeo no avanza. Recuperando cámara sin cortar el audio…";
    await replaceCamera(c,c.facing,true);
   }
  }finally{c.videoChecking=false;}
 }
 function remoteNotice(c){
  let text="";
  if(c.video&&!document.hidden)for(const l of c.legs.values()){
   const d=l.pc.connectionState==="connected"?l.smart?.diagnostics():null;
   l.stillCount=d?.videoStill===true?(l.stillCount||0)+1:0;
   if(l.stillCount>=2)text=d.audioFlowing?"Imagen en pausa por la conexión. La voz sigue.":"La conexión se ha parado. Esperando a que vuelva…";
  }
  tools?.notice(text);
 }
 async function checkSmart(c){
  if(call!==c||c.phase!=="active"||c.smartChecking)return;
  c.smartChecking=true;
  try{
   const legs=[...c.legs.values()];
   await Promise.all(legs.map(async l=>{
    if(await l.smart?.check({legs:legs.length})&&call===c&&c.legs.get(l.other)===l){
     l.videoSample=null;l.videoStalls=0;
    }
   }));
   if(call===c)remoteNotice(c);
  }finally{c.smartChecking=false;}
 }
 async function refreshDiag(){
  const c=call;if(!c||diagout.hidden)return;const lines=["Señalización: "+(channels.get(peer)?.ready?"canal conectado":"canal no disponible")];let i=0;
  if(!c.legs.size)lines.push(c.phase==="outgoing"?"Esperando aceptación del contacto. Aún no se ha establecido una conexión de audio o vídeo.":c.phase==="incoming"?"Invitación recibida. Acepta para iniciar la conexión.":"Preparando la conexión de audio y vídeo.");
  if(c.inviteCheck)lines.push(c.inviteCheck);
  for(const l of c.legs.values()){
   i++;let entries=[];try{const report=await l.pc.getStats();report.forEach(s=>entries.push(s));}catch{lines.push("Participante "+i+" · Sin datos de conexión.");continue;}
   lines.push("Participante "+i+" · ICE: "+l.pc.iceConnectionState+" · conexión: "+l.pc.connectionState);
   lines.push(...diagLines("Participante "+i,summarizeStats(entries)));
   for(const x of entries){if((x.kind||x.mediaType)==="video"&&x.type==="outbound-rtp"&&Number.isFinite(x.framesEncoded))lines.push("Vídeo enviado · fotogramas codificados: "+x.framesEncoded);if((x.kind||x.mediaType)==="video"&&x.type==="inbound-rtp"&&Number.isFinite(x.framesDecoded))lines.push("Vídeo recibido · fotogramas decodificados: "+x.framesDecoded);}
   const smart=l.smart?.diagnostics();if(smart){lines.push("Smart Connection · vídeo: "+smart.tier);if(smart.videoFrozen)lines.push("El navegador detectó una pausa de vídeo recibido.");}
   if(l.videoStalls>=3)lines.push("Vídeo saliente sin avance detectado.");
  }
  if(call===c&&!diagout.hidden)diagout.textContent=lines.join("\n")||"Sin datos de conexión.";
 }
 diag.onclick=()=>{
  if(!diagout.hidden){diagout.hidden=true;clearInterval(diagTimer);diagTimer=null;return;}
  diagout.hidden=false;void refreshDiag();
  clearInterval(diagTimer);diagTimer=setInterval(()=>{if(!call){clearInterval(diagTimer);diagTimer=null;diagout.hidden=true;return;}void refreshDiag();},5000);
 };
 remote.onclick=()=>playRemote(remote);extra.onclick=()=>playRemote(extra);
 // r173: tocar la imagen muestra u oculta los botones (como en una videollamada normal).
 const toggleCallUi=()=>{const c=call;if(!c?.video||c.phase!=="active"||!host.dataset)return;c.uiTouched=true;host.dataset.videocallUi=host.dataset.videocallUi==="off"?"on":"off";};
 for(const el of [remote,extra,local])el?.addEventListener?.("click",toggleCallUi);
 async function profileName(id){const {data}=await db.from("gyste_profiles").select("display_name").eq("user_id",id).maybeSingle();return data?.display_name||"Contacto de Gyste";}
 add.onclick=async()=>{
  const c=call;if(!c||add.hidden)return;c.picking=!c.picking;ui();if(!c.picking)return;pick.replaceChildren();const hint=document.createElement("p");hint.textContent="Selecciona una conversación previa. La otra persona debe aprobar la incorporación.";pick.append(hint);
  try{const r=await db.rpc("gyste_chat_inbox_v1",{p_limit:30,p_offset:0});if(r.error)throw r.error;await refreshBlocked();const ids=[...new Set((r.data||[]).map(x=>x.peer_id))].filter(x=>uuid(x)&&!c.allowed.has(x)&&!isBlocked(x));if(!ids.length){hint.textContent="No hay otros contactos con conversaciones.";return;}const q=await db.from("gyste_profiles").select("user_id,display_name").in("user_id",ids);if(q.error)throw q.error;if(call!==c)return;
   for(const p of q.data||[]){const b=document.createElement("button");b.type="button";b.className="secondary";b.textContent=p.display_name||"Contacto";b.onclick=async()=>{if(call!==c||!c.roster.propose(uid,p.user_id))return;c.guest=p.user_id;c.picking=false;ui();say("Esperando permiso del otro participante…");clearPending(c);c.pendingTimer=setTimeout(()=>cancelGuest(c,"Invitación expirada"),60000);try{await send(c,c.initial,"propose",{guest:c.guest});}catch{cancelGuest(c,"No se pudo solicitar la incorporación.");}};pick.append(b);}
  }catch{hint.textContent="No se pudieron cargar los contactos.";}
 };
 function cancelGuest(c,message){if(call!==c||!c.guest)return;const g=c.guest;c.roster?.consent(g,false);tell(c,c.initial,"cancel-add",{guest:g});tell(c,g,"end");c.guest=null;clearPending(c);note.textContent="";say(message);ui();}
 approve.onclick=()=>{const c=call,g=c?.proposal;if(!g)return;if(isBlocked(g)){c.proposal=null;note.textContent="Has bloqueado a ese contacto.";tell(c,c.owner,"approve",{guest:g,allow:false});ui();return;}c.proposal=null;c.guest=g;note.textContent="Has autorizado la invitación. Esperando al contacto.";tell(c,c.owner,"approve",{guest:g,allow:true});ui();};
 deny.onclick=()=>{const c=call,g=c?.proposal;if(!g)return;c.proposal=null;note.textContent="";tell(c,c.owner,"approve",{guest:g,allow:false});ui();};
 async function receive(other,p){
  if(!alive()||!p||p.from!==other||p.to!==uid||!uuid(p.id)||!["invite","accept","end","propose","approve","cancel-add","commit","left","ready","offer","answer","ice","restart","look"].includes(p.kind))return;
  // Version marker: every signal sent since r101 carries v:2. A signal
  // without it comes from r100 or earlier (or from v01's "group-v2"
  // never existed: v01 uses event "call", handled in channel()). Do not
  // process it and do not leave the user in "Llamando…": say why.
  if(p.v!==2){if(p.kind==="invite"||(call&&call.id===p.id)){versionNotice();if(call&&call.id===p.id&&call.phase!=="active")finish(VERSION_MSG,true);}return;}
  if(p.kind==="invite"){
   if(call||opening||ending||finishedInvites.has(p.id)||other!==peer||typeof p.video!=="boolean"||p.owner!==other||!uuid(p.initial)||p.initial===other)return;
   if(isBlocked(other))return;
   const group=p.initial!==uid;if(group&&p.guest!==uid)return;
   if(group&&isBlocked(p.initial))return;
   // ERROR 003: adopt the caller's single deadline. An invite whose
   // deadline already passed is ignored (expired; this device must
   // not grant it extra time) and no phantom incoming call is left
   // behind. A v:2 invite from before this fix carries no exp:
   // transitional fallback to a local deadline (both phones should
   // run the same build); accepting never extends c.exp.
   const exp=typeof p.exp==="number"&&Number.isFinite(p.exp)?p.exp:null;
   if(exp!==null&&inviteRemainingMs(exp,serverNow())<=0)return;
   const c=call=create(p.id,other,p.initial,p.video,"incoming");c.exp=exp!==null?exp:inviteDeadline(serverNow());if(group){c.guest=uid;c.allowed.delete(c.initial);c.allowed.add(uid);note.textContent="Invitación grupal con "+await profileName(p.initial);}
   if(call!==c)return;say(group?"Invitación a llamada de tres personas":p.video?"Videollamada entrante":"Llamada de voz entrante");setTimer(c);ui();return;
  }
  const c=call;if(!c||c.id!==p.id||++c.count>1500)return;
  if(p.kind==="end"){
   if(c.owner===uid&&other===c.guest&&!c.allowed.has(other)){cancelGuest(c,"El contacto rechazó o salió de la invitación.");return;}
   if(c.owner!==uid&&other===c.owner){finish("La otra persona finalizó la llamada.");return;}
   if(c.allowed.has(other))leaveLeg(other,"Un participante salió.");return;
  }
  if(p.kind==="accept"&&c.owner===uid){
   if(other===c.initial&&c.phase==="outgoing"){c.localTrace.mark("accept_signal_received");c.phase="joining";ui();say("Invitación aceptada. Conectando audio y vídeo…");await connect(c,other);return;}
   if(other===c.guest&&c.roster?.snapshot().pending){if(!c.roster.consent(other,true)||c.roster.snapshot().members.length!==3)return;clearPending(c);c.allowed.add(other);try{await send(c,c.initial,"commit",{guest:other});await send(c,other,"commit",{guest:other});await connect(c,other);}catch{tell(c,c.initial,"left",{member:other});tell(c,other,"end");c.allowed.delete(other);c.roster.remove(other);c.guest=null;say("No se pudo incorporar al contacto.");ui();return;}note.textContent="";say("Conectando al tercer participante…");ui();return;}
  }
  if(p.kind==="propose"&&other===c.owner&&c.initial===uid&&c.phase==="active"&&uuid(p.guest)&&!c.allowed.has(p.guest)&&!c.guest&&!c.proposal&&!isBlocked(p.guest)){c.proposal=p.guest;note.textContent="¿Permitir que "+await profileName(p.guest)+" se una a la llamada?";ui();return;}
  if(p.kind==="approve"&&c.owner===uid&&other===c.initial&&p.guest===c.guest&&typeof p.allow==="boolean"){
   if(!p.allow){cancelGuest(c,"No se autorizó la incorporación.");return;}
   if(!c.roster.consent(other,true))return;
   try{c.guestExp=inviteDeadline(serverNow());await send(c,c.guest,"invite",{owner:uid,initial:c.initial,guest:c.guest,video:c.video,exp:c.guestExp});announceInvite(c.guest,c);say("Invitación enviada al tercer contacto. Debe abrir tu chat.");}catch{cancelGuest(c,"El tercer contacto no está disponible.");}return;
  }
  if(p.kind==="cancel-add"&&other===c.owner&&p.guest===(c.proposal||c.guest)){c.proposal=null;c.guest=null;c.committed=false;note.textContent="";ui();return;}
  if(p.kind==="commit"&&other===c.owner&&p.guest===c.guest&&c.stream&&!c.committed){
   c.committed=true;
   const otherGuest=uid===c.guest?c.initial:c.guest;
   c.allowed.add(c.guest);c.allowed.add(c.initial);await connect(c,c.owner);if(otherGuest!==uid&&!c.legs.has(otherGuest)&&!isBlocked(otherGuest))await connect(c,otherGuest);note.textContent="";return;
  }
  if(p.kind==="left"&&other===c.owner&&uuid(p.member)&&p.member!==uid&&p.member!==c.owner){if(c.allowed.has(p.member))leaveLeg(p.member,"Un participante salió.");c.guest=null;c.committed=false;ui();return;}
  if(!c.allowed.has(other)||!c.stream||!["joining","active"].includes(c.phase))return;
  if(p.kind==="look"){const seen=c.legs.get(other);if(seen)paintLook(seen.el,cleanLook(p.look));return;}
  // Error 004: before accepting a renegotiation signal (ICE restart,
  // offer or answer) from a leg, re-read my blocks (forced): if I
  // blocked this peer mid-call, cut the leg instead of renegotiating
  // with them. ICE candidates and "ready" are not renegotiation; if
  // the leg was already cut, the peer is out of c.allowed and their
  // signals were dropped by the check above.
  // SDP already applied to this leg cannot be applied a second time.
  // Ignore normal delivery retries before querying the blocks again.
  if((p.kind==="offer"||p.kind==="answer")&&c.legs.get(other)?.remoteSet)return;
  if(["restart","offer","answer"].includes(p.kind)){await refreshBlocked(true);if(call!==c||c.id!==p.id)return;if(isBlocked(other)){cutBlockedLeg(other);return;}}
  const l=leg(c,other);
  if(p.kind==="restart"){
   // ICE restart announcement: only the callee side (uid mayor) takes
   // it; the offering side (uid menor) is the one that sends it. Fresh
   // gate on this side too, in channel order, before the new offer.
   if(uid<other||!Number.isInteger(p.round)||p.round<=l.restartRound)return;
   l.restartRound=p.round;clearTimeout(l.answerRetry);l.answerRetry=null;clearTimeout(l.reconnect);l.reconnect=null;
   l.gate=l.newGate();l.remoteSet=false;l.descriptionSent=false;say("Reconectando…");
   // ERROR 001, waiting side: if the announced offer never arrives,
   // the supervision watchdog ends the wait instead of hanging.
   armWatchdog(c,l,25000);
   return;
  }
  // Validate the SDP round before the gate consumes its one offer/answer.
  // A delayed description from the previous network must not block recovery.
  if(p.kind==="offer"||p.kind==="answer"){
   if(typeof p.sdp!=="string"||p.sdp.length>=65536)return;
   if(p.kind==="offer"&&(uid<other||
    !answerDecision({offered:l.localReady,remoteSet:l.remoteSet,restartRound:l.restartRound,answerRound:p.round}).accept))return;
   if(p.kind==="answer"&&(uid>other||
    !answerDecision({offered:l.offered,remoteSet:l.remoteSet,restartRound:l.restartRound,answerRound:p.round}).accept))return;
  }
  if((p.kind==="offer"||p.kind==="answer"||p.kind==="ice")&&!l.gate.accept({callId:c.id,from:other,to:uid,id:typeof p.sid==="string"?p.sid:"",kind:p.kind==="ice"?"candidate":p.kind,sdp:p.sdp,candidate:p.candidate})){if(!c.gateWarned){c.gateWarned=true;say("Señal de llamada rechazada. Comprueba que los dos usáis la misma versión de Gyste.");}return;}
  if(p.kind==="ready"){l.remoteReady=true;if(l.localReady&&uid<other)await offer(c,l);}
  else if(p.kind==="offer"){l.peerRound=l.restartRound;await remoteDesc(l,"offer",p.sdp);await l.pc.setLocalDescription(await l.pc.createAnswer());await desc(c,l,"answer",{round:l.peerRound});}
  else if(p.kind==="answer"){await remoteDesc(l,"answer",p.sdp);}
  else if(p.kind==="ice"&&typeof p.candidate?.candidate==="string"&&p.candidate.candidate.startsWith("candidate:")&&p.candidate.candidate.length<2048){const x={candidate:p.candidate.candidate,sdpMid:typeof p.candidate.sdpMid==="string"?p.candidate.sdpMid.slice(0,80):null,sdpMLineIndex:Number.isInteger(p.candidate.sdpMLineIndex)?p.candidate.sdpMLineIndex:null};if(l.remoteSet)await l.pc.addIceCandidate(x).catch(()=>{});else if(l.in.length<128)l.in.push(x);}
 }
 // Mid-call block watch triggers: returning to the foreground, and
 // a block/unblock that succeeds in this same page (index.html
 // dispatches "gyste-blocks-changed" right after verifying it),
 // which also invalidates the 30 s block cache at once.
 // Recover a missed broadcast from the existing private, persisted invite.
 // The authenticated SELECT policy only permits the two participants.
 async function pollInvite(){
  if(!alive()||document.hidden||invitePollController||opening||ending)return;
  const before=call;
  // The persisted invitation is our fallback precisely when Realtime is
  // unavailable. Keep the existing visible-chat, account and 4s cadence
  // guards; do not create a subscription until the user accepts.
  if(before&&before.phase!=="outgoing"&&before.phase!=="incoming")return;
  // A stalled GET must not permanently lock out the next attempt. Match
  // the foreground fallback's slow-network budget (10 s per query, 14 s
  // total); cancel on expiry, hidden page or disposal. No extra poll loop.
  const controller=new AbortController();invitePollController=controller;
  const current=()=>invitePollController===controller&&!controller.signal.aborted&&alive()&&!document.hidden&&call===before&&!opening&&!ending;
  const deadline=performance.now()+14000;
  const cancelled=new Promise(resolve=>controller.signal.addEventListener("abort",()=>resolve(null),{once:true}));
  const overall=setTimeout(()=>controller.abort(),14000);
  async function read(query,one=false,expires=Infinity){
   if(!current())return null;
   const budget=Math.floor(Math.min(10000,deadline-performance.now(),expires-serverNow()));
   if(budget<=0)return null;
   const timer=setTimeout(()=>controller.abort(),budget);
   try{
    if(typeof query.abortSignal==="function")query=query.abortSignal(controller.signal);
    return await Promise.race([one?query.maybeSingle():Promise.resolve(query),cancelled]);
   }finally{clearTimeout(timer);}
  }
  try{
   let query=db.from("gyste_call_invites").select("call_id,caller_id,recipient_id,video,status,expires_at");
   if(before)query=query.eq("call_id",before.id);
   else query=query.eq("caller_id",peer).eq("recipient_id",uid).eq("status","pending").gt("expires_at",new Date(serverNow()-600000).toISOString());
   const result=await read(query.order("created_at",{ascending:false}).limit(1),true,before?.exp||Infinity);
   if(!current())return;
   const {data,error}=result||{error:true};
   if(error){if(before)before.inviteCheck="No se pudo consultar la invitación en el servidor.";return;}
   if(data&&typeof globalThis.gysteSyncServerClock==="function"){try{await Promise.race([globalThis.gysteSyncServerClock(),cancelled]);}catch{}if(!current())return;}
   if(before){
    before.inviteCheck=data?"Invitación en servidor: "+({pending:"pendiente",accepted:"aceptada",rejected:"rechazada",cancelled:"cancelada",expired:"caducada"}[data.status]||"estado desconocido"):"Invitación todavía no confirmada por el servidor.";
    if(!data||data.call_id!==before.id)return;
    const outgoing=before.owner===uid&&data.caller_id===uid&&data.recipient_id===peer;
    const incoming=before.owner===peer&&data.caller_id===peer&&data.recipient_id===uid;
    if(!outgoing&&!incoming)return;
    before.localInviteState=data.status;
    if(["rejected","cancelled","expired"].includes(data.status)||
       incoming&&before.phase==="incoming"&&data.status==="pending"&&Date.parse(data.expires_at)<=serverNow()){
     finish("La invitación ya no está disponible.",false);return;
    }
    if(incoming&&before.phase==="incoming"&&data.status==="accepted"){
     finish("Llamada atendida en otro dispositivo.",false);return;
    }
    if(outgoing&&before.phase==="outgoing"&&before.stream&&data.status==="accepted"){
     serial=serial.then(async()=>{if(call===before&&before.phase==="outgoing"){before.localTrace.mark("accept_signal_received");before.phase="joining";ui();say("Invitación aceptada. Conectando audio y vídeo…");await connect(before,peer);}}).catch(()=>{if(call===before)finish("No se pudo establecer la conexión.",true);});
    }
    return;
   }
   if(!data||data.caller_id!==peer||data.recipient_id!==uid||finishedInvites.has(data.call_id))return;
   const exp=Date.parse(data.expires_at);
   const d=externalInviteDecision({id:data.call_id,from:peer,video:data.video,expiresAt:exp,status:data.status},serverNow());
   if(d.state!=="live")return;
   // Recovery has no broadcast to fall back on. Require a fresh block
   // check rather than displaying a call after an unconfirmed lookup.
   const epoch=blockEpoch;
   const blocks=await read(db.from("gyste_blocks").select("blocked_id").eq("blocker_id",uid),false,exp);
   if(!current()||epoch!==blockEpoch||blocks?.error||!Array.isArray(blocks?.data))return;
   blocked=new Set(blocks.data.map(x=>x.blocked_id).filter(uuid));blockedAt=Date.now();
   if(isBlocked(peer)||finishedInvites.has(data.call_id)||exp<=serverNow())return;
   const c=call=create(data.call_id,peer,uid,data.video,"incoming");c.exp=exp;c.inviteCheck="Invitación recuperada del servidor.";
   say(data.video?"Videollamada entrante":"Llamada de voz entrante");setTimer(c);ui();
  }catch{if(before&&call===before)before.inviteCheck="No se pudo consultar la invitación en el servidor.";}
  finally{clearTimeout(overall);if(invitePollController===controller)invitePollController=null;}
 }
 const onVisible=()=>{if(document.visibilityState!=="visible"){invitePollController?.abort();return;}if(call){void checkBlockedLegs(call);void checkVideo(call);for(const l of call.legs.values()){if(["disconnected","failed"].includes(l.pc.connectionState))scheduleRecovery(call,l);if(l.el.srcObject)playRemote(l.el);}ui();}void pollInvite();};
 const onNetwork=()=>{
  const c=call;if(!c||navigator.onLine===false)return;
  for(const l of c.legs.values())if(smartShouldRecover(l.pc))scheduleRecovery(c,l);
  void checkSmart(c);
 };
 const networkInfo=navigator.connection;
 const onBlocksChanged=()=>{invalidateBlockRead();if(call)void checkBlockedLegs(call);};
 const armRing=()=>{unlockRing();if(ringContext)void preparePhoneBell(ringContext).catch(()=>{});};document.addEventListener("pointerdown",armRing,{capture:true});
 const dispose=()=>{if(disposed)return;document.removeEventListener("pointerdown",armRing,true);stopRing();if(ringContext&&ringContext!==window.gysteCallAudioContext)void ringContext.close().catch(()=>{});clearInterval(invitePollTimer);invitePollController?.abort();invalidateBlockRead();finish("Llamada cerrada");disposed=true;resetPrivateReport();copyReport.remove();copyReportStatus.remove();copyReportText.remove();for(const el of players)for(const event of playbackEvents)el.removeEventListener(event,updateRemotePlayback);restore.remove();playbackHint.remove();recoverMic.remove();observer.disconnect();window.removeEventListener("pagehide",dispose);window.removeEventListener("online",onNetwork);networkInfo?.removeEventListener?.("change",onNetwork);document.removeEventListener("visibilitychange",onVisible);window.removeEventListener("gyste-blocks-changed",onBlocksChanged);for(const s of channels.values()){s.settle?.(false);if(!s.reopening)void db.removeChannel(s.ch);}channels.clear();if(inviteCh){void db.removeChannel(inviteCh);inviteCh=null;}};
 const observer=new MutationObserver(()=>{if(!alive())dispose();});observer.observe(document.body,{childList:true,subtree:true});window.addEventListener("pagehide",dispose,{once:true});window.addEventListener("online",onNetwork);networkInfo?.addEventListener?.("change",onNetwork);document.addEventListener("visibilitychange",onVisible);window.addEventListener("gyste-blocks-changed",onBlocksChanged);channel(peer);void refreshBlocked(true);listenInvites();invitePollTimer=setInterval(()=>void pollInvite(),4000);
 const pending=pendingInvites.get(peer);
 if(INVITE_NOTICES_ENABLED&&pending){pendingInvites.delete(peer);const pexp=pending.exp||0;if(pexp?inviteRemainingMs(pexp,serverNow())>0:Date.now()-pending.at<45000){const c=call=create(pending.id,peer,uid,pending.video,"incoming");c.exp=pexp||inviteDeadline(Date.now());say(pending.video?"Videollamada entrante":"Llamada de voz entrante");setTimer(c);}}
 // Llamadas definitivas (r107; origen: Misión 1): invitación externa
 // — llegó por notificación push con GYSTE cerrado y el usuario tocó
 // el aviso. opts.externalInvite la trae la app ya resuelta contra
 // la tabla blanca del SW y contrastada con la fila persistida de
 // gyste_call_invites (su status manda). La caducidad es la ÚNICA
 // del servidor: expiresAt absoluto, sellado por el RPC al crear la
 // invitación; se adopta como c.exp y setTimer deriva el tiempo que
 // QUEDA, nunca 45 s nuevos. Si ya no está vigente o caducó, es una
 // llamada perdida y no se crea ninguna llamada fantasma.
 const ext=externalInvite;
 if(ext&&!call&&ext.from===peer){
  const decision=externalInviteDecision({id:ext.id,from:ext.from,video:ext.video,expiresAt:ext.expiresAt,status:ext.status},serverNow());
  if(decision.state==="not_live"){note.textContent="Llamada perdida: la invitación ya no está vigente.";}
  else if(decision.state==="expired"){note.textContent="Llamada perdida: la invitación ya caducó.";}
  else if(decision.state==="live"){
   const c=call=create(ext.id,peer,uid,ext.video,"incoming");c.exp=ext.expiresAt;
   say(ext.video?"Videollamada entrante":"Llamada de voz entrante");setTimer(c);
   if(ext.autoReject){try{host.dispatchEvent(new CustomEvent("gyste-call-rejected",{detail:{id:ext.id,peer}}));}catch{}finish("Invitación rechazada",true);}
   else if(ext.autoAccept){void accept.onclick();}
  }
 }
 ui();void pollInvite();
 return {dispose, busy:()=>!disposed&&(!!call||opening||ending)};
}
export function mountGysteGroupCalls(opts){return mountGroupCalls({...opts,createGroupRoster});}
