// Experimental 1:1 calls. Private Realtime RLS required. STUN only, no TURN, no background ringing.
function mountGysteCalls({db,uid,peer,host,valid}){
 if(!host||!valid())return;
 const initialStatus=host.querySelector("[data-call-status]");
 if(!globalThis.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia){if(initialStatus)initialStatus.textContent="Este navegador no permite llamadas. Abre Gyste en Chrome mediante HTTPS.";return;}
 const topic="gyste-call:v1:"+[uid,peer].sort().join(":");
 const ch=db.channel(topic,{config:{private:true,broadcast:{self:false,ack:true}}});
 const $=id=>host.querySelector("[data-call-"+id+"]"),status=$("status"),audio=$("audio"),video=$("video"),accept=$("accept"),reject=$("reject"),end=$("end"),mute=$("mute"),cam=$("cam"),local=$("local"),remote=$("remote");
 let ready=false,disposed=false,c=null,serial=Promise.resolve(),lastInvite=0;
 const set=t=>{if(!disposed)status.textContent=t};
 const channelStatus=s=>({SUBSCRIBED:"Llamadas disponibles en pruebas. Ambos debéis abrir esta conversación.",CHANNEL_ERROR:"No se pudo autorizar o conectar el canal privado. Comprueba Internet y los permisos de conversación.",TIMED_OUT:"El canal privado no respondió. Vuelve a abrir la conversación.",CLOSED:"Canal cerrado. Vuelve a abrir la conversación."}[s]||"Conectando el canal privado…");
 function ui(){const busy=!!c;host.dataset.callBusy=String(busy);const group=host.querySelector("[data-call-group-toggle]");if(group)group.disabled=busy;audio.disabled=video.disabled=!ready||busy;accept.hidden=reject.hidden=c?.phase!=="incoming";end.hidden=!busy;mute.hidden=cam.hidden=!c?.stream;cam.hidden=!c?.stream?.getVideoTracks().length;local.hidden=!c?.stream?.getVideoTracks().length;remote.hidden=!c?.remote; }
 function send(call,kind,data={}){if(disposed||!ready||!valid())return Promise.reject(Error("Canal no disponible"));return ch.send({type:"broadcast",event:"call",payload:{id:call.id,from:uid,to:peer,kind,...data}}).then(r=>{if(r!=="ok")throw Error("Señal no confirmada");});}
 function reset(message="Llamada finalizada",notify=false){const old=c;c=null;if(old){clearTimeout(old.timer);if(notify)void send(old,"end").catch(()=>{});old.pc?.close();old.stream?.getTracks().forEach(t=>t.stop());}local.srcObject=remote.srcObject=null;mute.textContent="Silenciar";cam.textContent="Apagar cámara";set(message);ui();}
 function timeout(call,ms){clearTimeout(call.timer);call.timer=setTimeout(()=>{if(c===call)reset("No se pudo establecer la llamada. Comprueba la conexión.",true)},ms);}
 async function setup(call){
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:call.video?{width:{ideal:320},height:{ideal:240},frameRate:{ideal:15,max:20},facingMode:"user"}:false});
  if(disposed||!valid()||c!==call){stream.getTracks().forEach(t=>t.stop());throw Error("Llamada cancelada");}
  call.stream=stream;local.srcObject=stream;const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});call.pc=pc;stream.getTracks().forEach(t=>pc.addTrack(t,stream));ui();
  pc.ontrack=e=>{if(c!==call)return;remote.srcObject=e.streams[0]||new MediaStream([e.track]);call.remote=true;ui();void remote.play().catch(()=>set("Pulsa el vídeo para escuchar el audio."));};
  pc.onicecandidate=e=>{if(c!==call||!e.candidate)return;const data=e.candidate.toJSON();if(!call.sdpSent){if(call.out.length<128)call.out.push(data);}else void send(call,"ice",{candidate:data}).catch(()=>{});};
  pc.onconnectionstatechange=()=>{if(c!==call)return;if(pc.connectionState==="connected"){clearTimeout(call.timer);set("Conectado");}else if(pc.connectionState==="failed")reset("La red no permite conectar directamente. Prueba otra conexión.",true);else if(pc.connectionState==="disconnected"){set("Conexión interrumpida…");timeout(call,20000);}};
  return pc;
 }
 async function description(call,kind){await send(call,kind,{sdp:call.pc.localDescription.sdp});call.sdpSent=true;for(const candidate of call.out.splice(0))await send(call,"ice",{candidate});}
 async function applyDescription(call,type,sdp){await call.pc.setRemoteDescription({type,sdp});for(const candidate of call.in.splice(0))await call.pc.addIceCandidate(candidate).catch(()=>{});}
 const make=(id,video,phase)=>({id,video,phase,pc:null,stream:null,in:[],out:[],sdpSent:false,count:0,remote:false});
 async function start(withVideo){if(c||!ready||!valid())return;const call=c=make(crypto.randomUUID(),withVideo,"outgoing");set("Llamando…");ui();timeout(call,45000);try{await send(call,"invite",{video:withVideo});}catch{if(c===call)reset("No se pudo enviar la invitación.");}}
 audio.onclick=()=>void start(false);video.onclick=()=>void start(true);
 accept.onclick=async()=>{const call=c;if(call?.phase!=="incoming")return;call.phase="accepted";ui();set("Solicitando permiso…");try{await setup(call);await send(call,"accept");timeout(call,45000);set("Conectando…");}catch{if(c===call)reset("No se pudo iniciar cámara o micrófono.",true);}};
 reject.onclick=()=>reset("Llamada rechazada",true);end.onclick=()=>reset("Llamada finalizada",true);
 mute.onclick=()=>{const t=c?.stream?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;mute.textContent=t.enabled?"Silenciar":"Activar micrófono";}};
 cam.onclick=()=>{const t=c?.stream?.getVideoTracks()[0];if(t){t.enabled=!t.enabled;cam.textContent=t.enabled?"Apagar cámara":"Activar cámara";}};
 remote.onclick=()=>void remote.play().catch(()=>{});
 async function receive(p){
  if(disposed||!ready||!valid()||!p||p.from!==peer||p.to!==uid||typeof p.id!=="string"||!/^[a-f0-9-]{36}$/.test(p.id))return;
  if(p.kind==="invite"){if(c||typeof p.video!=="boolean"||Date.now()-lastInvite<3000)return;lastInvite=Date.now();c=make(p.id,p.video,"incoming");set(p.video?"Videollamada entrante":"Llamada de voz entrante");timeout(c,45000);ui();return;}
  const call=c;if(!call||p.id!==call.id||++call.count>300)return;
  if(p.kind==="end"){reset("La otra persona finalizó o rechazó la llamada.");return;}
  if(p.kind==="accept"&&call.phase==="outgoing"){call.phase="offering";set("Conectando…");await setup(call);await call.pc.setLocalDescription(await call.pc.createOffer());await description(call,"offer");call.phase="waiting_answer";timeout(call,45000);}
  else if(p.kind==="offer"&&call.phase==="accepted"&&typeof p.sdp==="string"&&p.sdp.length<65536){call.phase="answering";await applyDescription(call,"offer",p.sdp);await call.pc.setLocalDescription(await call.pc.createAnswer());await description(call,"answer");call.phase="negotiated";}
  else if(p.kind==="answer"&&call.phase==="waiting_answer"&&typeof p.sdp==="string"&&p.sdp.length<65536){await applyDescription(call,"answer",p.sdp);call.phase="negotiated";}
  else if(p.kind==="ice"&&p.candidate&&typeof p.candidate.candidate==="string"&&p.candidate.candidate.startsWith("candidate:")&&p.candidate.candidate.length<2048){const candidate={candidate:p.candidate.candidate,sdpMid:typeof p.candidate.sdpMid==="string"?p.candidate.sdpMid:null,sdpMLineIndex:Number.isInteger(p.candidate.sdpMLineIndex)?p.candidate.sdpMLineIndex:null};if(call.pc?.remoteDescription)await call.pc.addIceCandidate(candidate).catch(()=>{});else if(call.in.length<128)call.in.push(candidate);}
 }
 ch.on("broadcast",{event:"call"},({payload})=>{serial=serial.then(()=>receive(payload)).catch(()=>{if(c)reset("Error de conexión de llamada.",true);});});
 ch.subscribe(s=>{if(disposed)return;ready=s==="SUBSCRIBED";if(!ready&&c)reset("Canal de llamada interrumpido.");else set(channelStatus(s));ui();});
 const dispose=()=>{if(disposed)return;reset("Llamada cerrada",true);disposed=true;observer.disconnect();window.removeEventListener("pagehide",dispose);void db.removeChannel(ch);};
 const observer=new MutationObserver(()=>{if(!host.isConnected||!valid())dispose();});observer.observe(document.body,{childList:true,subtree:true});window.addEventListener("pagehide",dispose,{once:true});ui();
}
window.mountGysteCalls=mountGysteCalls;
