// =====================================================================
// GYSTE — service worker (v2.5, Misión 1 de ChatGPT, 2026-12-09).
//
// Sustituye al sw.js de la rama chatgpt/gyste-cumulative-preview-
// 20261209 (c2bbcdf). CONSERVA intactos: la navegación offline
// (network-first, sin caché de datos privados), install/activate y la
// lectura del dispositivo activo (gyste-push-device-v2).
//
// NOVEDADES:
// 1. CONFIRMACIÓN DE RECEPCIÓN (receipts). Al mostrar un aviso, el SW
//    confirma al servidor que el push LLEGÓ ("received"); al tocarlo,
//    confirma que el usuario lo ABRIÓ ("opened"). La autorización es
//    el token de alcance limitado que viajó en el propio payload
//    (payload.receiptTokens, uno por estado, HMAC con caducidad de
//    24 h generado por la función push v2.5) MÁS, si el dispositivo
//    registró su clave al suscribirse, la FIRMA ECDSA del dispositivo
//    sobre (notificación, estado, instante): prueba de posesión
//    (ERROR 003) — la clave privada es NO extraíble, la generó la app
//    con WebCrypto y vive en esta misma base de datos (almacén
//    "keys"); se firma al ENVIAR, no al encolar. El SW NO guarda
//    ningún JWT, contraseña ni credencial de sesión.
//    La cola es PERSISTENTE (IndexedDB propia,
//    gyste-push-receipts-v1) y deduplicada por (noticeId, estado).
//    Disparadores de vaciado (ERROR 005, los tres combinados):
//    intento inmediato acotado y protegido por el evento push/clic; sync si lo
//    ofrece; mensaje GYSTE_FLUSH_RECEIPTS de la app (la app lo manda
//    al arrancar, al volver a primer plano y al volver la conexión —
//    evento online de la ventana); y cualquier push o clic
//    posterior, que también intenta vaciar. Casos:
//      · Navegador cerrado: la cola persiste y se vacía en la
//        siguiente oportunidad real (sin prometer plazos).
//      · Cambio de cuenta: las confirmaciones llevan su propio vale
//        y firma, NO la sesión; pueden enviarse aunque la sesión
//        actual sea de otra cuenta (no revelan datos de la cuenta ni
//        usan su JWT) y van etiquetadas con el uid original en la
//        propia entrada; el servidor deduce el destinatario de la
//        notificación, nunca de la etiqueta.
//      · Vale caducado en cola: al intentarlo, el servidor responde
//        4xx y la entrada pasa al almacén "dead" como NO CONFIRMABLE
//        (registro local, máx. 50): no se reintenta en bucle.
//    Un fallo de red o un 5xx conserva la entrada en la cola.
// 2. DESTINOS POR TABLA BLANCA (ERROR 007). Antes TODOS los clics
//    iban al apartado general de avisos. Ahora el destino se resuelve
//    con resolveDestination() SOLO desde el tipo y los
//    identificadores validados del payload: llamada → esa invitación;
//    mensaje → esa conversación; resto → avisos. NUNCA se acepta una
//    URL libre del payload (si un payload trajera url/path, se
//    ignora). Y el destino concreto solo se abre si la cuenta activa
//    del dispositivo sigue siendo la destinataria del aviso; si la
//    cuenta cambió, se va a avisos.
// 3. LLAMADAS CON GYSTE CERRADO. Un push de tipo "call" con metadatos
//    válidos se muestra como llamada entrante (persistente, con
//    botones Aceptar/Rechazar) SOLO si la invitación no ha caducado
//    al llegar (expiresAt absoluto fijado por quien llama, ERROR
//    003); si ya caducó, se muestra "Llamada perdida", sin botones.
//    Al tocarla se abre la app con la intención de llamada (o se
//    envía por postMessage si ya hay una ventana): la app vuelve a
//    validar expiresAt antes de conectar; una invitación caducada
//    NUNCA conecta. Rechazar desde el aviso no envía ninguna señal
//    por sí mismo: abre la app con la intención de rechazo y es la
//    app quien la envía por el tema de pareja autorizado.
// =====================================================================

