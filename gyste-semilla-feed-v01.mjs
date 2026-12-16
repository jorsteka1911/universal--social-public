import {demoProfiles} from "./gyste-semilla-demo-v01.mjs";
import {seedEditorialExample} from "./gyste-semilla-captions.mjs";
const ordered=[...demoProfiles.filter(x=>x.type==="personal"),...demoProfiles.filter(x=>x.type!=="personal")];
export const seedProfiles=Object.freeze(ordered.map((p,slot)=>{
 const editorial=seedEditorialExample(p.username);
 const archive=Object.freeze([...new Set(p.posts.filter(x=>typeof x==="string"&&x.trim()))]);
 return Object.freeze({slot,name:p.name,topic:p.topic,kind:p.type,text:editorial?.text??archive[0]??"",bio:p.bio,archive,clip:slot<3?"/semilla-demo-media/clip-"+slot+".mp4":null});
}));
const queryKey=x=>String(x??"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
export function findSeedCharacter(term,profiles=seedProfiles){
 const q=queryKey(term);
 if(!q||q.length>70)return null;
 return profiles.find(p=>queryKey(p.name)===q)??profiles.find(p=>queryKey(p.name).includes(q))??profiles.find(p=>queryKey(p.topic).includes(q))??null;
}
const hideKey="gyste-inline-examples-hidden-v1";
export function remainingSeedProfiles(confirmedMembers=0){
 const count=Number.isSafeInteger(confirmedMembers)&&confirmedMembers>0?Math.min(seedProfiles.length,confirmedMembers):0;
 return seedProfiles.slice(0,seedProfiles.length-count);
}
// Connections in the fictional stories only; never written to the social graph.
export function seedStoryPeers(slot,profiles=seedProfiles){
 if(!profiles.some(p=>p.slot===slot))return [];
 const n=seedProfiles.length,bySlot=new Map(profiles.map(p=>[p.slot,p]));
 return [-7,-1,1,7].map(offset=>bySlot.get((slot+n+offset)%n)).filter(Boolean);
}
export function seedPortraitStyle(slot){
 if(!Number.isInteger(slot)||slot<0||slot>=seedProfiles.length)return null;
 const n=slot%25;
 return {image:'url("/semilla-demo-media/retratos-'+Math.floor(slot/25)+'.webp")',position:((n%5)*25)+'% '+(Math.floor(n/5)*25)+'%'};
}
function node(doc,tag,klass,text){
 const out=doc.createElement(tag);if(klass)out.className=klass;if(text)out.textContent=text;return out;
}
export function mountInlineSeed(host,{valid=()=>true,confirmedMembers=0,storage=globalThis.localStorage}={}){
 if(!host?.isConnected||!valid())return false;
 const doc=host.ownerDocument,profiles=remainingSeedProfiles(confirmedMembers);
 let hidden=false,index=0;try{hidden=storage?.getItem(hideKey)==="1";}catch{}
 const updateHide=value=>{hidden=value;try{storage?.setItem(hideKey,value?"1":"0");}catch{}render();};
 function render(){
  if(!host.isConnected||!valid())return;
  host.replaceChildren();
  if(!profiles.length)return;
  if(hidden){
   const show=node(doc,"button","secondary","Volver a mostrar ejemplos");show.type="button";show.onclick=()=>updateHide(false);host.append(show);return;
  }
  const p=profiles[index],article=node(doc,"article","post gyste-inline-seed");
  article.setAttribute("aria-label","Publicación de ejemplo de GYSTE");
  const head=node(doc,"header","gyste-seed-head");
  const portrait=node(doc,"span","gyste-seed-photo");
  const css=seedPortraitStyle(p.slot);portrait.style.backgroundImage=css.image;portrait.style.backgroundPosition=css.position;
  portrait.setAttribute("role","img");portrait.setAttribute("aria-label",p.kind==="personal"?"Retrato ficticio creado con IA":"Avatar gráfico de ejemplo");
  const identity=node(doc,"div","");const title=node(doc,"strong","",p.name);
  const marker=node(doc,"small","gyste-seed-label",p.kind==="personal"?"Personaje ficticio · Retrato generado con IA":"Ejemplo editorial · Avatar ilustrado");
  identity.append(title,marker);head.append(portrait,identity);
  const text=node(doc,"p","bodytext",p.text),actions=node(doc,"div","gyste-seed-actions");
  const caption=node(doc,"small","gyste-seed-label","Escena de ficción editorial");
  const position=node(doc,"p","muted","Personaje "+(index+1)+" de "+profiles.length+" · "+p.topic);
  const search=node(doc,"form","gyste-seed-search");
  const label=node(doc,"label","","Buscar un personaje o tema");
  const field=node(doc,"input","field");field.type="search";field.maxLength=70;field.placeholder="Nombre o tema";
  const submit=node(doc,"button","secondary","Buscar ejemplo");submit.type="submit";
  const status=node(doc,"p","muted");status.setAttribute("role","status");
  label.append(field);search.append(label,submit,status);
  search.onsubmit=e=>{e.preventDefault();const result=findSeedCharacter(field.value,profiles);if(!result){status.textContent="No hay un ejemplo con ese nombre o tema.";return;}index=profiles.indexOf(result);render();host.querySelector?.('[data-seed-profile-title]')?.focus();};
  title.setAttribute("data-seed-profile-title","");title.tabIndex=-1;
  const next=node(doc,"button","secondary","Siguiente ejemplo");next.type="button";next.disabled=profiles.length<2;
  next.onclick=()=>{index=(index+1)%profiles.length;render();host.querySelector?.('[data-seed-next]')?.focus();};next.setAttribute("data-seed-next","");
  const hide=node(doc,"button","secondary","Ocultar ejemplos");hide.type="button";hide.onclick=()=>updateHide(true);
  actions.append(next,hide);article.append(head,position,caption,text);
  const portraitView=node(doc,"details","gyste-seed-story");
  portraitView.append(node(doc,"summary","muted","Ver retrato del personaje"));
  portraitView.addEventListener?.("toggle",()=>{
   if(!portraitView.open||portraitView.dataset.loaded)return;portraitView.dataset.loaded="1";
   const face=node(doc,"div","gyste-seed-photo gyste-seed-photo-large");
   face.style.backgroundImage=css.image;face.style.backgroundPosition=css.position;
   face.setAttribute("role","img");face.setAttribute("aria-label",p.kind==="personal"?"Retrato ficticio creado con IA":"Avatar gráfico de ejemplo");
   portraitView.append(face,node(doc,"p","muted",p.bio));
  });
  const archive=node(doc,"details","gyste-seed-story");
  archive.append(node(doc,"summary","muted","Leer "+p.archive.length+" entradas del archivo de ficción"));
  archive.addEventListener?.("toggle",()=>{
   if(!archive.open||archive.dataset.loaded)return;archive.dataset.loaded="1";
   const list=node(doc,"ol","gyste-seed-archive");
   for(const body of p.archive)list.append(node(doc,"li","bodytext",body));
   archive.append(list);
  });
  article.append(portraitView,archive);
  if(p.clip){
   const play=node(doc,"button","secondary","Ver presentación de 6 s");play.type="button";
   play.onclick=()=>{if(!valid()||!play.isConnected)return;const v=node(doc,"video","gyste-seed-video");v.controls=true;v.playsInline=true;v.preload="none";v.setAttribute("aria-label","Presentación animada de un personaje ficticio");v.src=p.clip;play.replaceWith(v);void v.play().catch(()=>{});};
   const historic=node(doc,"details","gyste-seed-story");
   historic.append(node(doc,"summary","muted","Abrir retrato animado de archivo"),node(doc,"p","muted","Presentación ficticia de 6 segundos; no es una grabación ni una publicación de un miembro."),play);
   historic.addEventListener?.("toggle",()=>{if(!historic.open)historic.querySelector?.("video")?.pause();});
   article.append(historic);
  }
  const peers=seedStoryPeers(p.slot,profiles);
  if(peers.length){
   const story=node(doc,"details","gyste-seed-story");
   story.append(node(doc,"summary","muted","Amistades dentro de la historia"));
   for(const friend of peers){
    const link=node(doc,"button","secondary",friend.name);link.type="button";
    link.onclick=()=>{const found=profiles.findIndex(x=>x.slot===friend.slot);if(found>=0){index=found;render();host.querySelector?.('[data-seed-next]')?.focus();}};
    story.append(link);
   }
   article.append(story);
  }
  article.append(actions,search);host.append(article);
 }
 render();return true;
}
