// GYSTE · Retos de calistenia de 7 días (r153).
// Todo se guarda solo en este navegador (localStorage), por cuenta. No usa la base de datos ni envía nada.
export const challenges=Object.freeze([
 {id:"primeros-pasos",name:"Primeros pasos",level:"Principiante",minutes:"10 min",goal:"Crear el hábito con ejercicios sencillos en casa.",days:[
  ["Sentadillas: 3 series de 8","Flexiones apoyando las manos en la pared: 3 de 6","Plancha con rodillas en el suelo: 3 de 20 segundos"],
  ["Sentadillas: 3 de 10","Flexiones en la pared: 3 de 8","Plancha con rodillas: 3 de 20 segundos","Puente de glúteos: 2 de 10"],
  ["Descanso activo: camina 10 minutos","Estira piernas, espalda y hombros 5 minutos"],
  ["Sentadillas: 3 de 12","Flexiones en la pared: 3 de 10","Plancha: 3 de 25 segundos","Puente de glúteos: 2 de 12"],
  ["Flexiones con las manos en una mesa firme: 3 de 6","Zancadas: 3 de 8 con cada pierna","Plancha: 3 de 25 segundos"],
  ["Descanso activo: camina 15 minutos","Estiramientos suaves 5 minutos"],
  ["Prueba final: cuántas sentadillas haces en 1 minuto","Flexiones en la mesa: tu máximo","Plancha: tu máximo de tiempo","Anota tus números y compáralos dentro de un mes"]
 ]},
 {id:"empuje-brazos",name:"Empuje y brazos",level:"Intermedio",minutes:"15 min",goal:"Ganar fuerza en pecho, hombros y brazos.",days:[
  ["Flexiones (o con rodillas): 4 de 6","Fondos en una silla estable: 3 de 6","Plancha: 3 de 30 segundos"],
  ["Flexiones: 4 de 8","Flexiones en pica (cadera arriba): 3 de 5","Superman tumbado: 3 de 10"],
  ["Descanso activo: camina 15 minutos","Movilidad de hombros y muñecas 5 minutos"],
  ["Flexiones: 5 de 8","Fondos en silla: 3 de 8","Plancha lateral: 2 de 20 segundos por lado"],
  ["Flexiones con manos juntas: 3 de 6","Flexiones en pica: 3 de 6","Plancha: 3 de 40 segundos"],
  ["Descanso activo: camina 15 minutos","Estiramientos de pecho y brazos 5 minutos"],
  ["Prueba final: tu máximo de flexiones seguidas","Fondos en silla: tu máximo","Plancha: tu máximo de tiempo","Anota tus números"]
 ]},
 {id:"core-equilibrio",name:"Core y equilibrio",level:"Todos los niveles",minutes:"10 min",goal:"Abdomen fuerte, espalda sana y mejor equilibrio.",days:[
  ["Plancha: 3 de 20 segundos","Bicho muerto (dead bug): 3 de 8 por lado","Equilibrio sobre una pierna: 3 de 20 segundos por pierna"],
  ["Plancha lateral: 2 de 15 segundos por lado","Superman tumbado: 3 de 10","Puente de glúteos: 3 de 12"],
  ["Descanso activo: camina 10 minutos","Respiración lenta 4 y 6 durante 2 minutos"],
  ["Plancha: 3 de 30 segundos","Bicho muerto: 3 de 10 por lado","Equilibrio sobre una pierna con ojos cerrados: 3 de 15 segundos"],
  ["Escaladores lentos: 3 de 10 por pierna","Plancha lateral: 2 de 25 segundos por lado","Puente a una pierna: 2 de 8 por lado"],
  ["Descanso activo: camina 15 minutos","Estiramientos suaves 5 minutos"],
  ["Prueba final: plancha máxima","Equilibrio sobre una pierna: tu máximo","Anota tus números"]
 ]}
]);
const ID_OK=new Set(challenges.map(c=>c.id));
const DATE=/^\d{4}-\d{2}-\d{2}$/;
// Solo fechas reales del calendario (evita que «2026-99-99» cuente como día hecho).
const realDate=x=>{if(typeof x!=="string"||!DATE.test(x))return false;const [y,m,d]=x.split("-").map(Number),t=new Date(Date.UTC(y,m-1,d));return t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d;};
export function dayKey(date){const d=date instanceof Date?date:new Date(date);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function daysBetween(a,b){const [y1,m1,d1]=a.split("-").map(Number),[y2,m2,d2]=b.split("-").map(Number);return Math.round((Date.UTC(y2,m2-1,d2)-Date.UTC(y1,m1-1,d1))/86400000);}
export function storageKey(uid){return "gyste-retos-v1:"+uid;}
// Lee y limpia lo guardado: cualquier dato extraño se descarta sin romper la pantalla.
export function cleanRecord(raw){
 let r=raw;if(typeof r==="string"){try{r=JSON.parse(r);}catch{r=null;}}
 const out={active:null,runs:{},medals:{}};if(!r||typeof r!=="object")return out;
 if(ID_OK.has(r.active))out.active=r.active;
 for(const id of ID_OK){
  const run=r.runs?.[id];
  if(run&&Array.isArray(run.done)){const done=[...new Set(run.done.filter(realDate))].sort().slice(0,7);out.runs[id]={done};}
  if(realDate(r.medals?.[id]))out.medals[id]=r.medals[id];
 }
 return out;
}
export function progress(record,id,today){
 const done=record.runs[id]?.done||[],last=done[done.length-1]||null;
 const doneToday=!!last&&daysBetween(last,today)<=0;// también si el reloj del teléfono retrocede
 let streak=0;
 if(last&&daysBetween(last,today)<=1){streak=1;for(let i=done.length-1;i>0&&daysBetween(done[i-1],done[i])===1;i--)streak++;}
 return {done:done.length,day:Math.min(7,done.length+(doneToday||done.length>=7?0:1)),doneToday,completed:done.length>=7,streak,missed:!!last&&!doneToday&&daysBetween(last,today)>1};
}
export function markDone(record,id,today){
 const r=cleanRecord(record),p=progress(r,id,today);
 if(!ID_OK.has(id)||p.doneToday||p.completed)return {record:r,changed:false};
 const done=[...(r.runs[id]?.done||[]),today];r.runs[id]={done};r.active=id;
 if(done.length>=7)r.medals[id]=today;
 return {record:r,changed:true};
}
export function startChallenge(record,id){const r=cleanRecord(record);if(!ID_OK.has(id))return r;r.active=id;if(r.runs[id]?.done?.length>=7)r.runs[id]={done:[]};else r.runs[id]??={done:[]};return r;}
// r160 · Reel del reto: texto y tarjeta para el editor de reels (se pueden cambiar antes de publicar).
export function reelPreset(c,p){
 if(!c||!p||(!p.doneToday&&!p.completed))return null;
 const text=p.completed?"🏅 ¡Reto «"+c.name+"» completado! 7 de 7 días. ¿Te animas conmigo? #calistenia #GYSTE"
  :"Día "+p.done+" de 7 · Reto «"+c.name+"» 💪 ¡Sigo sin fallar!"+(p.streak>1?" 🔥 "+p.streak+" días seguidos.":"")+" #calistenia #GYSTE";
 return {text,template:"calistenia",badge:{title:c.name,day:p.completed?7:p.done,total:7,completed:!!p.completed}};
}
export function shareText(c){return "🏅 He completado el reto de calistenia «"+c.name+"» de 7 días en GYSTE. ¿Te animas a hacerlo conmigo? #calistenia #GYSTE";}

const el=(d,tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
export function mountChallenges(host,{uid,storage=globalThis.localStorage,now=()=>new Date(),openTechnique=null,share=null,makeReel=null}={}){
 if(!host?.isConnected||!uid)return null;
 const d=host.ownerDocument,key=storageKey(uid);
 const read=()=>{try{return cleanRecord(storage.getItem(key));}catch{return cleanRecord(null);}};
 const write=r=>{try{storage.setItem(key,JSON.stringify(r));return true;}catch{return false;}};
 const section=el(d,"section","panel gyste-retos");section.setAttribute("aria-labelledby","gyste-retos-title");
 let note="";
 function render(){
  const r=read(),today=dayKey(now()),c=challenges.find(x=>x.id===r.active);
  section.replaceChildren();
  const head=el(d,"div","gyste-retos-head");const h=el(d,"h2",null,"💪 Retos de calistenia");h.id="gyste-retos-title";head.append(h,el(d,"span","gyste-retos-tag","7 días"));
  section.append(head);
  const medals=challenges.filter(x=>r.medals[x.id]);
  if(!c){
   section.append(el(d,"p","muted","Elige un reto, haz unos minutos al día y gana tu medalla. Tu progreso se guarda solo en este teléfono."));
   const list=el(d,"div","gyste-retos-list");
   for(const x of challenges){
    const card=el(d,"article","gyste-reto-option");
    card.append(el(d,"strong",null,x.name),el(d,"small",null,x.level+" · "+x.minutes+" al día"+(r.medals[x.id]?" · 🏅 completado":"")),el(d,"p",null,x.goal));
    const go=el(d,"button","primary","Empezar");go.type="button";go.dataset.retoStart=x.id;go.setAttribute("aria-label","Empezar el reto "+x.name);
    go.onclick=()=>{note="";write(startChallenge(read(),x.id));render();section.querySelector(".gyste-reto-done")?.focus({preventScroll:true});};
    card.append(go);list.append(card);
   }
   section.append(list);
  }else{
   const p=progress(r,c.id,today);
   section.append(el(d,"p","gyste-reto-name",c.name+" · "+c.level));
   const dots=el(d,"ol","gyste-reto-dots");dots.setAttribute("aria-label","Progreso: "+p.done+" de 7 días");
   for(let i=0;i<7;i++){const li=el(d,"li",i<p.done?"is-done":i===p.done&&!p.completed?"is-today":"",String(i+1));li.setAttribute("aria-hidden","true");dots.append(li);}
   section.append(dots);
   if(p.completed){
    const win=el(d,"div","gyste-reto-medal");win.append(el(d,"span","gyste-reto-medal-icon","🏅"),el(d,"strong",null,"¡Reto completado!"),el(d,"p",null,"Terminaste los 7 días de «"+c.name+"». Repite la prueba final dentro de un mes para ver cuánto has mejorado."));
    section.append(win);
    const row=el(d,"div","gyste-reto-actions");
    if(share){const s=el(d,"button","primary","Compartir mi logro");s.type="button";s.dataset.retoShare="";s.onclick=()=>{note=share(shareText(c))?"Texto preparado en «¿Qué quieres compartir hoy?». Revísalo y publícalo si quieres.":"Abre Inicio para compartir tu logro.";render();};row.append(s);}
    if(makeReel){const v=el(d,"button","primary","🎬 Crear reel de mi medalla");v.type="button";v.dataset.retoReel="";v.onclick=()=>makeReel(reelPreset(c,p));row.append(v);}
    const other=el(d,"button","secondary","Hacer otro reto");other.type="button";other.onclick=()=>{const x=read();x.active=null;note="";write(x);render();};row.append(other);
    section.append(row);
   }else{
    const status=p.doneToday?"Día "+p.done+" hecho. Vuelve mañana para el día "+(p.done+1)+".":"Hoy toca el día "+p.day+" de 7";
    section.append(el(d,"p","gyste-reto-status",status));
    if(p.streak>1)section.append(el(d,"p","gyste-reto-streak","🔥 Racha: "+p.streak+" días seguidos"));
    if(p.missed)section.append(el(d,"p","muted","No pasa nada si fallaste algún día: sigue donde lo dejaste."));
    const idx=p.doneToday?Math.min(6,p.done):p.done,list=el(d,"ul","gyste-reto-exercises");list.setAttribute("aria-label",(p.doneToday?"Mañana, día ":"Ejercicios del día ")+(idx+1));
    for(const t of c.days[idx])list.append(el(d,"li",null,t));
    if(p.doneToday&&p.done<7)section.append(el(d,"small","muted gyste-reto-next","Así será mañana:"));
    section.append(list);
    const row=el(d,"div","gyste-reto-actions");
    const done=el(d,"button","primary gyste-reto-done",p.doneToday?"✅ Día "+p.done+" completado":"✅ He terminado el día "+p.day);done.type="button";done.disabled=p.doneToday;
    done.onclick=()=>{const res=markDone(read(),c.id,dayKey(now()));if(!res.changed){render();return;}note=write(res.record)?(res.record.medals[c.id]===dayKey(now())?"":"¡Bien hecho! Día guardado en este teléfono."):"No se pudo guardar. Libera espacio en el navegador.";render();};
    row.append(done);
    if(makeReel&&p.doneToday){const v=el(d,"button","primary","🎬 Crear mi reel del día");v.type="button";v.dataset.retoReel="";v.onclick=()=>makeReel(reelPreset(c,p));row.append(v);}
    if(openTechnique){const t=el(d,"button","secondary","🎥 Ver técnica de sentadilla");t.type="button";t.onclick=()=>openTechnique();row.append(t);}
    section.append(row);
    const change=el(d,"button","text-link","Cambiar de reto");change.type="button";change.onclick=()=>{const x=read();x.active=null;note="Tu progreso en «"+c.name+"» se conserva.";write(x);render();};
    section.append(change);
   }
  }
  if(medals.length){const m=el(d,"p","gyste-reto-medals","Tus medallas: "+medals.map(x=>"🏅 "+x.name).join(" · "));section.append(m);}
  const live=el(d,"p","gyste-reto-note",note);live.setAttribute("role","status");section.append(live);
  section.append(el(d,"small","muted gyste-reto-safety","Si sientes dolor o mareo, para. Si tienes una lesión o problema de salud, consulta antes con un profesional."));
 }
 host.replaceChildren(section);render();
 return {render,dispose(){host.replaceChildren();}};
}
