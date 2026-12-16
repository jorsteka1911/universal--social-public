import {demoProfiles} from "./gyste-semilla-demo-v01.mjs";
const ordered=[...demoProfiles.filter(x=>x.type==="personal"),...demoProfiles.filter(x=>x.type!=="personal")];
export const seedProfiles=Object.freeze(ordered.map((p,slot)=>Object.freeze({
 slot,name:p.name,topic:p.topic,kind:p.type,text:p.posts[0]||"",clip:slot<3?"/semilla-demo-media/clip-"+slot+".mp4":null
})));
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
  const next=node(doc,"button","secondary","Siguiente ejemplo");next.type="button";next.disabled=profiles.length<2;
  next.onclick=()=>{index=(index+1)%profiles.length;render();host.querySelector?.('[data-seed-next]')?.focus();};next.setAttribute("data-seed-next","");
  const hide=node(doc,"button","secondary","Ocultar ejemplos");hide.type="button";hide.onclick=()=>updateHide(true);
  actions.append(next,hide);article.append(head,text);
  if(p.clip){
   const play=node(doc,"button","secondary","Ver presentación de 6 s");play.type="button";
   play.onclick=()=>{if(!valid()||!play.isConnected)return;const v=node(doc,"video","gyste-seed-video");v.controls=true;v.playsInline=true;v.preload="none";v.setAttribute("aria-label","Presentación animada de un personaje ficticio");v.src=p.clip;play.replaceWith(v);void v.play().catch(()=>{});};
   article.append(play);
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
  article.append(actions);host.append(article);
 }
 render();return true;
}
