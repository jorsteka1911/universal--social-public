// GYSTE · Continuidad de vídeo (r171).
// Al cambiar de pantalla (Mensajes, otra pestaña de Inicio, Reels…) la app vuelve a dibujar la
// pantalla y el <video> anterior desaparece. Este módulo recuerda en qué segundo iba cada vídeo
// y si estaba sonando, y al volver lo deja en ese mismo segundo. Se guarda solo durante la sesión
// del navegador (sessionStorage) y por cuenta; no se envía a ningún servidor.
export const MAX_ENTRIES=50,TTL_MS=30*60*1000,MIN_SEC=1;
export function storeKey(uid){return "gyste-video-pos-v1:"+uid;}
const KEY_OK=k=>typeof k==="string"&&/^(post|reel):[\w-]{1,80}(:\d{1,2})?$/.test(k);
export function cleanStore(raw,now=Date.now()){
 let r=raw;if(typeof r==="string"){try{r=JSON.parse(r);}catch{r=null;}}
 const out={};if(!r||typeof r!=="object"||Array.isArray(r))return out;
 const list=Object.entries(r).filter(([k,v])=>KEY_OK(k)&&v&&typeof v==="object"&&Number.isFinite(v.t)&&v.t>=0&&v.t<86400&&Number.isFinite(v.at)&&now-v.at<TTL_MS&&v.at<=now+60000)
  .sort((a,b)=>b[1].at-a[1].at).slice(0,MAX_ENTRIES);
 for(const [k,v] of list)out[k]={t:Math.round(v.t*10)/10,at:v.at,playing:v.playing===true,muted:v.muted!==false};
 return out;
}
// Clave estable de un vídeo: publicación (+ número de vídeo dentro de ella) o Reel.
export function keyOf(video){
 if(!video)return "";
 const own=video.dataset?.gysteKey;if(own)return KEY_OK(own)?own:"";
 const card=video.closest?.("article.post[data-post-card]");if(!card)return "";
 const id=card.dataset.postSource||card.dataset.postCard,i=[...card.querySelectorAll("video")].indexOf(video);
 const k="post:"+id+":"+Math.max(0,i);return KEY_OK(k)?k:"";
}
// Foto de cómo están ahora los vídeos (solo los que se han empezado a ver y no han terminado).
export function snapshot(root,now=Date.now()){
 const out=[];if(!root?.querySelectorAll)return out;
 for(const v of root.querySelectorAll("video")){
  const key=keyOf(v),t=Number(v.currentTime);
  if(!key||!Number.isFinite(t)||t<MIN_SEC||v.ended)continue;
  out.push({key,t,at:now,playing:!v.paused,muted:!!v.muted});
 }
 return out;
}
export function remember(store,entries,now=Date.now()){
 const s=cleanStore(store,now);
 for(const e of entries||[])if(KEY_OK(e?.key))s[e.key]={t:e.t,at:e.at??now,playing:!!e.playing,muted:e.muted!==false};
 return cleanStore(s,now);
}
// Un vídeo que se vio hasta el final o casi se olvida, para empezar desde el principio la próxima vez.
export function forgetKey(store,key,now=Date.now()){const s=cleanStore(store,now);delete s[key];return s;}
export function recall(store,key,now=Date.now()){return cleanStore(store,now)[key]||null;}
// El último vídeo que estaba sonando (para volver a él al regresar al feed).
export function lastPlaying(store,now=Date.now()){
 const e=Object.entries(cleanStore(store,now)).filter(([,v])=>v.playing).sort((a,b)=>b[1].at-a[1].at)[0];
 return e?{key:e[0],...e[1]}:null;
}
export function fmt(sec){const s=Math.max(0,Math.floor(Number(sec)||0)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=String(s%60).padStart(2,"0");return h?`${h}:${String(m).padStart(2,"0")}:${r}`:`${m}:${r}`;}
