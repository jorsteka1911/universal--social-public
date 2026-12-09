// Experimental direct mesh, at most three participants. Each pair uses a private authorized Realtime topic. No TURN. Signaling checked by gyste-call-signal-gate.mjs (one gate per leg). r101: version-marked signaling (v:2), camera flip, ICE restart recovery, getStats diagnostics, per-user invite notices (only while Gyste is open) and blocked-contact checks.
import {createGroupRoster} from './gyste-group-roster-v01.mjs';
import {createCallSignalGate} from './gyste-call-signal-gate.mjs';
import {planIceRecovery,nextFacing,summarizeStats,diagLines} from './gyste-call-reconnect-v01.mjs';
// Invites announced on the per-user topic while another chat is open.
// Module scope on purpose: it survives moving between chats within the
// same page session, so the callee can still answer inside the 45 s
// window. It is only a notice: the negotiation stays on the pair topic.
const pendingInvites=new Map();
function mountGroupCalls({db,uid,peer,host,valid,createGroupRoster}){
 const $=n=>host.querySelector("[data-call-"+n+"]"),status=$("status"),audio=$("audio"),video=$("video"),accept=$("accept"),reject=$("reject"),end=$("end"),mute=$("mute"),cam=$("cam"),local=$("local"),remote=$("remote"),add=$("add"),pick=$("pick"),approve=$("approve"),deny=$("deny"),extra=$("extra"),note=$("note"),flip=$("flip"),diag=$("diag"),diagout=$("diagout");
 const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
 if(![uid,peer].every(uuid)||uid===peer||!globalThis.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia){status.textContent="Llamadas no disponibles en este navegador.";return;}
 let disposed=false,call=null,serial=Promise.resolve(),opening=false;const channels=new Map();
 let diagTimer=null,lastVersionNotice=0,blocked=new Set(),blockedAt=0,inviteCh=null;
 const VERSION_MSG="La otra persona usa una versión anterior de Gyste; la llamada no puede conectarse.";
 const alive=()=>!disposed&&host.isConnected&&valid();
 const say=t=>{if(alive())status.textContent=t;};
 function versionNotice(){const now=Date.now();if(now-lastVersionNotice<5000)return;lastVersionNotice=now;say(VERSION_MSG);}
 async function refreshBlocked(force=false){
  if(!force&&Date.now()-blockedAt<30000)return blocked;
  try{const {data,error}=await db.from("gyste_blocks").select("blocked_id").eq("blocker_id",uid);if(error)throw error;blocked=new Set((data||[]).map(x=>x.blocked_id).filter(uuid));blockedAt=Date.now();}catch{}
  return blocked;
 }
 const isBlocked=id=>blocked.has(id);
 function ui(){
  const c=call;const busy=!!c||opening;audio.disabled=video.disabled=busy||!channels.get(peer)?.ready;
  accept.hidden=reject.hidden=c?.phase!=="incoming";end.hidden=!c;mute.hidden=!c?.stream;cam.hidden=!c?.stream?.getVideoTracks().length;
  flip.hidden=!c?.stream?.getVideoTracks().length;if(c?.stream)flip.textContent=c.facing==="user"?"Cámara trasera":"Cámara frontal";
  diag.hidden=!c;if(!c){diagout.hidden=true;diagout.textContent="";}
  local.hidden=!c?.stream?.getVideoTracks().length;remote.hidden=!remote.srcObject;extra.hidden=!extra.srcObject;
  add.hidden=!(c?.owner===uid&&c?.phase==="active"&&c?.roster?.snapshot().members.length===2&&!c?.roster?.snapshot().pending&&!c?.guest&&[...c.legs.values()].some(l=>l.pc.connectionState==="connected"));
  pick.hidden=add.hidden||!c?.picking;approve.hidden=deny.hidden=!c?.proposal;
 }
 function channel(other){
  if(!uuid(other)||other===uid)throw Error("Contacto inválido");
  if(channels.has(other))return channels.get(other);
  const ch=db.channel("gyste-call:v1:"+[uid,other].sort().join(":"),{config:{private:true,broadcast:{self:false,ack:true}}});
  const state={ch,ready:false,promise:null};channels.set(other,state);
  state.promise=new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error("Canal no disponible")),12000);
   ch.on("broadcast",{event:"group-v2"},({payload})=>{serial=serial.then(()=>receive(other,payload)).catch(()=>{if(alive())say("No se pudo procesar una señal de llamada.");});});
   // v01 (r98 and earlier) signals on the same topic with event "call":
   // it never hears "group-v2", so detect it and say why instead of
   // leaving the user in "Llamando…" until the 45 s timer.
   ch.on("broadcast",{event:"call"},({payload})=>{serial=serial.then(()=>{if(!payload||payload.from!==other||payload.to!==uid)return;versionNotice();if(call&&call.phase!=="active"&&(other===peer||call.legs.has(other)||call.owner===other))finish(VERSION_MSG,true);}).catch(()=>{});});
   ch.subscribe(s=>{if(!alive())return;state.ready=s==="SUBSCRIBED";if(state.ready){clearTimeout(timer);resolve(state);if(!call)say("Llamadas de prueba: abre el chat en ambos teléfonos.");}else if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(s)){clearTimeout(timer);reject(Error("Canal no autorizado"));if(call?.legs.has(other))leaveLeg(other,"Conexión interrumpida");}ui();});
  });state.promise.catch(()=>{});return state;
 }
 async function send(c,to,kind,data={}){
  if(!alive())throw Error("Pantalla cerrada");const st=channel(to);await st.promise;if(!alive()||!st.ready)throw Error("Canal no disponible");
  const res=await st.ch.send({type:"broadcast",event:"group-v2",payload:{id:c.id,from:uid,to,kind,...data,v:2,...((kind==="offer"||kind==="answer"||kind==="ice")?{sid:crypto.randomUUID()}:{})}});if(res!=="ok")throw Error("Señal no confirmada");
 }
 const tell=(c,to,kind,data)=>{void send(c,to,kind,data).catch(()=>{});};
 // Per-user invite notice topic ("gyste-call:v1:<uid>"): used ONLY to
 // announce "you have an incoming call from X" while the callee has
 // another chat open. Negotiation always stays on the pair topic. If
 // the live Realtime policies do not authorize this topic, subscribe
 // fails and both helpers below silently do nothing: the feature is
 // designed but inactive until ChatGPT confirms the policies allow it.
 function announceInvite(to,c){
  try{
   const ch=db.channel("gyste-call:v1:"+to,{config:{private:true,broadcast:{self:false,ack:true}}});
   const done=()=>{void db.removeChannel(ch);};const timer=setTimeout(done,8000);
   ch.subscribe(s=>{if(s==="SUBSCRIBED"){void ch.send({type:"broadcast",event:"call-invite",payload:{id:c.id,from:uid,to,kind:"invite",video:c.video,v:2}}).catch(()=>{}).finally(()=>{clearTimeout(timer);done();});}else if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(s)){clearTimeout(timer);done();}});
  }catch{}
 }
 async function onAnnounce(p){
  if(!alive()||!p||p.kind!=="invite"||p.v!==2||p.to!==uid||!uuid(p.from)||!uuid(p.id)||typeof p.video!=="boolean"||p.from===uid)return;
  if(p.from===peer||call)return;
  pendingInvites.set(p.from,{id:p.id,video:p.video,at:Date.now()});
  note.textContent="📞 Llamada entrante de "+await profileName(p.from)+": abre su chat para responder.";
 }
 function listenInvites(){
  try{
   inviteCh=db.channel("gyste-call:v1:"+uid,{config:{private:true,broadcast:{self:false,ack:true}}});
   inviteCh.on("broadcast",{event:"call-invite"},({payload})=>{void onAnnounce(payload);});
   inviteCh.subscribe(()=>{});
  }catch{inviteCh=null;}
 }
 function create(id,owner,initial,withVideo,phase){return {id,owner,initial,video:withVideo,phase,stream:null,legs:new Map(),allowed:new Set([owner,initial]),roster:owner===uid?createGroupRoster(owner,initial):null,proposal:null,pendingTimer:null,timer:null,picking:false,count:0,guest:null,gateWarned:false,facing:"user"};}
 function setTimer(c,ms=45000){clearTimeout(c.timer);c.timer=setTimeout(()=>{if(call===c&&c.phase!=="active")finish("La invitación o conexión agotó el tiempo.",true)},ms);}
 function clearPending(c){clearTimeout(c.pendingTimer);c.pendingTimer=null;}
 function finish(message,notify=false){
  const c=call;call=null;clearInterval(diagTimer);diagTimer=null;diagout.hidden=true;diagout.textContent="";
  if(c){clearTimeout(c.timer);clearPending(c);if(notify){for(const other of new Set([...c.allowed,...(c.guest?[c.guest]:[])]))if(other!==uid)tell(c,other,"end");}for(const l of c.legs.values()){clearInterval(l.retry);clearTimeout(l.reconnect);l.pc.close();}c.stream?.getTracks().forEach(t=>t.stop());}
  local.srcObject=remote.srcObject=extra.srcObject=null;mute.textContent="Silenciar";cam.textContent="Apagar cámara";flip.textContent="Cámara trasera";note.textContent="";say(message);ui();
 }
 function leaveLeg(other,message){
  const c=call;if(!c)return;const l=c.legs.get(other);if(l){clearInterval(l.retry);clearTimeout(l.reconnect);l.pc.close();l.el.srcObject=null;c.legs.delete(other);}c.allowed.delete(other);
  if(c.owner===uid&&c.roster){if(other===c.initial){finish("La llamada principal terminó.",true);return;}c.roster.remove(other);if(other===c.guest)c.guest=null;for(const p of c.allowed)if(p!==uid)tell(c,p,"left",{member:other});}
  if(other===c.owner||c.legs.size===0)finish(message,false);else {say(message);ui();}
 }
 async function media(c){
  if(c.stream)return c.stream;
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:c.video?{width:{ideal:320},height:{ideal:240},frameRate:{ideal:12,max:15},facingMode:"user"}:false});
  if(!alive()||call!==c){stream.getTracks().forEach(t=>t.stop());throw Error("Cancelada");}
  c.stream=stream;local.srcObject=stream;ui();return stream;
 }
 function leg(c,other){
  if(call!==c||!c.stream||!c.allowed.has(other)||other===uid||c.legs.size>=2&&!c.legs.has(other))throw Error("Participante no autorizado");
  if(c.legs.has(other))return c.legs.get(other);
  const el=[...c.legs.values()].some(l=>l.el===remote)?extra:remote;
  const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
  const newGate=()=>createCallSignalGate({selfId:uid,peerId:other,callId:c.id,role:uid<other?"caller":"callee"});
  const l={pc,el,other,remoteSet:false,offered:false,descriptionSent:false,in:[],out:[],retry:null,attempts:0,remoteReady:false,localReady:false,gate:newGate(),newGate,iceRestarts:0,reconnect:null,restartRound:0};c.legs.set(other,l);c.stream.getTracks().forEach(t=>pc.addTrack(t,c.stream));
  pc.ontrack=e=>{if(call!==c||!c.legs.has(other))return;el.srcObject=e.streams[0]||new MediaStream([e.track]);ui();void el.play().catch(()=>say("Pulsa el vídeo para escuchar."));};
  pc.onicecandidate=e=>{if(call!==c||!e.candidate)return;const candidate=e.candidate.toJSON();if(!l.descriptionSent){if(l.out.length<128)l.out.push(candidate);}else tell(c,other,"ice",{candidate});};
  pc.onconnectionstatechange=()=>{if(call!==c||!c.legs.has(other))return;const state=pc.connectionState;
   if(state==="connected"){clearInterval(l.retry);clearTimeout(l.reconnect);l.reconnect=null;l.iceRestarts=0;c.phase="active";clearTimeout(c.timer);say("Conectado · "+(1+[...c.legs.values()].filter(x=>x.pc.connectionState==="connected").length)+" participantes");ui();}
   else if(state==="disconnected"||state==="failed"){say(state==="disconnected"?"Conexión interrumpida. Reconectando…":"Conexión perdida. Reconectando…");scheduleRecovery(c,l);}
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
   void restartLeg(c,l).catch(()=>{if(call===c&&c.legs.has(l.other))scheduleRecovery(c,l);});
  },plan.delayMs);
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
  await desc(c,l,"offer");
  say("Reconectando…");
 }
 async function desc(c,l,kind){await send(c,l.other,kind,{sdp:l.pc.localDescription.sdp});l.descriptionSent=true;for(const candidate of l.out.splice(0))tell(c,l.other,"ice",{candidate});}
 async function remoteDesc(l,type,sdp){await l.pc.setRemoteDescription({type,sdp});l.remoteSet=true;for(const x of l.in.splice(0))await l.pc.addIceCandidate(x).catch(()=>{});}
 async function offer(c,l){if(l.offered)return;l.offered=true;await l.pc.setLocalDescription(await l.pc.createOffer());await desc(c,l,"offer");}
 async function connect(c,other){
  const l=leg(c,other);if(l.localReady||l.connecting)return;l.connecting=true;await channel(other).promise;if(call!==c)return;
  l.localReady=true;l.connecting=false;
  const ping=()=>{if(call!==c||!c.legs.has(other)||++l.attempts>15){clearInterval(l.retry);if(call===c&&l.pc.connectionState!=="connected")leaveLeg(other,"No se pudo conectar con un participante.");return;}tell(c,other,"ready");};
  ping();l.retry=setInterval(ping,2500);
  if(l.remoteReady&&uid<other)await offer(c,l);
 }
 async function start(withVideo){
  if(call||opening||!alive()||!channels.get(peer)?.ready)return;opening=true;ui();
  await refreshBlocked();
  if(!alive()||call){opening=false;ui();return;}
  if(isBlocked(peer)){opening=false;say("Has bloqueado a esta persona. Desbloquéala en Seguridad para poder llamarla.");ui();return;}
  const c=call=create(crypto.randomUUID(),uid,peer,withVideo,"outgoing");say("Solicitando permiso…");ui();setTimer(c);
  try{await media(c);await send(c,peer,"invite",{video:withVideo,owner:uid,initial:peer});announceInvite(peer,c);say("Llamando…");}catch{if(call===c)finish("No se pudo iniciar la llamada.",true);}finally{opening=false;ui();}
 }
 audio.onclick=()=>void start(false);video.onclick=()=>void start(true);
 accept.onclick=async()=>{const c=call;if(c?.phase!=="incoming")return;await refreshBlocked();if(call!==c||c.phase!=="incoming")return;if(isBlocked(c.owner)){finish("Has bloqueado a esta persona.",false);return;}c.phase="joining";ui();say("Solicitando permiso…");try{await media(c);await send(c,c.owner,"accept");if(!c.guest)await connect(c,c.owner);setTimer(c);}catch{if(call===c)finish("No se pudo acceder al micrófono o cámara.",true);}};
 reject.onclick=()=>finish("Invitación rechazada",true);end.onclick=()=>finish("Llamada finalizada",true);
 mute.onclick=()=>{const t=call?.stream?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;mute.textContent=t.enabled?"Silenciar":"Activar micrófono";}};
 cam.onclick=()=>{const t=call?.stream?.getVideoTracks()[0];if(t){t.enabled=!t.enabled;cam.textContent=t.enabled?"Apagar cámara":"Activar cámara";}};
 flip.onclick=async()=>{
  const c=call;if(!c?.stream?.getVideoTracks().length)return;
  const next=nextFacing(c.facing);
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:320},height:{ideal:240},frameRate:{ideal:12,max:15},facingMode:next}});}catch{say("No se pudo cambiar de cámara.");return;}
  const track=stream.getVideoTracks()[0];
  if(call!==c||!track){stream.getTracks().forEach(t=>t.stop());return;}
  const old=c.stream.getVideoTracks()[0];track.enabled=old?old.enabled:true;
  const senders=[...c.legs.values()].map(l=>l.pc.getSenders().find(s=>s.track?.kind==="video")).filter(Boolean);
  let done=0;for(const s of senders){try{await s.replaceTrack(track);done++;}catch{break;}}
  if(done<senders.length){for(const s of senders.slice(0,done)){try{await s.replaceTrack(old);}catch{}}track.stop();say("Este navegador no permite cambiar la cámara durante la llamada.");return;}
  if(old){c.stream.removeTrack(old);old.stop();}
  c.stream.addTrack(track);c.facing=next;local.srcObject=c.stream;ui();
 };
 async function refreshDiag(){
  const c=call;if(!c||diagout.hidden)return;const lines=[];let i=0;
  for(const l of c.legs.values()){
   i++;let entries=[];try{const report=await l.pc.getStats();report.forEach(s=>entries.push(s));}catch{lines.push("Participante "+i+" · Sin datos de conexión.");continue;}
   lines.push(...diagLines("Participante "+i,summarizeStats(entries)));
  }
  if(call===c&&!diagout.hidden)diagout.textContent=lines.join("\n")||"Sin datos de conexión.";
 }
 diag.onclick=()=>{
  if(!diagout.hidden){diagout.hidden=true;clearInterval(diagTimer);diagTimer=null;return;}
  diagout.hidden=false;void refreshDiag();
  clearInterval(diagTimer);diagTimer=setInterval(()=>{if(!call){clearInterval(diagTimer);diagTimer=null;diagout.hidden=true;return;}void refreshDiag();},5000);
 };
 remote.onclick=()=>void remote.play().catch(()=>{});extra.onclick=()=>void extra.play().catch(()=>{});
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
  if(!alive()||!p||p.from!==other||p.to!==uid||!uuid(p.id)||!["invite","accept","end","propose","approve","cancel-add","commit","left","ready","offer","answer","ice","restart"].includes(p.kind))return;
  // Version marker: every signal sent since r101 carries v:2. A signal
  // without it comes from r100 or earlier (or from v01's "group-v2"
  // never existed: v01 uses event "call", handled in channel()). Do not
  // process it and do not leave the user in "Llamando…": say why.
  if(p.v!==2){if(p.kind==="invite"||(call&&call.id===p.id)){versionNotice();if(call&&call.id===p.id&&call.phase!=="active")finish(VERSION_MSG,true);}return;}
  if(p.kind==="invite"){
   if(call||opening||other!==peer||typeof p.video!=="boolean"||p.owner!==other||!uuid(p.initial)||p.initial===other)return;
   if(isBlocked(other))return;
   const group=p.initial!==uid;if(group&&p.guest!==uid)return;
   if(group&&isBlocked(p.initial))return;
   const c=call=create(p.id,other,p.initial,p.video,"incoming");if(group){c.guest=uid;c.allowed.delete(c.initial);c.allowed.add(uid);note.textContent="Invitación grupal con "+await profileName(p.initial);}
   if(call!==c)return;say(group?"Invitación a llamada de tres personas":p.video?"Videollamada entrante":"Llamada de voz entrante");setTimer(c);ui();return;
  }
  const c=call;if(!c||c.id!==p.id||++c.count>1500)return;
  if(p.kind==="end"){
   if(c.owner===uid&&other===c.guest&&!c.allowed.has(other)){cancelGuest(c,"El contacto rechazó o salió de la invitación.");return;}
   if(c.owner!==uid&&other===c.owner){finish("La otra persona finalizó la llamada.");return;}
   if(c.allowed.has(other))leaveLeg(other,"Un participante salió.");return;
  }
  if(p.kind==="accept"&&c.owner===uid){
   if(other===c.initial&&c.phase==="outgoing"){c.phase="joining";await connect(c,other);return;}
   if(other===c.guest&&c.roster?.snapshot().pending){if(!c.roster.consent(other,true)||c.roster.snapshot().members.length!==3)return;clearPending(c);c.allowed.add(other);try{await send(c,c.initial,"commit",{guest:other});await send(c,other,"commit",{guest:other});await connect(c,other);}catch{tell(c,c.initial,"left",{member:other});tell(c,other,"end");c.allowed.delete(other);c.roster.remove(other);c.guest=null;say("No se pudo incorporar al contacto.");ui();return;}note.textContent="";say("Conectando al tercer participante…");ui();return;}
  }
  if(p.kind==="propose"&&other===c.owner&&c.initial===uid&&c.phase==="active"&&uuid(p.guest)&&!c.allowed.has(p.guest)&&!c.guest&&!c.proposal&&!isBlocked(p.guest)){c.proposal=p.guest;note.textContent="¿Permitir que "+await profileName(p.guest)+" se una a la llamada?";ui();return;}
  if(p.kind==="approve"&&c.owner===uid&&other===c.initial&&p.guest===c.guest&&typeof p.allow==="boolean"){
   if(!p.allow){cancelGuest(c,"No se autorizó la incorporación.");return;}
   if(!c.roster.consent(other,true))return;
   try{await send(c,c.guest,"invite",{owner:uid,initial:c.initial,guest:c.guest,video:c.video});announceInvite(c.guest,c);say("Invitación enviada al tercer contacto. Debe abrir tu chat.");}catch{cancelGuest(c,"El tercer contacto no está disponible.");}return;
  }
  if(p.kind==="cancel-add"&&other===c.owner&&p.guest===(c.proposal||c.guest)){c.proposal=null;c.guest=null;c.committed=false;note.textContent="";ui();return;}
  if(p.kind==="commit"&&other===c.owner&&p.guest===c.guest&&c.stream&&!c.committed){
   c.committed=true;
   const otherGuest=uid===c.guest?c.initial:c.guest;
   c.allowed.add(c.guest);c.allowed.add(c.initial);await connect(c,c.owner);if(otherGuest!==uid&&!c.legs.has(otherGuest)&&!isBlocked(otherGuest))await connect(c,otherGuest);note.textContent="";return;
  }
  if(p.kind==="left"&&other===c.owner&&uuid(p.member)&&p.member!==uid&&p.member!==c.owner){if(c.allowed.has(p.member))leaveLeg(p.member,"Un participante salió.");c.guest=null;c.committed=false;ui();return;}
  if(!c.allowed.has(other)||!c.stream||!["joining","active"].includes(c.phase))return;
  const l=leg(c,other);
  if(p.kind==="restart"){
   // ICE restart announcement: only the callee side (uid mayor) takes
   // it; the offering side (uid menor) is the one that sends it. Fresh
   // gate on this side too, in channel order, before the new offer.
   if(uid<other||!Number.isInteger(p.round)||p.round<=l.restartRound)return;
   l.restartRound=p.round;clearTimeout(l.reconnect);l.reconnect=null;
   l.gate=l.newGate();l.remoteSet=false;l.descriptionSent=false;say("Reconectando…");return;
  }
  if((p.kind==="offer"||p.kind==="answer"||p.kind==="ice")&&!l.gate.accept({callId:c.id,from:other,to:uid,id:typeof p.sid==="string"?p.sid:"",kind:p.kind==="ice"?"candidate":p.kind,sdp:p.sdp,candidate:p.candidate})){if(!c.gateWarned){c.gateWarned=true;say("Señal de llamada rechazada. Comprueba que los dos usáis la misma versión de Gyste.");}return;}
  if(p.kind==="ready"){l.remoteReady=true;if(l.localReady&&uid<other)await offer(c,l);}
  else if(p.kind==="offer"&&uid>other&&l.localReady&&!l.remoteSet&&typeof p.sdp==="string"&&p.sdp.length<65536){await remoteDesc(l,"offer",p.sdp);await l.pc.setLocalDescription(await l.pc.createAnswer());await desc(c,l,"answer");}
  else if(p.kind==="answer"&&uid<other&&l.offered&&!l.remoteSet&&typeof p.sdp==="string"&&p.sdp.length<65536){await remoteDesc(l,"answer",p.sdp);}
  else if(p.kind==="ice"&&typeof p.candidate?.candidate==="string"&&p.candidate.candidate.startsWith("candidate:")&&p.candidate.candidate.length<2048){const x={candidate:p.candidate.candidate,sdpMid:typeof p.candidate.sdpMid==="string"?p.candidate.sdpMid.slice(0,80):null,sdpMLineIndex:Number.isInteger(p.candidate.sdpMLineIndex)?p.candidate.sdpMLineIndex:null};if(l.remoteSet)await l.pc.addIceCandidate(x).catch(()=>{});else if(l.in.length<128)l.in.push(x);}
 }
 const dispose=()=>{if(disposed)return;finish("Llamada cerrada");disposed=true;observer.disconnect();window.removeEventListener("pagehide",dispose);for(const s of channels.values())void db.removeChannel(s.ch);channels.clear();if(inviteCh){void db.removeChannel(inviteCh);inviteCh=null;}};
 const observer=new MutationObserver(()=>{if(!alive())dispose();});observer.observe(document.body,{childList:true,subtree:true});window.addEventListener("pagehide",dispose,{once:true});channel(peer);void refreshBlocked(true);listenInvites();
 const pending=pendingInvites.get(peer);
 if(pending){pendingInvites.delete(peer);if(Date.now()-pending.at<45000){const c=call=create(pending.id,peer,uid,pending.video,"incoming");say(pending.video?"Videollamada entrante":"Llamada de voz entrante");setTimer(c);}}
 ui();
}
export function mountGysteGroupCalls(opts){return mountGroupCalls({...opts,createGroupRoster});}
