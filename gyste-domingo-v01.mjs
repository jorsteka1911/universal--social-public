// GYSTE · Resumen del domingo (r185).
// Los domingos (y el lunes por la mañana) Mi Círculo abre con una tarjeta tranquila: lo que vivió tu
// círculo en los últimos 7 días, el momento más querido, tu propia semana y la gente que no ha aparecido
// («pregúntale cómo está»). Solo lee publicaciones y reacciones que ya existen: no escribe nada en la base
// de datos. «Ya lo vi» se guarda solo en este teléfono, por semana.
export const WINDOW_DAYS=7,QUERY_LIMIT=1000,MAX_SHARERS=3,MAX_QUIET=3;
const pad=n=>String(n).padStart(2,"0");
// Se muestra el domingo todo el día y el lunes hasta las 12:00 (hora del teléfono).
export function isSundayWindow(now=new Date()){const d=now.getDay();return d===0||(d===1&&now.getHours()<12);}
// Clave de la semana: el domingo al que pertenece la tarjeta (el lunes cuenta como el domingo anterior).
export function weekKey(now=new Date()){const t=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);if(t.getDay()===1)t.setDate(t.getDate()-1);return t.getFullYear()+"-"+pad(t.getMonth()+1)+"-"+pad(t.getDate());}
export function storageKey(uid){return "gyste-domingo-visto:"+uid;}
// Apagado del resumen (se vuelve a encender en Apariencia y datos) y caché del cálculo para ahorrar datos.
export function offKey(uid){return "gyste-domingo-apagado:"+uid;}
export function cacheKey(uid){return "gyste-domingo-cache:"+uid;}
export const CACHE_MS=3*36e5;
export function readCache(raw,now=new Date()){try{const c=JSON.parse(raw||"null");if(!c||c.week!==weekKey(now)||!(now.getTime()-c.at>=0&&now.getTime()-c.at<CACHE_MS)||!c.summary)return null;return c;}catch{return null;}}
export function makeCache(summary,favoriteText,now=new Date()){return JSON.stringify({week:weekKey(now),at:now.getTime(),summary,favoriteText:favoriteText??null});}
export function dismissed(raw,now=new Date()){return raw===weekKey(now);}
export function sinceISO(now=new Date(),days=WINDOW_DAYS){return new Date(now.getTime()-days*864e5).toISOString();}
// posts: [{id,user_id,media_type,created_at,likes}] tuyos y de tu círculo. «likes» es el contador que la base de
// datos mantiene al añadir o quitar una reacción. hearts (opcional) puede sustituirlo: Map(post_id → nº).
// incomplete=true cuando la consulta llegó al límite: los números se muestran como «más de» y no se señala a nadie
// como «no ha aparecido», porque podría ser falso.
export function summarize(posts,hearts,meId,circleIds,now=new Date(),incomplete=false){
 const since=now.getTime()-WINDOW_DAYS*864e5,circle=new Set((circleIds||[]).filter(id=>id&&id!==meId));
 const week=(posts||[]).filter(p=>p&&p.id&&(p.user_id===meId||circle.has(p.user_id))&&Number.isFinite(Date.parse(p.created_at))&&Date.parse(p.created_at)>since&&Date.parse(p.created_at)<=now.getTime());
 const theirs=week.filter(p=>p.user_id!==meId),mine=week.filter(p=>p.user_id===meId);
 const per=new Map();for(const p of theirs)per.set(p.user_id,(per.get(p.user_id)||0)+1);
 const sharers=[...per].map(([id,n])=>({id,n})).sort((a,b)=>b.n-a.n||String(a.id).localeCompare(String(b.id))).slice(0,MAX_SHARERS);
 const byId=new Map(week.map(p=>[p.id,p])),h=id=>Math.max(0,Math.floor(Number(hearts?.get?.(id)??byId.get(id)?.likes)||0));
 let favorite=null;for(const p of theirs){const n=h(p.id);if(n>0&&(!favorite||n>favorite.hearts||(n===favorite.hearts&&Date.parse(p.created_at)>Date.parse(favorite.post.created_at))))favorite={post:p,hearts:n};}
 const quiet=incomplete?[]:[...circle].filter(id=>!per.has(id)).sort().slice(0,MAX_QUIET);
 if(favorite)favorite={post:{id:favorite.post.id,user_id:favorite.post.user_id,media_type:favorite.post.media_type||null,created_at:favorite.post.created_at},hearts:favorite.hearts};
 return {count:theirs.length,people:per.size,sharers,favorite,mine:{posts:mine.length,hearts:mine.reduce((s,p)=>s+h(p.id),0)},quiet,circleSize:circle.size,incomplete:!!incomplete};
}
export function snippet(text,max=90){const t=String(text||"").replace(/\s+/g," ").trim();return t.length>max?t.slice(0,max-1).trimEnd()+"…":t;}
const plural=(n,one,many)=>n+" "+(n===1?one:many);
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function btn(cls,text,fn,label){const b=el("button",cls,text);b.type="button";if(label)b.setAttribute("aria-label",label);b.onclick=fn;return b;}
// avatar(person) debe devolver HTML ya escapado. name(person) devuelve texto plano.
export function renderDomingo(host,{summary:s,profiles,avatar,onOpen,onChat,onPost,onDismiss,onDisable,favoriteText=null,onPostal=null}){
 host.replaceChildren();
 const name=id=>{const p=profiles.get(id);return p?.display_name||p?.username||"Alguien de tu círculo";};
 const head=el("div","gyste-domingo-head");head.append(el("span","gyste-domingo-sun","☀️"),el("h2",null,"Tu domingo en GYSTE"));head.firstChild.setAttribute("aria-hidden","true");
 host.append(head,el("p","muted","Lo que vivió tu círculo en los últimos 7 días."));
 if(s.count){
  const more=s.incomplete?"más de ":"";
  host.append(el("p","gyste-domingo-big",`${more}${plural(s.people,"persona","personas")} de tu círculo ${s.people===1&&!more?"compartió":"compartieron"} ${more}${plural(s.count,"momento","momentos")}.`));
  const row=el("div","gyste-domingo-people");row.setAttribute("role","list");
  for(const x of s.sharers.filter(x=>profiles.has(x.id))){const item=el("div","gyste-domingo-person");item.setAttribute("role","listitem");item.dataset.person=x.id;
   const face=el("span","face");face.innerHTML=avatar(profiles.get(x.id));
   item.append(face,el("b",null,name(x.id)),el("span","muted",plural(x.n,"momento","momentos")));row.append(item);}
  host.append(row);
 }else host.append(el("p","gyste-domingo-big","Ha sido una semana tranquila en tu círculo."));
 if(s.favorite&&profiles.has(s.favorite.post.user_id)){const f=s.favorite,box=el("div","gyste-domingo-fav");
  box.append(el("h3",null,"💛 El momento más querido"),el("p",null,`${name(f.post.user_id)}: «${snippet(favoriteText)||(f.post.media_type?"una foto o un vídeo":"una publicación")}»`),el("p","muted",plural(f.hearts,"reacción","reacciones")),btn("secondary","Ver el momento",()=>onOpen(f.post.id),"Ver el momento más querido"));
  box.dataset.post=f.post.id;host.append(box);}
 const mine=el("div","gyste-domingo-mine");mine.append(el("h3",null,"🌱 Tu semana"));
 mine.append(el("p",null,s.mine.posts?`Compartiste ${s.incomplete?"al menos ":""}${plural(s.mine.posts,"momento","momentos")} y recibiste ${s.incomplete?"al menos ":""}${plural(s.mine.hearts,"reacción","reacciones")}.`:"Esta semana no has compartido nada. Tu gente te echa de menos."));
 if(!s.mine.posts)mine.append(btn("primary","✍️ Cuéntales cómo estás",()=>onPost()));
 if(onPostal){const pb=btn("secondary gyste-domingo-postal","🖼️ Crear mi postal de la semana",async()=>{if(pb.disabled)return;pb.disabled=true;pb.textContent="Creando tu postal…";try{await onPostal();}finally{pb.disabled=false;pb.textContent="🖼️ Crear mi postal de la semana";}});mine.append(pb);}
 host.append(mine);
 const quiet=s.quiet.filter(id=>profiles.has(id));
 if(quiet.length){const q=el("div","gyste-domingo-quiet");q.append(el("h3",null,"🫶 No han aparecido esta semana"),el("p","muted","Un mensaje corto puede alegrarles el día."));
  for(const id of quiet){const r=el("div","gyste-domingo-row");r.dataset.quiet=id;const face=el("span","face");face.innerHTML=avatar(profiles.get(id));
   r.append(face,el("b",null,name(id)),btn("secondary","💬 Pregúntale cómo está",()=>onChat(id),"Escribir a "+name(id)));q.append(r);}
  host.append(q);}
 const close=()=>{host.replaceChildren();host.hidden=true;};
 host.append(btn("secondary gyste-domingo-close","Ya lo vi · hasta el próximo domingo",()=>{onDismiss();close();}));
 if(onDisable)host.append(btn("ghost gyste-domingo-off","No quiero el resumen semanal",()=>{onDisable();close();},"Desactivar el resumen semanal. Se vuelve a activar en Apariencia y datos"));
}
