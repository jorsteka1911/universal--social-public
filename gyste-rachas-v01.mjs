// GYSTE · Racha de círculo (r158).
// Si tú y un amigo mutuo publicáis los dos el mismo día, ese día cuenta. Los días seguidos
// forman la racha 🔥. Se calcula leyendo publicaciones que ya existen: no se guarda nada nuevo
// ni se escribe en la base de datos. Los días van de medianoche a medianoche en tu teléfono.
export const WINDOW_DAYS=31,MAX_FRIENDS=12;
const pad=n=>String(n).padStart(2,"0");
export function dayKey(value){const d=value instanceof Date?value:new Date(value);if(Number.isNaN(d.getTime()))return "";return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
// Día anterior en calendario local (seguro con cambios de horario: se usa el mediodía).
export function prevKey(key){const [y,m,d]=key.split("-").map(Number);const t=new Date(y,m-1,d,12);t.setDate(t.getDate()-1);return dayKey(t);}
export function sinceISO(now=new Date(),days=WINDOW_DAYS){const t=new Date(now.getFullYear(),now.getMonth(),now.getDate()-days+1);return t.toISOString();}
export function medal(days){return days>=30?{icon:"🏆",name:"Leyenda del círculo"}:days>=7?{icon:"🥇",name:"Semana de fuego"}:days>=3?{icon:"🥉",name:"Chispa encendida"}:null;}
function daysOf(posts,uid,todayKey){const s=new Set();for(const p of posts||[]){if(p?.user_id!==uid)continue;const k=dayKey(p.created_at);if(k&&k<=todayKey)s.add(k);}return s;}
// posts: [{user_id,created_at}] de ti y tus amigos. Devuelve una racha por amigo.
export function computeStreaks(posts,meId,friendIds,now=new Date()){
 const today=dayKey(now),yesterday=prevKey(today),mine=daysOf(posts,meId,today);
 const out=[];
 for(const friend of [...new Set(friendIds||[])].filter(id=>id&&id!==meId)){
  const theirs=daysOf(posts,friend,today),both=new Set([...mine].filter(k=>theirs.has(k)));
  let start=both.has(today)?today:both.has(yesterday)?yesterday:"",days=0;
  for(let k=start;k&&both.has(k);k=prevKey(k))days++;
  // Mejor racha dentro de la ventana, para mostrar el récord.
  let best=0,run=0;for(let i=0,k=today;i<WINDOW_DAYS;i++,k=prevKey(k)){if(both.has(k)){run++;best=Math.max(best,run);}else run=0;}
  const state=both.has(today)?"active":days>0?"risk":"none";
  out.push({friend,days,best,state,meToday:mine.has(today),friendToday:theirs.has(today),medal:medal(days)});
 }
 const rank={risk:0,active:1,none:2};
 return out.sort((a,b)=>rank[a.state]-rank[b.state]||b.days-a.days||b.best-a.best).slice(0,MAX_FRIENDS);
}
export function streakText(s,name="tu amigo"){
 if(s.state==="active")return `🔥 ${s.days} ${s.days===1?"día":"días"} · activa hoy`;
 if(s.state==="risk"){const who=!s.meToday&&!s.friendToday?"Os falta publicar a los dos":!s.meToday?"Te falta publicar a ti":`Le falta publicar a ${name}`;return `⏳ ${s.days} ${s.days===1?"día":"días"} en peligro · ${who} hoy`;}
 return s.best>1?`Récord: ${s.best} días. Publicad hoy los dos para empezar otra.`:"Publicad hoy los dos para encender la llama.";
}
// Pinta la fila. avatar(person) debe devolver HTML ya escapado.
export function renderStreaks(host,{streaks,profiles,avatar,onChat,onPost}){
 host.replaceChildren();
 const head=document.createElement("div");head.className="section-heading";
 const h=document.createElement("h2");h.textContent="🔥 Rachas de tu círculo";
 const hint=document.createElement("span");hint.className="muted";hint.style.fontSize="12px";hint.textContent="Publicad los dos el mismo día";
 head.append(h,hint);host.append(head);
 const named=streaks.filter(s=>profiles.has(s.friend));
 if(!named.length){const p=document.createElement("p");p.className="muted";p.textContent="Aún no hay rachas. Cuando tú y un amigo mutuo publiquéis el mismo día, aparecerá aquí.";host.append(p);return;}
 const rail=document.createElement("div");rail.className="gyste-rachas-rail";rail.setAttribute("role","list");
 for(const s of named){
  const person=profiles.get(s.friend),name=person.display_name||person.username||"Miembro";
  const card=document.createElement("div");card.className="gyste-racha "+s.state;card.setAttribute("role","listitem");card.dataset.racha=s.friend;
  const face=document.createElement("span");face.className="face lg";face.innerHTML=avatar(person);
  const flame=document.createElement("span");flame.className="gyste-racha-flame";flame.setAttribute("aria-hidden","true");flame.textContent=s.state==="none"?"🤍":(s.medal?.icon||"🔥");
  const fig=document.createElement("div");fig.className="gyste-racha-face";fig.append(face,flame);
  const nm=document.createElement("b");nm.className="gyste-racha-name";nm.textContent=name;
  const days=document.createElement("span");days.className="gyste-racha-days";days.textContent=s.days?String(s.days):"0";
  const text=document.createElement("p");text.className="gyste-racha-text";text.textContent=streakText(s,name)+(s.medal?` · ${s.medal.icon} ${s.medal.name}`:"");
  const actions=document.createElement("div");actions.className="gyste-racha-actions";
  if(!s.meToday){const b=document.createElement("button");b.type="button";b.className="primary";b.textContent="Publicar ahora";b.onclick=()=>onPost();actions.append(b);}
  const c=document.createElement("button");c.type="button";c.className="secondary";c.textContent="💬 Escribirle";c.setAttribute("aria-label","Escribir a "+name);c.onclick=()=>onChat(s.friend);actions.append(c);
  card.append(fig,days,nm,text,actions);rail.append(card);
 }
 host.append(rail);
}
