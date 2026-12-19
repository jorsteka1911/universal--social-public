// GYSTE · «Mientras no estabas» (r161).
// Si vuelves después de más de 3 horas, Inicio te enseña lo nuevo de tu círculo. La hora de tu
// última visita se guarda solo en este teléfono (localStorage). Solo se LEEN publicaciones.
export const GAP_MS=3*3600e3,SHOW_MS=2*3600e3,MAX_ITEMS=3,QUERY_LIMIT=30;
export function storageKey(uid){return "gyste-ausente-v1:"+uid;}
const num=v=>Number.isFinite(+v)&&+v>0?Math.floor(+v):0;
export function cleanState(raw){
 let r=raw;if(typeof r==="string"){try{r=JSON.parse(r);}catch{r=null;}}
 if(!r||typeof r!=="object")return {last:0,since:0,shownAt:0};
 return {last:num(r.last),since:num(r.since),shownAt:num(r.shownAt)};
}
// Registra la visita. Devuelve desde cuándo hay que resumir (0 = no mostrar nada).
export function visit(raw,now=Date.now()){
 const s=cleanState(raw);
 if(s.last&&s.last<=now&&now-s.last>GAP_MS){s.since=s.last;s.shownAt=now;}
 else if(s.since&&(now-s.shownAt>SHOW_MS||s.shownAt>now)){s.since=0;s.shownAt=0;}
 if(s.last>now+60000)s.since=0;// reloj del teléfono atrasado: no se inventa una ausencia
 s.last=now;
 return {state:s,since:s.since};
}
export function dismiss(raw,now=Date.now()){const s=cleanState(raw);s.since=0;s.shownAt=0;s.last=Math.max(s.last,now);return s;}
export function touch(storage,uid,now=Date.now()){
 if(!uid||!storage)return;try{const s=cleanState(storage.getItem(storageKey(uid)));s.last=now;storage.setItem(storageKey(uid),JSON.stringify(s));}catch{}
}
// Las más recientes, primero una por persona para que no salga siempre la misma.
export function pickHighlights(posts,meId,max=MAX_ITEMS){
 const list=(posts||[]).filter(p=>p&&p.id&&p.user_id&&p.user_id!==meId&&!Number.isNaN(Date.parse(p.created_at))).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
 const out=[],seen=new Set();
 for(const p of list){if(out.length>=max)break;if(!seen.has(p.user_id)){seen.add(p.user_id);out.push(p);}}
 for(const p of list){if(out.length>=max)break;if(!out.includes(p))out.push(p);}
 return out;
}
export function ago(ts,now=Date.now()){
 const m=Math.max(0,Math.round((now-Date.parse(ts))/60000));
 if(m<1)return "ahora";if(m<60)return "hace "+m+" min";const h=Math.round(m/60);if(h<24)return "hace "+h+" h";const d=Math.round(h/24);return d===1?"ayer":"hace "+d+" días";
}
export function summaryText(count,since,now=Date.now()){
 const away=ago(new Date(since).toISOString(),now).replace(/^hace /,"");
 const n=count>=QUERY_LIMIT?QUERY_LIMIT+" o más":String(count);
 return "Llevabas "+away+" sin entrar · "+(count?n+(count===1?" publicación nueva":" publicaciones nuevas")+" de tu círculo":"sin publicaciones nuevas de tu círculo");
}
export function snippet(text,max=70){
 const g=typeof Intl!=="undefined"&&Intl.Segmenter?[...new Intl.Segmenter("es",{granularity:"grapheme"}).segment(String(text??"").replace(/\s+/g," ").trim())].map(x=>x.segment):Array.from(String(text??"").replace(/\s+/g," ").trim());
 return g.length>max?g.slice(0,max).join("")+"…":g.join("");
}
// Pinta la tarjeta. avatar(person) debe devolver HTML ya escapado.
export function renderAusente(host,{since,posts,count,profiles,risk=null,avatar,onOpen,onDismiss,onCircle,moreLabel="Ver todo en Mi Círculo",now=Date.now()}){
 const d=host.ownerDocument;host.replaceChildren();
 const card=d.createElement("section");card.className="panel gyste-ausente";card.setAttribute("aria-labelledby","gyste-ausente-title");
 const head=d.createElement("div");head.className="gyste-ausente-head";
 const h=d.createElement("h2");h.id="gyste-ausente-title";h.textContent="👋 Mientras no estabas";
 const x=d.createElement("button");x.type="button";x.className="secondary gyste-ausente-close";x.textContent="✕";x.setAttribute("aria-label","Cerrar resumen");x.onclick=()=>{host.replaceChildren();onDismiss?.();};
 head.append(h,x);
 const sub=d.createElement("p");sub.className="muted gyste-ausente-sub";sub.textContent=summaryText(count,since,now);
 card.append(head,sub);
 if(risk){const r=d.createElement("p");r.className="gyste-ausente-risk";r.textContent="⏳ Tu racha de "+risk.days+(risk.days===1?" día":" días")+" con "+risk.name+" está en peligro: publicad hoy los dos.";card.append(r);}
 const list=d.createElement("div");list.className="gyste-ausente-list";
 for(const p of posts){
  const person=profiles.get(p.user_id)||{},name=person.display_name||person.username||"Miembro";
  const b=d.createElement("button");b.type="button";b.className="gyste-ausente-item";b.dataset.ausentePost=p.id;b.setAttribute("aria-label","Abrir publicación de "+name);
  const face=d.createElement("span");face.className="face";face.innerHTML=avatar(person);
  const body=d.createElement("span");body.className="gyste-ausente-body";
  const top=d.createElement("b");top.textContent=name;
  const when=d.createElement("small");when.textContent=" · "+ago(p.created_at,now);top.append(when);
  const icon=/^video\//.test(p.media_type||"")?"🎬 ":/^image\//.test(p.media_type||"")?"📷 ":"";
  const t=d.createElement("span");t.className="gyste-ausente-text";t.textContent=icon+(snippet(p.content)||(icon?"Nueva publicación":"Publicación nueva"));
  body.append(top,t);b.append(face,body);b.onclick=()=>onOpen?.(p.id);list.append(b);
 }
 if(posts.length)card.append(list);
 const more=d.createElement("button");more.type="button";more.className="text-link";more.textContent=moreLabel;more.onclick=()=>onCircle?.();card.append(more);
 host.append(card);
}
