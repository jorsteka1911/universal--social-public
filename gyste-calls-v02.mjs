// Experimental direct mesh, at most three participants. Each pair uses a private authorized Realtime topic. No TURN or background ring.
import {createGroupRoster} from './gyste-group-roster-v01.mjs';
function mountGroupCalls({db,uid,peer,host,valid,createGroupRoster}){
 const $=n=>host.querySelector("[data-call-"+n+"]"),status=$("status"),audio=$("audio"),video=$("video"),accept=$("accept"),reject=$("reject"),end=$("end"),mute=$("mute"),cam=$("cam"),local=$("local"),remote=$("remote"),add=$("add"),pick=$("pick"),approve=$("approve"),deny=$("deny"),extra=$("extra"),note=$("note");
 const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
 if(![uid,peer].every(uuid)||uid===peer||!globalThis.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia){status.textContent="Llamadas no disponibles en este navegador.";return;}
 let disposed=false,call=null,serial=Promise.resolve(),opening=false;const channels=new Map();
 const alive=()=>!disposed&&host.isConnected&&valid();
 const say=t=>{if(alive())status.textContent=t;};
 function ui(){
  const c=call;const busy=!!c||opening;audio.disabled=video.disabled=busy||!channels.get(peer)?.ready;
  accept.hidden=reject.hidden=c?.phase!=="incoming";end.hidden=!c;mute.hidden=!c?.stream;cam.hidden=!c?.stream?.getVideoTracks().length;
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
   ch.subscribe(s=>{if(!alive())return;state.ready=s==="SUBSCRIBED";if(state.ready){clearTimeout(timer);resolve(state);if(!call)say("Llamadas de prueba: abre el chat en ambos teléfonos.");}else if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(s)){clearTimeout(timer);reject(Error("Canal no autorizado"));if(call?.legs.has(other))leaveLeg(other,"Conexión interrumpida");}ui();});
  });state.promise.catch(()=>{});return state;
 }
 async function send(c,to,kind,data={}){
  if(!alive())throw Error("Pantalla cerrada");const st=channel(to);await st.promise;if(!alive()||!st.ready)throw Error("Canal no disponible");
  const res=await st.ch.send({type:"broadcast",event:"group-v2",payload:{id:c.id,from:uid,to,kind,...data}});if(res!=="ok")throw Error("Señal no confirmada");
 }
 const tell=(c,to,kind,data)=>{void send(c,to,kind,data).catch(()=>{});};
 function create(id,owner,initial,withVideo,phase){return {id,owner,initial,video:withVideo,phase,stream:null,legs:new Map(),allowed:new Set([owner,initial]),roster:owner===uid?createGroupRoster(owner,initial):null,proposal:null,pendingTimer:null,timer:null,picking:false,count:0,guest:null};}
 function setTimer(c,ms=45000){clearTimeout(c.timer);c.timer=setTimeout(()=>{if(call===c&&c.phase!=="active")finish("La invitación o conexión agotó el tiempo.",true)},ms);}
 function clearPending(c){clearTimeout(c.pendingTimer);c.pendingTimer=null;}
 function finish(message,notify=false){
  const c=call;call=null;if(c){clearTimeout(c.timer);clearPending(c);if(notify){for(const other of new Set([...c.allowed,...(c.guest?[c.guest]:[])]))if(other!==uid)tell(c,other,"end");}for(const l of c.legs.values()){clearInterval(l.retry);l.pc.close();}c.stream?.getTracks().forEach(t=>t.stop());}
  local.srcObject=remote.srcObject=extra.srcObject=null;mute.textContent="Silenciar";cam.textContent="Apagar cámara";note.textContent="";say(message);ui();
 }
 function leaveLeg(other,message){
  const c=call;if(!c)return;const l=c.legs.get(other);if(l){clearInterval(l.retry);l.pc.close();l.el.srcObject=null;c.legs.delete(other);}c.allowed.delete(other);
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
  const l={pc,el,other,remoteSet:false,offered:false,descriptionSent:false,in:[],out:[],retry:null,attempts:0,remoteReady:false,localReady:false};c.legs.set(other,l);c.stream.getTracks().forEach(t=>pc.addTrack(t,c.stream));
  pc.ontrack=e=>{if(call!==c||!c.legs.has(other))return;el.srcObject=e.streams[0]||new MediaStream([e.track]);ui();void el.play().catch(()=>say("Pulsa el vídeo para escuchar."));};
  pc.onicecandidate=e=>{if(call!==c||!e.candidate)return;const candidate=e.candidate.toJSON();if(!l.descriptionSent){if(l.out.length<128)l.out.push(candidate);}else tell(c,other,"ice",{candidate});};
  pc.onconnectionstatechange=()=>{if(call!==c||!c.legs.has(other))return;if(pc.connectionState==="connected"){clearInterval(l.retry);c.phase="active";clearTimeout(c.timer);say("Conectado · "+(1+[...c.legs.values()].filter(x=>x.pc.connectionState==="connected").length)+" participantes");ui();}else if(pc.connectionState==="failed"){leaveLeg(other,"No se pudo conectar con un participante. Prueba otra red.");}else if(pc.connectionState==="disconnected")say("Conexión interrumpida temporalmente.");};
  return l;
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
  if(call||opening||!alive()||!channels.get(peer)?.ready)return;opening=true;ui();const c=call=create(crypto.randomUUID(),uid,peer,withVideo,"outgoing");say("Solicitando permiso…");ui();setTimer(c);
  try{await media(c);await send(c,peer,"invite",{video:withVideo,owner:uid,initial:peer});say("Llamando…");}catch{if(call===c)finish("No se pudo iniciar la llamada.",true);}finally{opening=false;ui();}
 }
 audio.onclick=()=>void start(false);video.onclick=()=>void start(true);
 accept.onclick=async()=>{const c=call;if(c?.phase!=="incoming")return;c.phase="joining";ui();say("Solicitando permiso…");try{await media(c);await send(c,c.owner,"accept");if(!c.guest)await connect(c,c.owner);setTimer(c);}catch{if(call===c)finish("No se pudo acceder al micrófono o cámara.",true);}};
 reject.onclick=()=>finish("Invitación rechazada",true);end.onclick=()=>finish("Llamada finalizada",true);
 mute.onclick=()=>{const t=call?.stream?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;mute.textContent=t.enabled?"Silenciar":"Activar micrófono";}};
 cam.onclick=()=>{const t=call?.stream?.getVideoTracks()[0];if(t){t.enabled=!t.enabled;cam.textContent=t.enabled?"Apagar cámara":"Activar cámara";}};
 remote.onclick=()=>void remote.play().catch(()=>{});extra.onclick=()=>void extra.play().catch(()=>{});
 async function profileName(id){const {data}=await db.from("gyste_profiles").select("display_name").eq("user_id",id).maybeSingle();return data?.display_name||"Contacto de Gyste";}
 add.onclick=async()=>{
  const c=call;if(!c||add.hidden)return;c.picking=!c.picking;ui();if(!c.picking)return;pick.replaceChildren();const hint=document.createElement("p");hint.textContent="Selecciona una conversación previa. La otra persona debe aprobar la incorporación.";pick.append(hint);
  try{const r=await db.rpc("gyste_chat_inbox_v1",{p_limit:30,p_offset:0});if(r.error)throw r.error;const ids=[...new Set((r.data||[]).map(x=>x.peer_id))].filter(x=>uuid(x)&&!c.allowed.has(x));if(!ids.length){hint.textContent="No hay otros contactos con conversaciones.";return;}const q=await db.from("gyste_profiles").select("user_id,display_name").in("user_id",ids);if(q.error)throw q.error;if(call!==c)return;
   for(const p of q.data||[]){const b=document.createElement("button");b.type="button";b.className="secondary";b.textContent=p.display_name||"Contacto";b.onclick=async()=>{if(call!==c||!c.roster.propose(uid,p.user_id))return;c.guest=p.user_id;c.picking=false;ui();say("Esperando permiso del otro participante…");clearPending(c);c.pendingTimer=setTimeout(()=>cancelGuest(c,"Invitación expirada"),60000);try{await send(c,c.initial,"propose",{guest:c.guest});}catch{cancelGuest(c,"No se pudo solicitar la incorporación.");}};pick.append(b);}
  }catch{hint.textContent="No se pudieron cargar los contactos.";}
 };
 function cancelGuest(c,message){if(call!==c||!c.guest)return;const g=c.guest;c.roster?.consent(g,false);tell(c,c.initial,"cancel-add",{guest:g});tell(c,g,"end");c.guest=null;clearPending(c);note.textContent="";say(message);ui();}
 approve.onclick=()=>{const c=call,g=c?.proposal;if(!g)return;c.proposal=null;c.guest=g;note.textContent="Has autorizado la invitación. Esperando al contacto.";tell(c,c.owner,"approve",{guest:g,allow:true});ui();};
 deny.onclick=()=>{const c=call,g=c?.proposal;if(!g)return;c.proposal=null;note.textContent="";tell(c,c.owner,"approve",{guest:g,allow:false});ui();};
 async function receive(other,p){
  if(!alive()||!p||p.from!==other||p.to!==uid||!uuid(p.id)||!["invite","accept","end","propose","approve","cancel-add","commit","left","ready","offer","answer","ice"].includes(p.kind))return;
  if(p.kind==="invite"){
   if(call||opening||other!==peer||typeof p.video!=="boolean"||p.owner!==other||!uuid(p.initial)||p.initial===other)return;
   const group=p.initial!==uid;if(group&&p.guest!==uid)return;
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
  if(p.kind==="propose"&&other===c.owner&&c.initial===uid&&c.phase==="active"&&uuid(p.guest)&&!c.allowed.has(p.guest)&&!c.guest&&!c.proposal){c.proposal=p.guest;note.textContent="¿Permitir que "+await profileName(p.guest)+" se una a la llamada?";ui();return;}
  if(p.kind==="approve"&&c.owner===uid&&other===c.initial&&p.guest===c.guest&&typeof p.allow==="boolean"){
   if(!p.allow){cancelGuest(c,"No se autorizó la incorporación.");return;}
   if(!c.roster.consent(other,true))return;
   try{await send(c,c.guest,"invite",{owner:uid,initial:c.initial,guest:c.guest,video:c.video});say("Invitación enviada al tercer contacto. Debe abrir tu chat.");}catch{cancelGuest(c,"El tercer contacto no está disponible.");}return;
  }
  if(p.kind==="cancel-add"&&other===c.owner&&p.guest===(c.proposal||c.guest)){c.proposal=null;c.guest=null;c.committed=false;note.textContent="";ui();return;}
  if(p.kind==="commit"&&other===c.owner&&p.guest===c.guest&&c.stream&&!c.committed){
   c.committed=true;
   const otherGuest=uid===c.guest?c.initial:c.guest;
   c.allowed.add(c.guest);c.allowed.add(c.initial);await connect(c,c.owner);if(otherGuest!==uid&&!c.legs.has(otherGuest))await connect(c,otherGuest);note.textContent="";return;
  }
  if(p.kind==="left"&&other===c.owner&&uuid(p.member)&&p.member!==uid&&p.member!==c.owner){if(c.allowed.has(p.member))leaveLeg(p.member,"Un participante salió.");c.guest=null;c.committed=false;ui();return;}
  if(!c.allowed.has(other)||!c.stream||!["joining","active"].includes(c.phase))return;
  const l=leg(c,other);
  if(p.kind==="ready"){l.remoteReady=true;if(l.localReady&&uid<other)await offer(c,l);}
  else if(p.kind==="offer"&&uid>other&&l.localReady&&!l.remoteSet&&typeof p.sdp==="string"&&p.sdp.length<65536){await remoteDesc(l,"offer",p.sdp);await l.pc.setLocalDescription(await l.pc.createAnswer());await desc(c,l,"answer");}
  else if(p.kind==="answer"&&uid<other&&l.offered&&!l.remoteSet&&typeof p.sdp==="string"&&p.sdp.length<65536){await remoteDesc(l,"answer",p.sdp);}
  else if(p.kind==="ice"&&typeof p.candidate?.candidate==="string"&&p.candidate.candidate.startsWith("candidate:")&&p.candidate.candidate.length<2048){const x={candidate:p.candidate.candidate,sdpMid:typeof p.candidate.sdpMid==="string"?p.candidate.sdpMid.slice(0,80):null,sdpMLineIndex:Number.isInteger(p.candidate.sdpMLineIndex)?p.candidate.sdpMLineIndex:null};if(l.remoteSet)await l.pc.addIceCandidate(x).catch(()=>{});else if(l.in.length<128)l.in.push(x);}
 }
 const dispose=()=>{if(disposed)return;finish("Llamada cerrada");disposed=true;observer.disconnect();window.removeEventListener("pagehide",dispose);for(const s of channels.values())void db.removeChannel(s.ch);channels.clear();};
 const observer=new MutationObserver(()=>{if(!alive())dispose();});observer.observe(document.body,{childList:true,subtree:true});window.addEventListener("pagehide",dispose,{once:true});channel(peer);ui();
}
export function mountGysteGroupCalls(opts){return mountGroupCalls({...opts,createGroupRoster});}
