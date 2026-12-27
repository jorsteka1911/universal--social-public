// r224: herramientas de la videollamada (columna derecha): añadir persona, girar cámara,
// filtros y ventana pequeña. Iconos propios. El filtro viaja como un nombre corto por el canal
// de la llamada y lo pinta quien mira: no procesa vídeo, así que no gasta batería ni datos.
export const CALL_LOOKS=Object.freeze({
 normal:["Normal",""],
 luz:["Luz","brightness(1.18) contrast(1.03)"],
 calido:["Cálido","sepia(.28) saturate(1.3) brightness(1.05)"],
 fresco:["Fresco","hue-rotate(12deg) saturate(1.1) brightness(1.06)"],
 vivo:["Vivo","saturate(1.6) contrast(1.08)"],
 suave:["Suave","contrast(.88) brightness(1.1) saturate(.95)"],
 bn:["Blanco y negro","grayscale(1) contrast(1.08)"],
 cine:["Cine","contrast(1.18) saturate(.82) sepia(.12)"],
 amanecer:["Amanecer","brightness(1.09) sepia(.17) saturate(1.18)"],
 mar:["Mar","hue-rotate(8deg) saturate(1.24) contrast(1.07)"],
 rosa:["Rosa","sepia(.14) hue-rotate(320deg) saturate(1.14) brightness(1.07)"],
 vintage:["Vintage","sepia(.48) contrast(.93) saturate(.78)"],
 noche:["Poca luz","brightness(1.30) contrast(.91) saturate(.95)"],
 neon:["Neón","saturate(1.48) hue-rotate(345deg) contrast(1.14)"],
});
export const cleanLook=x=>typeof x==="string"&&Object.hasOwn(CALL_LOOKS,x)?x:"normal";
export function paintLook(el,name){if(el?.style)el.style.filter=CALL_LOOKS[cleanLook(name)][1];}
export const clampMini=(x,y,w,h,vw,vh,m=8)=>({x:Math.max(m,Math.min(x,vw-w-m)),y:Math.max(m,Math.min(y,vh-h-m))});
export function mountCallTools({host,local,add,flip,onLook}){
 let look="normal",drag=null,moved=false;
 const make=(name,label)=>{const b=document.createElement("button");b.type="button";b.className="secondary";b.hidden=true;b.dataset[name]="";b.textContent=label;return b;};
 const bar=document.createElement("div");bar.className="call-tools";
 const magic=make("callLook","Filtros"),mini=make("callMinimize","Hacer pequeña la llamada"),swap=make("callSwapview","Agrandar mi imagen");
 const tray=document.createElement("div");tray.className="call-looks";tray.hidden=true;tray.setAttribute("role","group");tray.setAttribute("aria-label","Filtros de mi imagen");
 for(const [key,[label]] of Object.entries(CALL_LOOKS)){const b=document.createElement("button");b.type="button";b.className="secondary";b.textContent=label;b.dataset.look=key;b.onclick=()=>choose(key);tray.append(b);}
 const paused=document.createElement("p");paused.className="call-paused";paused.hidden=true;paused.setAttribute("role","status");
 magic.setAttribute("aria-expanded","false");
 add.before(bar);bar.append(add,flip,magic,mini);host.append(tray,swap,paused);
 function mark(){paintLook(local,look);for(const b of tray.children)b.setAttribute("aria-pressed",String(b.dataset.look===look));}
 function choose(key){look=cleanLook(key);mark();onLook(look);}
 function openTray(on){tray.hidden=!on;magic.setAttribute("aria-expanded",String(on));}
 function setMini(on){
  if(on){openTray(false);host.dataset.callMini="1";}
  else{delete host.dataset.callMini;host.style.removeProperty("left");host.style.removeProperty("top");}
  mini.textContent=on?"Agrandar la llamada":"Hacer pequeña la llamada";
 }
 function setSwap(on){if(on)host.dataset.callSwap="1";else delete host.dataset.callSwap;swap.textContent=on?"Achicar mi imagen":"Agrandar mi imagen";}
 magic.onclick=()=>openTray(tray.hidden);
 mini.onclick=()=>setMini(true);
 swap.onclick=()=>setSwap(!host.dataset.callSwap);
 // En pequeño: arrastrar mueve la ventana; tocarla la vuelve a agrandar.
 const isMini=()=>host.dataset.callMini==="1";
 host.addEventListener("pointerdown",e=>{moved=false;if(!isMini())return;const r=host.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,w:r.width,h:r.height};});
 host.addEventListener("pointermove",e=>{
  if(!drag||e.pointerId!==drag.id||!isMini())return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!moved&&Math.hypot(dx,dy)<8)return;
  if(!moved){moved=true;try{host.setPointerCapture(e.pointerId);}catch{}}
  const p=clampMini(drag.left+dx,drag.top+dy,drag.w,drag.h,innerWidth,innerHeight);
  host.style.left=p.x+"px";host.style.top=p.y+"px";
 });
 for(const n of ["pointerup","pointercancel"])host.addEventListener(n,()=>{drag=null;});
 host.addEventListener("click",e=>{if(!isMini())return;e.stopPropagation();e.preventDefault();if(moved){moved=false;return;}setMini(false);},true);
 mark();
 return {
  look:()=>look,
  // r226: si la imagen recibida no avanza, se dice (antes solo se veía a la persona congelada).
  notice(text){if(paused.textContent!==text)paused.textContent=text;paused.hidden=!text;},
  sync({live,camera,remoteVisible}){
   magic.hidden=!live||!camera;mini.hidden=!live||!camera;swap.hidden=!live||!camera;
   if(!live||!camera){openTray(false);if(isMini())setMini(false);}
   if((swap.hidden||!remoteVisible)&&host.dataset.callSwap)setSwap(false);
   if(!live&&look!=="normal"){look="normal";mark();}
  },
 };
}
