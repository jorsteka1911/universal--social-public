// r228 · Deportes en vivo: se pega un enlace de YouTube y se ve dentro de GYSTE.
// Se guarda como una publicación normal (mismas reglas de audiencia, bloqueo, comentarios y borrado).
// YouTube aloja el vídeo; el reproductor solo se carga al tocar «Ver».
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
export const TAG="#DeportesGYSTE";
export const SPORTS=["🤸 Gimnasia y acrobacia","⚽ Fútbol","⚾ Béisbol","🥊 Boxeo","🏐 Voleibol","🏀 Baloncesto","🏃 Atletismo","🏅 Otro deporte"];
const OFFICIAL=[["Juegos Olímpicos","https://www.olympics.com/es/"],["LALIGA","https://www.laliga.com/"],["Fútbol español · RFEF","https://rfef.es/"],["Béisbol · MLB","https://www.mlb.com/es"]];
const ID=/^[A-Za-z0-9_-]{11}$/;
export function youtubeId(text){
 for(const raw of String(text||"").match(/(?<![\w.\/@-])(?:https?:\/\/)?(?:[a-z-]+\.)?(?:youtube\.com|youtu\.be)\/[^\s<>"']+/gi)||[]){
  let u;try{u=new URL(/^https?:/i.test(raw)?raw:"https://"+raw);}catch{continue;}
  const h=u.hostname.toLowerCase(),p=u.pathname.split("/").filter(Boolean);let id="";
  if(h==="youtu.be")id=p[0]||"";
  else if(["youtube.com","www.youtube.com","m.youtube.com"].includes(h))id=p[0]==="watch"?u.searchParams.get("v")||"":["live","shorts","embed"].includes(p[0])?p[1]||"":"";
  if(ID.test(id))return id;
 }
 return "";
}
export const compose=(sport,title,id)=>`${sport} · En GYSTE\n${title}\nhttps://www.youtube.com/watch?v=${id}\n${TAG}`;
export function parse(content){
 const id=youtubeId(content);if(!id||!String(content).includes(TAG))return null;
 const lines=String(content).split("\n").map(x=>x.trim()).filter(Boolean);
 return {id,sport:(lines[0]||"").replace(/ · En GYSTE$/,"").slice(0,60),title:(lines[1]||"Deporte").slice(0,120)};
}
// Un solo reproductor a la vez.
let open=null;
export function closePlayer(){open?.();open=null;}
export function play(host,id,title="Vídeo"){
 if(!ID.test(id))return;closePlayer();
 document.querySelectorAll("video,audio").forEach(m=>{if(!m.srcObject&&!m.paused)m.pause();});
 const old=[...host.childNodes],box=el("div","gyste-yt-box"),f=document.createElement("iframe"),row=el("div","actions"),close=el("button","secondary","■ Cerrar"),a=el("a","secondary","Abrir en YouTube ↗");
 f.title=title;f.src="https://www.youtube-nocookie.com/embed/"+id+"?autoplay=1&playsinline=1&rel=0";f.allow="autoplay; encrypted-media; fullscreen; picture-in-picture";f.allowFullscreen=true;f.referrerPolicy="strict-origin-when-cross-origin";
 a.href="https://www.youtube.com/watch?v="+id;a.target="_blank";a.rel="noopener noreferrer";close.type="button";
 row.append(close,a);box.append(f,row);host.replaceChildren(box);
 open=()=>{if(box.isConnected)host.replaceChildren(...old);};close.onclick=()=>closePlayer();
}
export async function render({db,uid,host,active,onUpload,openPost}){
 host.replaceChildren();
 host.append(el("h2",null,"🏅 Deportes en vivo"),el("p","muted","Partidos y competencias que comparte la gente. Toca «Ver» y se abre aquí mismo."));
 const add=el("button","primary full","➕ Poner un partido o competencia"),form=el("form","gyste-sport-form");add.type="button";form.hidden=true;add.setAttribute("aria-expanded","false");
 add.onclick=()=>{form.hidden=!form.hidden;add.setAttribute("aria-expanded",String(!form.hidden));if(!form.hidden)link.focus();};
 const field=(label,node)=>{const l=el("label",null,label);node.className="field";l.append(node);form.append(l);return node;};
 const link=field("1. Pega el enlace de YouTube",document.createElement("input"));link.type="text";link.inputMode="url";link.placeholder="https://youtube.com/live/…";link.maxLength=300;link.required=true;link.autocomplete="off";
 const title=field("2. ¿Qué es?",document.createElement("input"));title.maxLength=100;title.required=true;title.placeholder="Ej. Final de acrobacia, hoy a las 5";
 const sport=field("3. Deporte",document.createElement("select"));for(const s of SPORTS)sport.add(new Option(s,s));
 const who=field("4. Quién puede verlo aquí",document.createElement("select"));who.add(new Option("Amigos (os seguís los dos)","friends"));who.add(new Option("Todo GYSTE","public"));
 const okLabel=el("label","gyste-sport-ok"),ok=document.createElement("input");ok.type="checkbox";ok.required=true;okLabel.append(ok,el("span",null,"Es mío, es del canal oficial o tengo permiso del organizador. Si salen menores, tengo permiso de sus padres."));
 const send=el("button","primary full","Publicar"),status=el("p","muted");status.setAttribute("role","status");form.append(okLabel,send,status);
 const upload=el("button","secondary full","🎥 Subir un vídeo ya grabado");upload.type="button";upload.onclick=()=>onUpload();
 const list=el("div","gyste-sport-list");list.setAttribute("aria-live","polite");
 const help=el("details");help.append(el("summary",null,"¿Cómo transmito yo una competencia?"));
 const ol=el("ol");for(const t of ["Abre YouTube, toca + y elige «En directo». YouTube pide tener al menos 16 años, el canal verificado y, desde el móvil, 50 suscriptores.","Cuando empiece, toca Compartir y copia el enlace.","Vuelve aquí, toca «Poner un partido o competencia» y pégalo.","Si la conexión es floja, graba y sube el vídeo después: se verá mejor."])ol.append(el("li",null,t));help.append(ol);
 const off=el("details");off.append(el("summary",null,"Páginas oficiales de deportes"));for(const [n,u] of OFFICIAL){const a=el("a","secondary full",n+" ↗");a.href=u;a.target="_blank";a.rel="noopener noreferrer";off.append(a);}
 host.append(add,form,upload,el("h3",null,"Para ver"),list,help,off);
 let busy=false;
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||!active())return;
  const id=youtubeId(link.value),name=title.value.replace(/\s+/g," ").trim();
  if(!id){status.textContent="Ese enlace no es de un vídeo o directo de YouTube. Cópialo con el botón Compartir.";link.focus();return;}
  if(!name||!ok.checked){status.textContent="Escribe qué es y marca la casilla del permiso.";return;}
  busy=true;send.disabled=true;status.textContent="Publicando…";
  try{const {error}=await db.from("posts").insert({user_id:uid,content:compose(sport.value,name,id),audience:who.value});if(error)throw error;if(!active())return;form.reset();form.hidden=true;add.setAttribute("aria-expanded","false");status.textContent="";await load();}
  catch{if(active())status.textContent="No se pudo publicar. Comprueba tu conexión y vuelve a tocar.";}
  finally{busy=false;send.disabled=false;}
 };
 async function load(){
  list.replaceChildren(el("p","muted","Cargando…"));
  try{
   const {data,error}=await db.from("posts").select("id,user_id,content,created_at").ilike("content","%"+TAG+"%").order("created_at",{ascending:false}).limit(30);
   if(error)throw error;if(!active())return;
   const rows=(data||[]).map(p=>({p,v:parse(p.content)})).filter(x=>x.v);
   const names=new Map();if(rows.length){const r=await db.from("gyste_profiles").select("user_id,display_name").in("user_id",[...new Set(rows.map(x=>x.p.user_id))]);for(const x of r.data||[])names.set(x.user_id,x.display_name);if(!active())return;}
   list.replaceChildren();
   if(!rows.length){list.append(el("p","muted","Todavía no hay ninguno. Pon tú el primero."));return;}
   for(const {p,v} of rows){
    const card=el("article","gyste-sport-card"),stage=el("div"),see=el("button","primary full","▶ Ver");see.type="button";see.setAttribute("aria-label","Ver "+v.title);see.onclick=()=>play(stage,v.id,v.title);stage.append(see);
    const talk=el("button","secondary full","💬 Comentar");talk.type="button";talk.onclick=()=>openPost(p.id);
    card.append(el("strong",null,v.title),el("p","muted",v.sport+" · "+(names.get(p.user_id)||"Miembro")+" · "+new Date(p.created_at).toLocaleString("es-ES",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})),stage,talk);list.append(card);
   }
  }catch{if(!active())return;const again=el("button","secondary","Reintentar");again.type="button";again.onclick=()=>void load();list.replaceChildren(el("p","error","No se pudo cargar. Comprueba tu conexión."),again);}
 }
 await load();
}
