// GYSTE r250 · Reels a pantalla completa: se pasa de uno a otro deslizando el dedo hacia arriba o hacia abajo.
// Solo usa los vídeos que la vista de Reels ya ha leído; no guarda nada ni crea permisos nuevos.
// Para ahorrar datos, solo tienen vídeo cargado el Reel que se ve y (sin ahorro de datos) los metadatos del siguiente.
export const STYLE=`.gyste-pasar{position:fixed;inset:0;z-index:9000;background:#000;color:#fff}
.gyste-pasar-lista{height:100%;overflow-y:scroll;scroll-snap-type:y mandatory;overscroll-behavior:contain;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.gyste-pasar-lista::-webkit-scrollbar{display:none}
.gyste-pasar-uno{position:relative;height:100%;scroll-snap-align:start;scroll-snap-stop:always;overflow:hidden;background:#000 center/contain no-repeat;display:grid;place-items:center}
.gyste-pasar-uno video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:transparent}
.gyste-pasar button{margin:0;color:#fff}
.gyste-pasar-arriba{position:absolute;top:0;left:0;right:0;z-index:3;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top)) 10px 18px;background:linear-gradient(#000a,transparent);pointer-events:none}
.gyste-pasar-arriba button{pointer-events:auto;min-width:48px;min-height:48px;border-radius:24px;border:0;background:#0008;font-size:17px;padding:0 14px}
.gyste-pasar-arriba button:first-child{margin-right:auto}
.gyste-pasar-lado{position:absolute;right:8px;bottom:calc(96px + env(safe-area-inset-bottom));z-index:2;display:flex;flex-direction:column;gap:10px}
.gyste-pasar-lado button{width:52px;min-height:52px;border-radius:26px;border:0;background:#0008;font-size:23px;line-height:1;padding:6px 0;display:grid;place-items:center}
.gyste-pasar-lado small{font-size:11px;margin-top:3px}
.gyste-pasar-lado button[aria-pressed=true]{background:#e0355c}
.gyste-pasar-pie{position:absolute;left:0;right:0;bottom:0;z-index:1;padding:60px 74px calc(18px + env(safe-area-inset-bottom)) 14px;background:linear-gradient(transparent,#000c);text-shadow:0 1px 3px #000;pointer-events:none}
.gyste-pasar-pie b{display:block;font-size:16px;margin-bottom:4px}
.gyste-pasar-pie p{margin:0;font-size:14px;line-height:1.35;white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;pointer-events:auto}
.gyste-pasar-pie p.todo{display:block;max-height:45vh;overflow:auto}
.gyste-pasar-centro{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:1;min-width:72px;min-height:72px;border-radius:36px;border:0;background:#0009;font-size:26px;padding:0 20px}
.gyste-pasar-centro[hidden]{display:none}
.gyste-pasar-barra{position:absolute;left:0;bottom:0;height:3px;width:0;background:#5de1c3;z-index:3}
.gyste-pasar-fin{text-align:center;padding:24px;display:grid;gap:14px;align-content:center}
.gyste-pasar-fin button{min-height:52px;border-radius:26px;border:0;background:#1d6f66;font-size:16px;padding:0 24px}
.gyste-pasar-pista{position:absolute;left:50%;bottom:24%;transform:translateX(-50%);z-index:4;background:#000b;border-radius:22px;padding:11px 18px;font-weight:700;pointer-events:none;animation:gyste-pasar-pista 1.1s ease-in-out infinite alternate;white-space:nowrap}
@keyframes gyste-pasar-pista{to{transform:translate(-50%,-16px)}}
@media (prefers-reduced-motion:reduce){.gyste-pasar-pista{animation:none}}`;
export const posterFor=url=>{const m=/^(?:https:\/\/gyste-app\.vercel\.app)?(\/videos-gyste\/[a-z0-9-]{1,60})\.mp4$/.exec(String(url||""));return m?m[1]+".jpg":"";};
export const nearest=(top,height,count)=>Math.max(0,Math.min(count-1,Math.round(top/Math.max(1,height))));
const el=(d,t,c,x)=>{const e=d.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;};
const btn=(d,c,x,label)=>{const b=el(d,"button",c,x);b.type="button";if(label)b.setAttribute("aria-label",label);return b;};
// items: [{key,text,author,url?,poster?}] · getUrl(i): Promise<url> · act: acciones que ya existen en GYSTE.
export function openReels(d,items,{start=0,getUrl=async i=>items[i].url,saver=()=>false,alive=()=>true,liked=()=>false,likes=()=>null,saved=()=>false,onLike,onSave,onShare,onComments,onChange=()=>{},onSeen=()=>{},onClose=()=>{},onMenu,onMore}={}){
 if(!items?.length)return null;
 d.getElementById("gyste-pasar")?.gysteClose?.();
 if(!d.getElementById("gyste-pasar-style")){const s=el(d,"style",null,STYLE);s.id="gyste-pasar-style";d.head.append(s);}
 const w=d.defaultView,back=d.activeElement;let index=-1,sound=true,closed=false,timer=0,watcher=null,serial=0,errorAt=-1,seen=null;
 const root=el(d,"div","gyste-pasar");root.id="gyste-pasar";root.setAttribute("role","dialog");root.setAttribute("aria-modal","true");root.setAttribute("aria-label","Reels a pantalla completa");
 const top=el(d,"div","gyste-pasar-arriba"),mute=btn(d,"","🔊","Quitar el sonido"),x=btn(d,"","✕","Cerrar los Reels");top.append(mute);if(onMenu){const m=btn(d,"","☰","Publicar, mis Reels y más opciones");m.dataset.pasar="menu";m.onclick=()=>{const i=Math.max(0,Math.min(index,slides.length-1));close(false);onMenu(i);};top.append(m);}top.append(x);
 const list=el(d,"div","gyste-pasar-lista");list.tabIndex=0;list.setAttribute("aria-label","Desliza hacia arriba para ver el siguiente Reel");
 const slides=items.map((it,i)=>{
  const s=el(d,"section","gyste-pasar-uno");s.setAttribute("aria-label",`Reel ${i+1} de ${items.length}`);
  const v=el(d,"video");v.playsInline=true;v.setAttribute("playsinline","");v.loop=true;v.preload="none";const portada=it.poster||"";if(portada&&!saver())s.style.backgroundImage=`url("${portada}")`;
  const centro=btn(d,"gyste-pasar-centro","▶","Reproducir");centro.hidden=true;
  const lado=el(d,"div","gyste-pasar-lado"),parts={};
  const add=(k,icon,label,run)=>{if(!run)return;const b=btn(d,"",null,label);b.append(el(d,"span",null,icon));b.dataset.pasar=k;b.onclick=async e=>{e.stopPropagation();if(b.disabled)return;b.disabled=true;try{await run(i,b);}catch{}finally{b.disabled=false;paint(i);}};lado.append(b);parts[k]=b;};
  add("like","❤","Me gusta",onLike);if(parts.like)parts.like.append(el(d,"small"));
  add("comments","💬","Comentarios",onComments&&((n)=>{close(false);return onComments(n);}));
  add("save","🔖","Guardar",onSave);add("share","↗","Compartir",onShare);
  const pie=el(d,"div","gyste-pasar-pie"),p=el(d,"p",null,it.text||"");pie.append(el(d,"b",null,it.author||"GYSTE"),p);p.onclick=e=>{e.stopPropagation();p.classList.toggle("todo");};
  const barra=el(d,"i","gyste-pasar-barra");
  v.ontimeupdate=()=>{if(!(v.duration>0))return;const f=v.currentTime/v.duration;barra.style.width=(f*100)+"%";
   if(seen?.i===i){if(seen.start===0&&f>0)seen.start=w.performance.now();if(seen.last>.8&&f<.2){seen.loops++;seen.comp=1;}seen.last=f;seen.comp=Math.max(seen.comp,f);}};
  v.onplaying=()=>{centro.hidden=true;};
  v.onerror=()=>{if(!v.getAttribute("src")||i!==index)return;errorAt=i;centro.textContent="↻ Reintentar";centro.hidden=false;};
  const toggle=()=>{if(errorAt===i||!v.getAttribute("src")){errorAt=-1;centro.textContent="▶";unload(i);load(i,true);return;}if(v.paused)play(i);else{v.pause();centro.textContent="▶";centro.hidden=false;}};
  centro.onclick=e=>{e.stopPropagation();toggle();};s.onclick=toggle;
  s.append(v,pie,lado,centro,barra);list.append(s);return {s,v,centro,parts};
 });
 const fin=el(d,"section","gyste-pasar-uno gyste-pasar-fin");fin.append(el(d,"strong",null,"Ya los has visto todos 🎉"));
 const again=btn(d,"","↑ Volver al primero");again.onclick=()=>go(0);fin.append(again);
 if(onMore){const m=btn(d,"","Cargar más Reels");m.onclick=()=>{close(false);onMore();};fin.append(m);}
 list.append(fin);root.append(list,top);
 function paint(i){const {parts}=slides[i];if(parts.like){parts.like.setAttribute("aria-pressed",String(!!liked(i)));const n=likes(i);parts.like.querySelector("small").textContent=Number(n)>0?String(n):"";}if(parts.save)parts.save.setAttribute("aria-pressed",String(!!saved(i)));}
 function unload(i){const v=slides[i]?.v;if(v?.getAttribute("src")){v.pause();v.removeAttribute("src");v.load();}}
 async function play(i){const {v,centro}=slides[i];v.muted=!sound;
  try{await v.play();}catch(e){if(closed||i!==index||e?.name==="AbortError")return;
   if(!v.muted){v.muted=true;try{await v.play();sound=false;paintMute();return;}catch{}}
   if(!closed&&i===index&&v.paused){centro.textContent="▶";centro.hidden=false;}}}
 async function load(i,run){const o=slides[i];if(!o)return;const n=serial;
  if(!o.v.getAttribute("src")){let u="";try{u=await getUrl(i);}catch{}
   if(closed||(run&&n!==serial))return;
   if(!u){if(run){errorAt=i;o.centro.textContent="↻ Reintentar";o.centro.hidden=false;}return;}
   if(!run&&Math.abs(i-index)>1)return;
   o.v.preload=run?"auto":"metadata";if(!o.v.getAttribute("src"))o.v.src=u;}
  if(run)await play(i);}
 // r261 · Cuánto se vio el Reel que se deja atrás. Solo cuenta desde que empieza a verse; quien llama decide qué hacer con ello.
 function report(){const q=seen;seen=null;if(q&&q.start>0)try{onSeen(q.i,{ms:w.performance.now()-q.start,comp:q.comp,loops:q.loops});}catch{}}
 function settle(){if(closed)return;const i=nearest(list.scrollTop,list.clientHeight,slides.length+1);if(i===index)return;
  report();if(slides[index])slides[index].v.pause();index=i;serial++;errorAt=-1;seen=slides[i]?{i,start:0,comp:0,loops:0,last:0}:null;
  slides.forEach((o,k)=>{if(Math.abs(k-i)>1||(saver()&&k!==i))unload(k);});
  if(!slides[i])return;pista?.remove();if(i>start)pista=null;
  slides[i].centro.hidden=true;slides[i].centro.textContent="▶";paint(i);onChange(i);
  load(i,true).then(()=>{if(!closed&&index===i&&!saver())load(i+1,false);});}
 function go(i,smooth=true){list.scrollTo({top:i*list.clientHeight,behavior:smooth?"smooth":"instant"});}
 function paintMute(){mute.textContent=sound?"🔊":"🔇 Toca para oír";mute.setAttribute("aria-label",sound?"Quitar el sonido":"Activar el sonido");}
 mute.onclick=()=>{sound=!sound;paintMute();const o=slides[index];if(o){o.v.muted=!sound;if(o.v.paused)play(index);}};
 list.addEventListener("scroll",()=>{w.clearTimeout(timer);timer=w.setTimeout(settle,90);},{passive:true});
 const resize=()=>{if(index>=0)go(index,false);};
 const keys=e=>{const k=e.key;if(k==="Escape"){e.preventDefault();close();}else if(k==="ArrowDown"||k==="PageDown"){e.preventDefault();go(Math.min(slides.length,index+1));}else if(k==="ArrowUp"||k==="PageUp"){e.preventDefault();go(Math.max(0,index-1));}
  else if(k==="Tab"){const f=[...top.querySelectorAll("button"),...(slides[index]?.s||fin).querySelectorAll("button:not([hidden])")];const at=f.indexOf(d.activeElement);e.preventDefault();f[(at+(e.shiftKey?-1:1)+f.length)%f.length]?.focus();}};
 const hide=()=>{if(d.visibilityState==="hidden")slides[index]?.v.pause();else if(slides[index]&&slides[index].centro.hidden)play(index);};
 // Una llamada entrante, cambiar de sección o cerrar sesión cierran el visor.
 const guard=w.setInterval(()=>{if(!alive())close(false);},700);
 function close(user=true){if(closed)return;closed=true;report();w.clearInterval(guard);w.clearTimeout(timer);w.removeEventListener("resize",resize);d.removeEventListener("visibilitychange",hide);
  slides.forEach((o,i)=>unload(i));d.documentElement.style.overflow=prevOverflow;root.remove();try{watcher?.destroy();}catch{}if(user){try{back?.focus?.({preventScroll:true});}catch{}}onClose(Math.min(index,slides.length-1),user);}
 root.gysteClose=()=>close(false);x.onclick=()=>close();root.addEventListener("keydown",keys);
 const prevOverflow=d.documentElement.style.overflow;d.documentElement.style.overflow="hidden";
 let pista=items.length>1?el(d,"div","gyste-pasar-pista","☝ Desliza hacia arriba"):null;
 d.body.append(root);if(pista){root.append(pista);w.setTimeout(()=>pista?.remove(),4500);}
 w.addEventListener("resize",resize);d.addEventListener("visibilitychange",hide);
 // Botón «atrás» del teléfono.
 try{if(typeof w.CloseWatcher==="function"){watcher=new w.CloseWatcher();watcher.onclose=()=>close();}}catch{}
 list.focus({preventScroll:true});go(Math.max(0,Math.min(items.length-1,start)),false);settle();
 return {close:()=>close(false),go,index:()=>index,items:slides.length};
}