// Gyste: network-first navigation, no cached accounts, messages, posts or API responses.
const OFFLINE_HTML='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0a1929"><title>Gyste · Sin conexión</title><style>body{background:#091827;color:#f3f6f9;font:17px system-ui,sans-serif;margin:0;padding:32px}main{max-width:420px;margin:10vh auto}a{display:inline-block;padding:14px 22px;border-radius:12px;background:#36c7b2;color:#091827;font-weight:700;text-decoration:none}p{line-height:1.6}</style><main><h1>Gyste</h1><h2>No hay conexión disponible</h2><p>Comprueba tu conexión a Internet y vuelve a intentarlo. Tus publicaciones y mensajes privados no se muestran sin conexión.</p><a href="/">Volver a Gyste</a></main></html>';
self.addEventListener("install",event=>{event.waitUntil(self.skipWaiting());});
self.addEventListener("activate",event=>{event.waitUntil(self.clients.claim());});
self.addEventListener("fetch",event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=="GET"||request.mode!=="navigate"||url.origin!==self.location.origin||!["/","/index.html"].includes(url.pathname)||url.search)return;
 event.respondWith(fetch(request).catch(()=>new Response(OFFLINE_HTML,{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}})));
});
const PUSH_FUNCTION_URL="https://fmmsfyenevlordrupzdw.supabase.co/functions/v1/gyste-push-v2";
const RECEIPT_DB="gyste-push-receipts-v1";
const GYSTE_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// --- Cola persistente de confirmaciones (IndexedDB propia del SW).
// Base de datos SEPARADA de gyste-push-device-v2 a propósito: la app
// abre aquella con versión 1 y subir su versión desde aquí la
// rompería. Clave de cada entrada: noticeId + ":" + estado (así,
// confirmar dos veces lo mismo es UNA sola entrada: sin duplicados).
function receiptDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open(RECEIPT_DB,1);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains("pending"))d.createObjectStore("pending",{keyPath:"key"});if(!d.objectStoreNames.contains("keys"))d.createObjectStore("keys");if(!d.objectStoreNames.contains("dead"))d.createObjectStore("dead",{keyPath:"key"});};r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);});}
function receiptTx(db,mode,run,storeName){return new Promise((resolve,reject)=>{const t=db.transaction(storeName||"pending",mode);run(t.objectStore(storeName||"pending"));t.oncomplete=()=>resolve(true);t.onerror=t.onabort=()=>reject(t.error||new Error("receipt-db"));});}
async function enqueueReceipt(entry){
 try{
  const db=await receiptDb();
  // uid: la cuenta a la que iba dirigido el aviso cuando se encoló.
  // Las confirmaciones llevan su propio vale (+ firma del
  // dispositivo), NO la sesión: pueden enviarse aunque la sesión
  // actual sea de otra cuenta, porque no revelan datos de la cuenta
  // ni usan su JWT (ERROR 005). El uid queda como etiqueta de origen
  // en la propia entrada; el servidor deduce el destinatario de la
  // notificación, nunca de esta etiqueta.
  await receiptTx(db,"readwrite",store=>store.put({key:entry.noticeId+":"+entry.state,noticeId:entry.noticeId,deviceId:entry.deviceId,token:entry.token,state:entry.state,uid:entry.uid||null,queuedAt:Date.now()}));
  db.close();
 }catch{}
 // Sin Sync, un worker sin pestañas puede finalizar cuando termine
 // waitUntil. Incluye el intento de entrega de este recibo en ese plazo.
 await Promise.all([
  flushReceipts(entry.noticeId+":"+entry.state),
  (async()=>{try{await self.registration.sync?.register("gyste-receipts");}catch{}})()
 ]);
}
// --- Prueba de posesión (ERROR 003): la clave privada del
// dispositivo (ECDSA P-256, NO extraíble) la genera la app al
// suscribirse y vive en el almacén "keys" de ESTA misma base de
// datos; el SW la usa para firmar cada confirmación al enviarla
// (nunca al encolarla: la firma lleva el instante del envío). Sin
// clave (o sin WebCrypto), la confirmación va solo con el vale y el
// servidor decide según tenga o no la pública registrada.
function b64urlFromBytes(bytes){let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
async function loadDevicePrivateKey(){
 try{
  const db=await receiptDb();
  const rec=await new Promise(resolve=>{const t=db.transaction("keys","readonly");const q=t.objectStore("keys").get("devicekey");q.onsuccess=()=>resolve(q.result||null);q.onerror=()=>resolve(null);});
  db.close();
  return rec?.privateKey||null;
 }catch{return null;}
}
async function signReceipt(privateKey,noticeId,state,tsMs){
 const message=new TextEncoder().encode("gyste-device-v1\n"+noticeId+"\n"+state+"\n"+tsMs);
 const sig=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},privateKey,message);
 return b64urlFromBytes(new Uint8Array(sig));
}
// Rechazo permanente: la entrada sale de la cola y queda anotada en
// "dead" como NO CONFIRMABLE (vale caducado/inválido, par no
// entregado, suscripción dada de baja, firma rechazada): no se
// reintenta en bucle (ERROR 005). Se conservan como mucho las 50
// anotaciones más recientes, solo como registro local.
async function moveToDead(entry,reason){
 try{
  const db=await receiptDb();
  const at=Date.now();
  const deadKey=String(at).padStart(13,"0")+":"+entry.key;
  await receiptTx(db,"readwrite",store=>store.put({key:deadKey,noticeId:entry.noticeId,state:entry.state,reason,at}),"dead");
  const keys=await new Promise(resolve=>{const t=db.transaction("dead","readonly");const q=t.objectStore("dead").getAllKeys();q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>resolve([]);});
  if(keys.length>50){
   const excess=keys.slice(0,keys.length-50);
   await receiptTx(db,"readwrite",store=>{for(const k of excess)store.delete(k);},"dead");
  }
  db.close();
 }catch{}
}
let receiptFlush=null;
const RECEIPT_FLUSH_MS=3000;
const RECEIPT_FETCH_MS=2000;
function flushReceipts(preferredKey){
 if(receiptFlush){
  if(!preferredKey)return receiptFlush;
  // Un vaciado en curso pudo leer la cola antes de insertar este recibo.
  return receiptFlush.then(()=>flushReceipts(preferredKey));
 }
 receiptFlush=(async()=>{
  try{
   const deadline=Date.now()+RECEIPT_FLUSH_MS;
   const db=await receiptDb();
   const entries=await new Promise((resolve,reject)=>{const t=db.transaction("pending","readonly");const q=t.objectStore("pending").getAll();q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>reject(q.error);});
   db.close();
   // Primero el aviso actual; no queda detrás de entregas antiguas sin conexión.
   const preferred=preferredKey?entries.findIndex(e=>e.key===preferredKey):-1;
   if(preferred>0)entries.unshift(...entries.splice(preferred,1));
   if(preferredKey&&preferred<0)return;
   const privateKey=entries.length?await loadDevicePrivateKey():null;
   for(const e of entries){
    if(Date.now()>=deadline)break;
    let status=0;
    const body={action:"receipt",noticeId:e.noticeId,deviceId:e.deviceId,receiptToken:e.token,receiptKind:e.state};
    if(privateKey){
     // Firma de posesión FRESCA, del instante del envío.
     try{const ts=Date.now();body.deviceTs=ts;body.deviceSig=await signReceipt(privateKey,e.noticeId,e.state,ts);}catch{}
    }
    const remaining=deadline-Date.now();
    if(remaining<=0)break;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),Math.min(RECEIPT_FETCH_MS,remaining));
    try{
     const res=await fetch(PUSH_FUNCTION_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:controller.signal});
     status=res.status;
    }catch{status=0;}finally{clearTimeout(timer);}
    // 200: registrada (o duplicado inocuo) → sale de la cola.
    // 4xx (salvo 429): rechazo permanente → sale de la cola y queda
    // anotada como no confirmable (sin reintentos en bucle).
    // 0/429/5xx: se queda en la cola para la siguiente oportunidad.
    if(status===200){
     try{const db2=await receiptDb();await receiptTx(db2,"readwrite",store=>store.delete(e.key));db2.close();}catch{}
    }else if(status>=400&&status<500&&status!==429){
     try{const db2=await receiptDb();await receiptTx(db2,"readwrite",store=>store.delete(e.key));db2.close();}catch{}
     await moveToDead(e,"http_"+status);
    }
   }
  }catch{}
 })().finally(()=>{receiptFlush=null;});
 return receiptFlush;
}
self.addEventListener("sync",event=>{if(event.tag==="gyste-receipts")event.waitUntil(flushReceipts());});
self.addEventListener("message",event=>{if(event.data?.type==="GYSTE_FLUSH_RECEIPTS")event.waitUntil(flushReceipts());});
// --- Tabla blanca de destinos internos (ERROR 007). Devuelve un
// destino INTERNO construido solo con identificadores validados del
// payload. Cualquier campo de URL del payload (url, path, link…) se
// IGNORA: el destino nunca viene de fuera de esta tabla.
const GYSTE_NOTICE_ICON="/gyste-icon-192.png";
function resolveDestination(p){
 if(p&&p.kind==="call"&&p.call&&GYSTE_UUID.test(p.call.callId||"")&&GYSTE_UUID.test(p.call.from||"")&&typeof p.call.video==="boolean"&&Number.isFinite(p.call.expiresAt)){
  return {type:"call",callId:p.call.callId,from:p.call.from,video:p.call.video,expiresAt:p.call.expiresAt,noticeId:typeof p.noticeId==="string"?p.noticeId:""};
 }
 if(p&&p.kind==="message"&&GYSTE_UUID.test(p.from||"")){
  return {type:"chat",from:p.from};
 }
 // r180: el resto de avisos lleva su identificador (validado) para que la app abra
 // directamente la publicación o el perfil. La app lo comprueba con la base de datos.
 return {type:"notices",noticeId:typeof p?.noticeId==="string"&&GYSTE_UUID.test(p.noticeId)?p.noticeId:""};
}
const PUSH_DB="gyste-push-device-v2";
function readPushDevice(){return new Promise(resolve=>{const r=indexedDB.open(PUSH_DB,1);r.onupgradeneeded=()=>r.result.createObjectStore("settings");r.onerror=()=>resolve(null);r.onsuccess=()=>{const d=r.result;const t=d.transaction("settings","readonly");const q=t.objectStore("settings").get("active");q.onsuccess=()=>{d.close();resolve(q.result||null);};q.onerror=()=>{d.close();resolve(null);};};});}
// The worker can start with no open tab and its own empty clock cache.
const CALL_CLOCK_TIMEOUT_MS=1200,CALL_CLOCK_FRESH_MS=5*60e3,CALL_CLOCK_RETRY_MS=30e3;
let callClockSample=null,callClockRetryAt=0,callClockPending=null;
const callClockMono=()=>performance.now();
function callClockNow(){
 const now=callClockMono();
 return callClockSample&&now-callClockSample.checkedAt<CALL_CLOCK_FRESH_MS
  ?callClockSample.serverAt+now-callClockSample.checkedAt:Date.now();
}
async function syncCallClock(){
 const start=callClockMono();
 if(callClockSample&&start-callClockSample.checkedAt<CALL_CLOCK_FRESH_MS)return;
 if(callClockPending)return callClockPending;
 if(start<callClockRetryAt)return;
 callClockRetryAt=start+CALL_CLOCK_RETRY_MS;
 callClockPending=(async()=>{
  const controller=new AbortController();
  const limit=setTimeout(()=>controller.abort(),CALL_CLOCK_TIMEOUT_MS);
  try{
   const response=await fetch(new URL("/version.json",self.location.origin),{
    method:"HEAD",cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal
   });
   const checkedAt=callClockMono(),server=Date.parse(response.headers.get("Date")||"");
   if(response.ok&&Number.isFinite(server)&&checkedAt-start<=CALL_CLOCK_TIMEOUT_MS){
    callClockSample={checkedAt,serverAt:server+(checkedAt-start)/2+500};
   }
  }catch{}finally{clearTimeout(limit);}
 })();
 try{await callClockPending;}finally{callClockPending=null;}
}
const sameCallDevice=(a,b)=>!!a&&!!b&&a.uid===b.uid&&a.deviceId===b.deviceId;
self.addEventListener("push",event=>{event.waitUntil((async()=>{
 let p={};try{p=event.data?.json()||{};}catch{}
 const active=await readPushDevice();
 if(!active||active.uid!==p.uid||active.deviceId!==p.deviceId)return;
 const detailed=active.preview===true;
 const dest=resolveDestination(p);
 // El aviso solo invalida la vista. No reenviar texto, identificadores ni credenciales.
 if(dest.type==="chat"){
  try{
   const windows=await self.clients.matchAll({type:"window"});
   for(const client of windows)if(client.visibilityState==="visible")client.postMessage({type:"GYSTE_CHAT_DIRTY"});
  }catch{/* La consulta periódica sigue disponible. */}
 }
 const tokens=(p.receiptTokens&&typeof p.receiptTokens==="object")?p.receiptTokens:null;
 const data={uid:p.uid,deviceId:p.deviceId,noticeId:typeof p.noticeId==="string"?p.noticeId:"",dest,openedToken:tokens&&typeof tokens.opened==="string"?tokens.opened:""};
 if(dest.type==="call"){
  await syncCallClock();
  if(!sameCallDevice(active,await readPushDevice()))return;
  if(callClockNow()>=dest.expiresAt){
   // La invitación ya caducó cuando el push llega: llamada perdida,
   // sin botones y sin hacerla sonar como llamada viva (ERROR 003).
   await self.registration.showNotification("Llamada perdida",{body:"La llamada entrante ya terminó.",tag:"gyste-call-"+dest.callId,icon:GYSTE_NOTICE_ICON,data});
  }else{
   const title=detailed&&typeof p.title==="string"?p.title.slice(0,160):"Llamada entrante";
   await self.registration.showNotification(title,{body:dest.video?"Videollamada entrante":"Llamada de voz entrante",tag:"gyste-call-"+dest.callId,requireInteraction:true,silent:false,icon:GYSTE_NOTICE_ICON,vibrate:[600,250,600,250,600,250,600],actions:[{action:"accept",title:"Aceptar"},{action:"reject",title:"Rechazar"}],data});
  }
 }else{
  const title=detailed&&typeof p.title==="string"?p.title.slice(0,160):"GYSTE";
  const body=p.kind==="test"?"Notificaciones activadas. Este es tu aviso de prueba.":detailed&&typeof p.body==="string"?p.body.slice(0,240):"Tienes actividad nueva. Abre GYSTE para consultarla.";
  // r178: logo de GYSTE, vibración y aviso emergente en cada mensaje nuevo (como las apps de mensajería).
  // Los mensajes de la misma persona se agrupan en una notificación que vuelve a avisar (renotify).
  const tag=dest.type==="chat"?"gyste-chat-"+dest.from:"gyste-"+(typeof p.noticeId==="string"?p.noticeId:"test");
  await self.registration.showNotification(title,{body,tag,renotify:dest.type==="chat",silent:false,icon:GYSTE_NOTICE_ICON,vibrate:[300,150,300],timestamp:Date.now(),data});
 }
 // El push LLEGÓ y se mostró: confirmación "received" (encolada y
 // persistente; sin conexión se enviará al volver). Lleva la
 // etiqueta uid del destinatario al que iba el aviso (ERROR 005).
 if(tokens&&typeof tokens.received==="string"&&data.noticeId){
  await enqueueReceipt({noticeId:data.noticeId,deviceId:p.deviceId,token:tokens.received,state:"received",uid:p.uid});
 }
})());});
self.addEventListener("notificationclick",event=>{
 const data=event.notification.data||{};
 event.notification.close();
 event.waitUntil((async()=>{
  const active=await readPushDevice();
  const sameDevice=!!active&&active.uid===data.uid&&active.deviceId===data.deviceId;
  // "opened": el usuario tocó el aviso (en una llamada, también al
  // pulsar Aceptar/Rechazar: interactuó con la invitación). La
  // confirmación se encola AUNQUE la sesión actual sea de otra
  // cuenta: el vale y la firma del dispositivo autorizan la
  // confirmación por sí mismos, sin usar la sesión de nadie, y el
  // servidor deduce el destinatario de la notificación (ERROR 005).
  // El DESTINO que se abre sí necesita la misma cuenta y dispositivo
  // (ERROR 007, justo debajo). El acuse pertenece al dispositivo
  // que recibió el aviso, aunque otro dispositivo figure como activo.
  const receiptDeviceId=data.deviceId||(active&&active.uid===data.uid?active.deviceId:null);
  const openedReceipt=data.noticeId&&data.openedToken&&receiptDeviceId
   ?enqueueReceipt({noticeId:data.noticeId,deviceId:receiptDeviceId,token:data.openedToken,state:"opened",uid:data.uid||null})
   :Promise.resolve();
  // El clic de aceptar/rechazar no puede esperar al acuse de recibo:
  // una red lenta no debe dejar caducar la llamada antes de abrirla.
  try{
   let dest=sameDevice?data.dest:null,targetDevice=sameDevice?active:null;
   if(dest?.type==="call"){
    await syncCallClock();
    if(!sameCallDevice(active,await readPushDevice())){dest=null;targetDevice=null;}
   }
   const live=dest?.type!=="call"||(Number.isFinite(dest.expiresAt)&&dest.expiresAt>callClockNow());
   await openPushDestination(dest&&live?dest:{type:"notices"},event.action||"",targetDevice);
  }finally{
   await openedReceipt;
  }
 })());
});
async function deliverPushToWindow(client,message){
  if(!client)return false;
  try{
   const focused=await client.focus();
   (focused||client).postMessage(message);
   return true;
  }catch{
   // La pestaña pudo cerrarse o navegar después de matchAll().
   return false;
  }
}
async function deliverWarmCallToWindow(client,intent){
 if(!client)return {state:"unready",sent:false};
 try{
  const focused=await client.focus();
  return await new Promise(resolve=>{
   let channel,timer,sent=false,done=false;
   const finish=state=>{
    if(done)return;
    done=true;clearTimeout(timer);channel?.port1.close();
    if(!sent)channel?.port2.close();
    resolve({state,sent});
   };
   try{
    channel=new MessageChannel();
    const ackMs=650;
    timer=setTimeout(()=>finish("unready"),ackMs);
    channel.port1.onmessage=e=>finish(e.data?.state==="opened"?"opened":e.data?.state==="foreign"?"foreign":"unready");
    // A suspended tab must not perform an automatic action after fallback.
    (focused||client).postMessage({type:"GYSTE_CALL_INTENT_V2",call:{...intent,dispatchDeadlineAt:Date.now()+ackMs}},[channel.port2]);
    sent=true;
   }catch{finish("unready");}
  });
 }catch{return {state:"unready",sent:false};}
}
async function openPushDestination(dest,action,device){
  let windows=[];
  try{windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});}catch{}
  const existing=windows.find(c=>{try{const u=new URL(c.url);return u.origin===self.location.origin&&["/","/index.html"].includes(u.pathname);}catch{return false;}});
  if(dest.type==="call"){
   const intent={callId:dest.callId,from:dest.from,recipientId:device?.uid,video:dest.video,expiresAt:dest.expiresAt,noticeId:dest.noticeId,accept:action==="accept",reject:action==="reject"};
   const delivery=await deliverWarmCallToWindow(existing,intent);
   if(delivery.state==="opened")return;
   const active=await readPushDevice();
   if(delivery.state==="foreign"||intent.expiresAt<=callClockNow()||!active||active.uid!==device?.uid||active.deviceId!==device?.deviceId){
    return self.clients.openWindow(new URL("/?avisos=1",self.location.origin).href);
   }
   const url=new URL("/",self.location.origin);
   url.searchParams.set("llamada",intent.callId);
   url.searchParams.set("de",intent.from);
   url.searchParams.set("video",intent.video?"1":"0");
   url.searchParams.set("expira",String(intent.expiresAt));
   if(intent.noticeId)url.searchParams.set("aviso",intent.noticeId);
   // If a tab may have acted but did not answer, the second window
   // shows the invitation without replaying an automatic action.
   if(!delivery.sent&&intent.accept)url.searchParams.set("aceptar","1");
   if(!delivery.sent&&intent.reject)url.searchParams.set("rechazar","1");
   return self.clients.openWindow(url.href);
  }
  if(dest.type==="chat"){
   if(await deliverPushToWindow(existing,{type:"GYSTE_OPEN_CHAT",from:dest.from}))return;
   const url=new URL("/",self.location.origin);
   url.searchParams.set("chat",dest.from);
   return self.clients.openWindow(url.href);
  }
  const noticeId=typeof dest.noticeId==="string"&&GYSTE_UUID.test(dest.noticeId)?dest.noticeId:"";
  if(await deliverPushToWindow(existing,{type:"GYSTE_OPEN_NOTICES",noticeId}))return;
  const url=new URL("/",self.location.origin);
  if(noticeId)url.searchParams.set("abrir",noticeId);else url.searchParams.set("avisos","1");
  return self.clients.openWindow(url.href);
}
