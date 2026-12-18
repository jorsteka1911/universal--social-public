const video=(id)=>"https://www.youtube-nocookie.com/embed/"+id;
const yt=(id)=>"https://www.youtube.com/watch?v="+id;
export const GYSTE_WORLDS = Object.freeze([
 {id:"calistenia",name:"Calistenia",icon:"💪",tag:"Movimiento",kind:"embed",title:"Cómo empezar en calistenia",credit:"Anke Calistenia",src:video("Q59KQP7MADU"),source:yt("Q59KQP7MADU"),intro:"Observa la técnica y empieza por movimientos adaptados a tu nivel, sin forzar.",academy:"Calistenia",space:/\bcalistenia\b/},
 {id:"dibujo",name:"Dibujo",icon:"✏️",tag:"Academia",kind:"embed",title:"Paisaje urbano con un punto de fuga",credit:"Arte Vivo y Divertido",src:video("Icl1SBOyfdo"),source:yt("Icl1SBOyfdo"),intro:"Usa un punto de fuga para dibujar una calle con profundidad.",academy:"Dibujo",space:/\bdibujo\b/},
 {id:"pintura",name:"Pintura",icon:"🎨",tag:"Academia",kind:"embed",title:"Paisaje en acuarela, paso a paso",credit:"Nacho Puerto · Acuarela",src:video("J_QsXVNZuVM"),source:yt("J_QsXVNZuVM"),intro:"Observa cómo se construyen el cielo, el fondo y los detalles en acuarela.",academy:"Pintura",space:/\bpintura\b|\bacuarela\b/},
 {id:"artesania",name:"Artesanía",icon:"🧵",tag:"Taller",kind:"embed",title:"Costura de cuero con dos agujas",credit:"Saiserk",src:video("waZQf824_HQ"),source:yt("waZQf824_HQ"),intro:"Sigue el recorrido del hilo y observa cómo se mantiene uniforme la tensión.",academy:"Cuero y marroquinería",space:/\bartesania\b|\bcuero\b|\bmarroquineria\b/},
 {id:"ovnis",name:"OVNIS",icon:"◈",tag:"Archivo",kind:"embed",title:"GoFast: grabación publicada por la Marina de EE. UU.",credit:"Marina de EE. UU. · DVIDS",src:"https://www.dvidshub.net/video/embed/956683",source:"https://www.dvidshub.net/video/956683/gofast-uap",analysis:"https://www.aaro.mil/Portals/136/PDFs/case_resolution_reports/AARO_GoFast_Case_Resolution_Card_Methodology_Final.pdf",intro:"La grabación no identifica el objeto. El análisis oficial no encontró rendimiento anómalo; no es prueba de origen extraterrestre.",space:/\bovni(?:s)?\b|\buap\b/},
 {id:"universo",name:"Universo",icon:"✦",tag:"Ciencia",kind:"video",title:"Nebulosa Burbuja: escuchar los datos",credit:"NASA Goddard; sonificación de SYSTEM Sounds (M. Russo y A. Santaguida)",src:"https://svs.gsfc.nasa.gov/vis/a010000/a013900/a013999/13999_BUBBLE_MP4.mp4",source:"https://svs.gsfc.nasa.gov/13999/",intro:"Los científicos convierten los datos de la imagen en sonidos. No es sonido grabado en el espacio.",space:/\buniverso\b|\bastronomia\b/},
 {id:"espiritualidad",name:"Espiritualidad",icon:"☀",tag:"Reflexión",kind:"audio",title:"Una pausa de escucha",credit:"Marble Toast · CC0 1.0",src:"https://upload.wikimedia.org/wikipedia/commons/a/a8/Meditation_Gong.ogg",source:"https://commons.wikimedia.org/wiki/File:Meditation_Gong.ogg",intro:"Escucha cómo se apaga el gong. Luego pregúntate: ¿qué quiero hacer con más calma hoy? Audio ambiental, sin narración.",space:/\bespiritualidad\b|\bmeditacion\b/}
]);
const node=(d,tag,text="",className="")=>{const n=d.createElement(tag);if(text)n.textContent=text;if(className)n.className=className;return n};
const button=(d,label,cls="secondary")=>{const b=node(d,"button",label,cls);b.type="button";return b};
const fold=s=>String(s??"").toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[-_]/g," ");
export function matchingWorldSpace(world,known=[]){return known.find(s=>world.space.test(fold(s.slug))||world.space.test(fold(s.name)))??null}
export function mountGysteWorlds(host,{active=()=>true,account,spaces=[],goSpace=()=>{},goSearch=()=>{},goLearn=()=>{}}={}){
 if(!host?.isConnected||!account||!active())return false;
 const d=host.ownerDocument, key="gyste-world-follows-v1:"+account;
 let follows=[];
 try{const saved=JSON.parse(d.defaultView.localStorage.getItem(key));if(Array.isArray(saved))follows=GYSTE_WORLDS.filter(w=>saved.includes(w.id)).map(w=>w.id)}catch{}
 const section=node(d,"section","","panel gyste-worlds");section.setAttribute("aria-label","Explora tus mundos");
 section.append(node(d,"p","GYSTE · APRENDE Y COMPARTE","gyste-home-eyebrow"),node(d,"h2","Explora tus mundos"),node(d,"p","Vídeos, ideas y publicaciones sobre los temas que te interesan.","muted"));
 const rail=node(d,"div","","gyste-world-rail"),detail=node(d,"div","","gyste-world-content");detail.id="gyste-world-content";detail.hidden=true;
 const stopPlayer=()=>{for(const m of detail.querySelectorAll("video,audio")){m.pause();m.removeAttribute("src");m.load();}detail.querySelector("iframe")?.remove();};
 rail.setAttribute("aria-label","Temas disponibles");const tiles=new Map();let selected="";
 function show(world){
  if(!host.isConnected||!active())return;
  stopPlayer();selected=world.id;for(const [id,b] of tiles)b.setAttribute("aria-expanded",String(id===selected));
  const title=node(d,"h3",world.title),hide=button(d,"Cerrar"),head=node(d,"div","","section-heading");
  hide.onclick=()=>{stopPlayer();detail.hidden=true;detail.replaceChildren();selected="";for(const b of tiles.values())b.setAttribute("aria-expanded","false");tiles.get(world.id)?.focus()};
  head.append(title,hide);detail.replaceChildren(head,node(d,"p",world.intro),node(d,"small",world.credit,"muted"));detail.hidden=false;
  const player=node(d,"div","","gyste-world-player");const launch=button(d,world.kind==="audio"?"▶ Escuchar audio":"▶ Reproducir aquí","primary"),status=node(d,"p","","muted");status.setAttribute("role","status");
  launch.onclick=()=>{
   if(!active()||!host.isConnected||selected!==world.id||player.querySelector("iframe,video,audio"))return;
   const media=node(d,world.kind==="embed"?"iframe":world.kind);
   if(world.kind==="embed"){media.title=world.title;media.allow="encrypted-media; fullscreen; picture-in-picture";media.allowFullscreen=true;media.referrerPolicy="strict-origin-when-cross-origin";status.textContent="Si el reproductor no carga, abre la fuente original.";}
   else{media.controls=true;media.preload="none";if(world.kind==="video")media.playsInline=true;media.setAttribute("aria-label",world.title);media.onerror=()=>{if(media.isConnected){status.textContent="No se pudo cargar el archivo. Prueba en la fuente original.";media.remove();launch.hidden=false;}};}
   media.src=world.src;player.prepend(media);launch.hidden=true;
   if(world.kind!=="embed")void media.play().catch(()=>{});
  };
  const links=node(d,"div","","gyste-world-actions");
  const source=node(d,"a","Fuente original");source.href=world.source;source.target="_blank";source.rel="noopener noreferrer";links.append(source);
  if(world.analysis){const report=node(d,"a","Análisis oficial");report.href=world.analysis;report.target="_blank";report.rel=source.rel;links.append(report)}
  const space=matchingWorldSpace(world,spaces),posts=button(d,space?"Abrir comunidad: "+space.name:"Buscar publicaciones");posts.onclick=()=>{if(active()&&host.isConnected)(space?goSpace(space):goSearch(world.name))};links.append(posts);
  if(world.academy){const learn=button(d,"Ver más en Academia");learn.onclick=()=>{if(active()&&host.isConnected)goLearn(world.academy)};links.append(learn)}
  const follow=button(d,"");const followNote=node(d,"small","","muted");followNote.setAttribute("role","status");
  const paint=()=>{const on=follows.includes(world.id);follow.textContent=on?"✓ Siguiendo aquí":"Seguir en este dispositivo";follow.setAttribute("aria-pressed",String(on));tiles.get(world.id).dataset.followed=String(on);};
  follow.onclick=()=>{if(!active()||!host.isConnected)return;const next=follows.includes(world.id)?follows.filter(x=>x!==world.id):[...follows,world.id];try{d.defaultView.localStorage.setItem(key,JSON.stringify(next));follows=next;paint();followNote.textContent="Preferencia guardada en este navegador."; }catch{followNote.textContent="No se pudo guardar la preferencia.";}};
  paint();links.append(follow);player.append(launch,status);detail.append(player,links,followNote);
  title.tabIndex=-1;title.focus({preventScroll:true});detail.scrollIntoView({block:"nearest"});
 }
 for(const w of GYSTE_WORLDS){
  const b=button(d,"","gyste-world-tile");b.dataset.world=w.id;b.dataset.followed=String(follows.includes(w.id));
  b.setAttribute("aria-controls",detail.id);b.setAttribute("aria-expanded","false");
  const mark=node(d,"span",w.icon,"gyste-world-icon");mark.setAttribute("aria-hidden","true");b.append(mark,node(d,"strong",w.name),node(d,"small",w.tag));b.onclick=()=>show(w);tiles.set(w.id,b);rail.append(b);
 }
 section.append(rail,detail);host.replaceChildren(section);return {dispose(){stopPlayer();detail.replaceChildren();selected="";}};
}
