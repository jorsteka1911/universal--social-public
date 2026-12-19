// GYSTE · vídeos cortos propios o con licencia compatible para Inicio.
// Cada pieza lleva su fuente; ninguna se presenta como publicación de un miembro.
// Los vídeos se cargan solo al abrir el visor (ahorro de datos) y empiezan sin sonido.
export const shortTopics=["Calistenia","OVNI y cielo","Espiritualidad","Universo","Talleres"];
export const shorts=Object.freeze([
 {id:"calistenia-sentadilla",bytes:483032,topic:"Calistenia",title:"Sentadilla sin peso, a cámara lenta",src:"/shorts-gyste/calistenia-sentadilla.mp4",poster:"/shorts-gyste/poster-calistenia-sentadilla.webp",
  caption:"Baja despacio con la espalda recta y sube empujando el suelo. Si duele, para.",credit:"Vídeo: Ketut Subiyanto · Pexels (licencia Pexels). Edición y voz: GYSTE."},
 {id:"cielo-registrar",bytes:88814,topic:"OVNI y cielo",title:"¿Viste algo raro en el cielo? 5 pasos",src:"/shorts-gyste/cielo-registrar.mp4",poster:"/shorts-gyste/poster-cielo-registrar.webp",
  caption:"Hora, lugar, duración y un vídeo estable valen más que una opinión. Compara con aviones, satélites y globos antes de concluir.",credit:"Animación original de GYSTE. El punto que cruza no es una grabación real."},
 {id:"respiracion-4-6",bytes:128331,topic:"Espiritualidad",title:"Respira conmigo: 4 y 6",src:"/shorts-gyste/respiracion-4-6.mp4",poster:"/shorts-gyste/poster-respiracion-4-6.webp",
  caption:"Inhala 4 segundos y exhala 6. Dos minutos pueden ayudarte a bajar el ritmo.",credit:"Animación original de GYSTE."},
 {id:"luna-cruza-tierra",bytes:190914,topic:"Universo",title:"La Luna pasa por delante de la Tierra",src:"/shorts-gyste/luna-cruza-tierra.mp4",poster:"/shorts-gyste/poster-luna-cruza-tierra.webp",track:"/shorts-gyste/luna-cruza-tierra.vtt",
  caption:"Fotografías reales de la cámara EPIC del satélite DSCOVR, 16 de julio de 2015.",credit:"Imágenes: NASA/GSFC (SVS 11971). Narración sintética en español: GYSTE."},
 {id:"pintura-paisaje",bytes:47387,topic:"Talleres",title:"Pinta un paisaje en tres capas",src:"/taller-gyste/pintura-paisaje.mp4",poster:"/shorts-gyste/poster-pintura-paisaje.webp",
  caption:"Cielo, montaña y suelo: de lo lejano a lo cercano.",credit:"Demostración ilustrada de GYSTE."},
 {id:"madera-mosaico",bytes:46686,topic:"Talleres",title:"Mosaico de madera paso a paso",src:"/taller-gyste/madera-mosaico.mp4",poster:"/shorts-gyste/poster-madera-mosaico.webp",
  caption:"Ordena las piezas por tono antes de pegar.",credit:"Demostración ilustrada de GYSTE."},
 {id:"cuero-marcapaginas",bytes:48721,topic:"Talleres",title:"Marcapáginas de cuero",src:"/taller-gyste/cuero-marcapaginas.mp4",poster:"/shorts-gyste/poster-cuero-marcapaginas.webp",
  caption:"Marca, corta y redondea las esquinas.",credit:"Demostración ilustrada de GYSTE."},
 {id:"dibujo-taza",bytes:33563,topic:"Talleres",title:"Dibuja una taza con volumen",src:"/taller-gyste/dibujo-taza.mp4",poster:"/shorts-gyste/poster-dibujo-taza.webp",
  caption:"Elipse arriba, sombra a un lado y luz en el borde.",credit:"Demostración ilustrada de GYSTE."},
]);
const el=(d,tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
export function shortSizeLabel(bytes){const kb=Number(bytes)/1024;return !Number.isFinite(kb)||kb<=0?"":kb<1000?Math.max(1,Math.round(kb))+" KB":(kb/1024).toFixed(1).replace(".",",")+" MB";}
function card(d,item,open,cls="gyste-short-card",noPoster=false){
 const b=el(d,"button",cls);b.type="button";b.dataset.shortId=item.id;
 b.setAttribute("aria-label","Ver vídeo corto: "+item.title+" ("+item.topic+")");
 const img=noPoster?null:el(d,"img");if(img){img.src=item.poster;img.alt="";img.loading="lazy";img.decoding="async";img.onerror=()=>img.remove();}
 const play=el(d,"span","gyste-short-play","▶");play.setAttribute("aria-hidden","true");
 const tag=el(d,"span","gyste-short-topic",item.topic);
 const title=el(d,"span","gyste-short-title",item.title);
 const brand=el(d,"span","gyste-short-brand","GYSTE");
 if(noPoster)b.classList.add("gyste-short-noposter");
 b.append(...(img?[img]:[]),brand,play,tag,title);b.onclick=()=>open(item.id);return b;
}
// Visor vertical: un solo <video>, se suelta al cerrar o al salir de Inicio.
export function createShortViewer(d=document,{list=shorts,onClose=()=>{},saver=()=>false}={}){
 let dialog=null,index=0,items=list,returnFocus=null,touchY=null;
 function close(){
  if(!dialog)return;
  const v=dialog.querySelector("video");if(v){v.pause();v.removeAttribute("src");v.load();}
  const dlg=dialog;dialog=null;try{dlg.close();}catch{}dlg.remove();
  d.documentElement.classList.remove("gyste-short-open");
  try{returnFocus?.focus({preventScroll:true});}catch{}onClose();
 }
 function show(i){
  if(!dialog)return;index=(i+items.length)%items.length;const item=items[index];
  const v=dialog.querySelector("video");v.pause();v.querySelectorAll("track").forEach(t=>t.remove());
  const light=!!saver();const load=dialog.querySelector(".gyste-short-load");
  v.preload=light?"none":"metadata";if(light)v.removeAttribute("poster");else v.poster=item.poster;v.src=item.src;
  if(item.track){const t=el(d,"track");t.kind="subtitles";t.srclang="es";t.label="Español";t.src=item.track;t.default=true;v.append(t);}
  dialog.querySelector(".gyste-short-viewer-topic").textContent=item.topic+" · "+(index+1)+" de "+items.length;
  dialog.querySelector(".gyste-short-viewer-title").textContent=item.title;
  dialog.querySelector(".gyste-short-viewer-caption").textContent=item.caption;
  dialog.querySelector(".gyste-short-viewer-credit").textContent=item.credit;
  dialog.dataset.shortId=item.id;
  if(light){load.hidden=false;load.textContent="▶ Ver vídeo"+(item.bytes?" · "+shortSizeLabel(item.bytes):"");return;}
  load.hidden=true;
  v.currentTime=0;const p=v.play();if(p?.catch)p.catch(()=>{});
 }
 function open(id,subset=list,trigger=d.activeElement){
  items=subset.length?subset:list;
  const i=Math.max(0,items.findIndex(x=>x.id===id));
  returnFocus=trigger;
  if(!dialog){
   dialog=el(d,"dialog","gyste-short-viewer");dialog.setAttribute("aria-label","Vídeos cortos de GYSTE");
   const v=el(d,"video");v.playsInline=true;v.setAttribute("playsinline","");v.muted=true;v.loop=true;v.controls=true;v.preload="metadata";
   v.setAttribute("controlslist","nodownload noremoteplayback");v.disablePictureInPicture=true;
   const top=el(d,"div","gyste-short-viewer-top");
   const closeB=el(d,"button","gyste-short-close","✕");closeB.type="button";closeB.setAttribute("aria-label","Cerrar vídeos cortos");closeB.onclick=close;
   const sound=el(d,"button","gyste-short-sound","🔇 Activar sonido");sound.type="button";
   sound.onclick=()=>{v.muted=!v.muted;sound.textContent=v.muted?"🔇 Activar sonido":"🔊 Silenciar";if(!v.muted){const p=v.play();if(p?.catch)p.catch(()=>{});}};
   top.append(sound,closeB);
   const info=el(d,"div","gyste-short-viewer-info");
   info.append(el(d,"small","gyste-short-viewer-topic"),el(d,"strong","gyste-short-viewer-title"),el(d,"p","gyste-short-viewer-caption"),el(d,"small","gyste-short-viewer-credit"));
   const nav=el(d,"div","gyste-short-viewer-nav");
   const prev=el(d,"button","secondary","‹ Anterior"),next=el(d,"button","primary","Siguiente ›");prev.type=next.type="button";
   prev.onclick=()=>show(index-1);next.onclick=()=>show(index+1);nav.append(prev,next);
   const load=el(d,"button","primary gyste-short-load");load.type="button";load.hidden=true;
   load.onclick=()=>{load.hidden=true;const p=v.play();if(p?.catch)p.catch(()=>{load.hidden=false;});};
   v.addEventListener("play",()=>{load.hidden=true;});
   dialog.append(top,v,load,info,nav);
   dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
   dialog.addEventListener("keydown",e=>{if(e.key==="ArrowDown"||e.key==="PageDown"){e.preventDefault();show(index+1);}else if(e.key==="ArrowUp"||e.key==="PageUp"){e.preventDefault();show(index-1);}});
   v.addEventListener("touchstart",e=>{touchY=e.touches[0]?.clientY??null;},{passive:true});
   v.addEventListener("touchend",e=>{const y=e.changedTouches[0]?.clientY;if(touchY!=null&&y!=null&&Math.abs(y-touchY)>70)show(index+(y<touchY?1:-1));touchY=null;},{passive:true});
   d.body.append(dialog);d.documentElement.classList.add("gyste-short-open");
   try{dialog.showModal();}catch{dialog.setAttribute("open","");}
  }
  show(i);dialog.querySelector(".gyste-short-close").focus({preventScroll:true});
 }
 return {open,close,isOpen:()=>!!dialog,current:()=>dialog?items[index]?.id:null};
}
// Carrusel "Reels y vídeos cortos" con filtro por tema.
export function mountShortsRail(host,{goReels=()=>{},viewer=createShortViewer(host.ownerDocument),noPosters=()=>false}={}){
 if(!host?.isConnected)return null;
 const d=host.ownerDocument;
 const section=el(d,"section","panel gyste-shorts");section.setAttribute("aria-label","Reels y vídeos cortos");
 const head=el(d,"div","section-heading");head.append(el(d,"h2",null,"Reels y vídeos cortos"));
 const more=el(d,"button","text-link","Ver Reels");more.type="button";more.onclick=()=>goReels();head.append(more);
 const chips=el(d,"div","gyste-short-chips");chips.setAttribute("role","group");chips.setAttribute("aria-label","Elegir tema");
 const rail=el(d,"div","gyste-short-rail");rail.setAttribute("aria-label","Vídeos cortos de GYSTE");
 const note=el(d,"p","muted gyste-short-note","Contenido de GYSTE con su fuente. Toca para verlo sin sonido; actívalo cuando quieras.");
 let topic="Todos";
 function render(){
  const list=topic==="Todos"?shorts:shorts.filter(s=>s.topic===topic);
  const frag=d.createDocumentFragment();
  const bare=!!noPosters();
  for(const s of list)frag.append(card(d,s,id=>viewer.open(id,list),"gyste-short-card",bare));
  const reels=el(d,"button","gyste-short-card gyste-short-more");reels.type="button";
  reels.append(el(d,"span","gyste-short-play","▶"),el(d,"span","gyste-short-title","Reels de la comunidad"));reels.onclick=()=>goReels();
  frag.append(reels);rail.replaceChildren(frag);rail.scrollLeft=0;
  for(const c of chips.children)c.setAttribute("aria-pressed",String(c.dataset.topic===topic));
 }
 for(const t of ["Todos",...shortTopics]){
  const c=el(d,"button","gyste-short-chip",t);c.type="button";c.dataset.topic=t;
  c.onclick=()=>{topic=t;render();};chips.append(c);
 }
 section.append(head,chips,rail,note);host.replaceChildren(section);render();
 return {viewer,dispose(){viewer.close();host.replaceChildren();}};
}
// Si aún no hay historias de miembros, la fila de historias muestra piezas de GYSTE,
// marcadas como tales, en vez de quedar vacía.
export function fillStoryRail(rail,viewer,{limit=4,noPosters=()=>false}={}){
 if(!rail?.isConnected||rail.querySelector("[data-short-id]"))return 0;
 const d=rail.ownerDocument,picks=["calistenia-sentadilla","respiracion-4-6","cielo-registrar","luna-cruza-tierra"].map(id=>shorts.find(s=>s.id===id)).slice(0,limit);
 for(const s of picks)rail.append(card(d,s,id=>viewer.open(id,picks),"gyste-short-card gyste-short-story",!!noPosters()));
 return picks.length;
}
