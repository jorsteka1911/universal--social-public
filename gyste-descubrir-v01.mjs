// GYSTE · Descubrir (r155): cuadrícula de notas a dos columnas y vista vertical inmersiva.
// Solo construye la interfaz con textContent; los datos y las tarjetas completas los da index.html.
const el=(d,tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
export function noteTitle(text,max=70){
 const line=String(text||"").replace(/\s+/g," ").trim();
 if(!line)return "";
 return line.length>max?line.slice(0,max-1).trimEnd()+"…":line;
}
// Altura aproximada para repartir las notas entre las dos columnas (la más corta recibe la siguiente).
export function noteWeight(item){return item.kind==="short"||item.isVideo?1.78:item.cover?1.25:0.9;}
export function splitColumns(items){
 const cols=[[],[]],h=[0,0];
 for(const it of items){const i=h[0]<=h[1]?0:1;cols[i].push(it);h[i]+=noteWeight(it)+0.35;}
 return cols;
}
function tile(d,item,{saver,onOpen,onShort}){
 const b=el(d,"button","gyste-note");b.type="button";
 const media=el(d,"span","gyste-note-media");
 if(item.kind==="short"){
  b.classList.add("gyste-note-short");b.dataset.shortId=item.short.id;
  b.setAttribute("aria-label","Ver vídeo corto de GYSTE: "+item.short.title);
  if(!saver){const img=el(d,"img");img.src=item.short.poster;img.alt="";img.loading="lazy";img.decoding="async";img.onerror=()=>img.remove();media.append(img);}
  media.append(el(d,"span","gyste-note-play","▶"),el(d,"span","gyste-note-badge","GYSTE"));
  b.append(media,el(d,"span","gyste-note-title",item.short.title),el(d,"span","gyste-note-meta",item.short.topic));
  b.onclick=()=>onShort?.(item.short.id);
  return b;
 }
 b.dataset.noteIndex=String(item.index);b.dataset.postId=item.id;
 const label=(item.isVideo?"Ver vídeo":"Ver publicación")+(item.author?" de "+item.author:"")+(item.title?": "+item.title:"");
 b.setAttribute("aria-label",label);
 if(item.isVideo)b.classList.add("is-video");
 if(item.cover&&!saver){
  if(item.isVideo){const v=el(d,"video");v.muted=true;v.playsInline=true;v.setAttribute("playsinline","");v.preload="metadata";v.src=item.cover+"#t=0.5";v.setAttribute("aria-hidden","true");v.tabIndex=-1;media.append(v);}
  else{const img=el(d,"img");img.src=item.cover;img.alt="";img.loading="lazy";img.decoding="async";img.onerror=()=>img.remove();media.append(img);}
 }else media.append(el(d,"span","gyste-note-placeholder",item.isVideo?"🎬 Vídeo":item.cover?"📷 Foto":"✎"));
 if(item.isVideo)media.append(el(d,"span","gyste-note-play","▶"));
 if(item.count>1)media.append(el(d,"span","gyste-note-count","1/"+item.count));
 const meta=el(d,"span","gyste-note-meta");
 meta.append(el(d,"span","gyste-note-author",item.author||"Miembro"),el(d,"span","gyste-note-likes","♥ "+(Number(item.likes)||0)));
 b.append(media);if(item.title)b.append(el(d,"span","gyste-note-title",item.title));b.append(meta);
 b.onclick=()=>onOpen?.(item.index,b);
 return b;
}
export function mountDiscoverGrid(host,{items=[],saver=false,onOpen,onShort,layout="cols"}={}){
 if(!host?.isConnected)return null;
 const d=host.ownerDocument,grid=el(d,"div","gyste-notes");grid.setAttribute("aria-label","Descubrir: publicaciones con foto o vídeo");
 // r212 · Cuadrícula: tres columnas de cuadrados iguales, en orden, como un mosaico.
 if(layout==="grid"){grid.classList.add("gyste-notes-grid");grid.append(...items.map(it=>tile(d,it,{saver,onOpen,onShort})));host.replaceChildren(grid);return grid;}
 const cols=splitColumns(items).map(list=>{const c=el(d,"div","gyste-notes-col");for(const it of list)c.append(tile(d,it,{saver,onOpen,onShort}));return c;});
 grid.append(...cols);host.replaceChildren(grid);return grid;
}
// Vista vertical: una publicación a pantalla completa; deslizar o flechas para pasar.
export function createImmersive(host,{count,render,onClose=()=>{}}){
 const d=host.ownerDocument;let index=0,box=null,touch=null,returnFocus=null,scrollY=0;
 function show(i){
  if(!box)return;index=Math.max(0,Math.min(count()-1,i));
  const stage=box.querySelector(".gyste-immersive-stage");
  stage.querySelectorAll("video").forEach(v=>{try{v.pause();}catch{}});
  render(index,stage);
  box.querySelector(".gyste-immersive-pos").textContent=(index+1)+" de "+count();
  box.querySelector("[data-immersive-prev]").disabled=index===0;
  box.querySelector("[data-immersive-next]").disabled=index>=count()-1;
  stage.scrollTop=0;
 }
 function close(){
  if(!box)return;const b=box;box=null;
  b.querySelectorAll("video").forEach(v=>{try{v.pause();}catch{}});
  b.remove();d.documentElement.classList.remove("gyste-immersive-open");
  window.scrollTo({top:scrollY,left:0,behavior:"instant"});
  try{returnFocus?.focus({preventScroll:true});}catch{}
  onClose();
 }
 function open(i,trigger){
  returnFocus=trigger||d.activeElement;scrollY=window.scrollY;
  if(!box){
   box=el(d,"div","gyste-immersive");box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");box.setAttribute("aria-label","Descubrir en pantalla completa");
   const top=el(d,"div","gyste-immersive-top");
   const back=el(d,"button","gyste-immersive-close","✕ Cerrar");back.type="button";back.setAttribute("aria-label","Cerrar y volver a Descubrir");back.onclick=close;
   top.append(back,el(d,"span","gyste-immersive-pos"));
   const stage=el(d,"div","gyste-immersive-stage");
   const nav=el(d,"div","gyste-immersive-nav");
   const prev=el(d,"button","secondary","↑ Anterior"),next=el(d,"button","primary","Siguiente ↓");prev.type=next.type="button";
   prev.dataset.immersivePrev="";next.dataset.immersiveNext="";prev.onclick=()=>show(index-1);next.onclick=()=>show(index+1);nav.append(prev,next);
   box.append(top,stage,nav);
   box.addEventListener("keydown",e=>{
    if(e.target.closest?.("input,textarea,select,[contenteditable]"))return;
    if(e.key==="Escape"){e.preventDefault();close();}
    else if(e.key==="ArrowDown"||e.key==="PageDown"){e.preventDefault();show(index+1);}
    else if(e.key==="ArrowUp"||e.key==="PageUp"){e.preventDefault();show(index-1);}
   });
   stage.addEventListener("touchstart",e=>{touch=e.target.closest?.("input,textarea,.media-gallery,form,[id^='comments-']")?null:{y:e.touches[0]?.clientY,x:e.touches[0]?.clientX,top:stage.scrollTop};},{passive:true});
   stage.addEventListener("touchend",e=>{const t=touch;touch=null;if(!t)return;const y=e.changedTouches[0]?.clientY,x=e.changedTouches[0]?.clientX;if(y==null||Math.abs(y-t.y)<80||Math.abs(x-t.x)>Math.abs(y-t.y))return;
    const atEnd=stage.scrollTop+stage.clientHeight>=stage.scrollHeight-4,atTop=stage.scrollTop<=0;
    if(y<t.y&&atEnd)show(index+1);else if(y>t.y&&atTop&&t.top<=0)show(index-1);},{passive:true});
   host.append(box);d.documentElement.classList.add("gyste-immersive-open");
  }
  show(i);box.querySelector(".gyste-immersive-close").focus({preventScroll:true});
 }
 return {open,close,show:i=>show(i),isOpen:()=>!!box,index:()=>index};
}
