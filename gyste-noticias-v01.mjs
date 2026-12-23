// GYSTE r215 · Noticias que se actualizan solas: Todo, Mundo, Caribe, Ciencia, Espacio, OVNI y Deportes.
// Solo titular + fuente + fecha + enlace al original. Los datos llegan de /api/noticias (fuentes con permiso de reutilización).
const el=(d,tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
export const TOPICS=[["todo","📰 Todo"],["ovni","🛸 OVNI"],["deportes","⚽ Deportes"],["mundo","🌍 Mundo"],["caribe","🌴 Caribe"],["ciencia","🔬 Ciencia"],["espacio","🔭 Espacio"]];
export const HOSTS=["es.globalvoices.org","www.agenciasinc.es","agenciasinc.es","ciencia.nasa.gov"];
// Enlaces sencillos a páginas oficiales, para los temas sin canal gratuito con permiso comprobado.
export const OFFICIAL={
 ovni:[["NASA · Fenómenos anómalos (inglés)","https://science.nasa.gov/uap/"],["AARO · Archivos oficiales de EE. UU. (inglés)","https://www.aaro.mil/UAP-Records"]],
 deportes:[["Juegos Olímpicos","https://www.olympics.com/es/"],["LALIGA","https://www.laliga.com/"],["Fútbol español · RFEF","https://rfef.es/"],["Béisbol · MLB","https://www.mlb.com/es"]]
};
export const NOTE={
 ovni:"OVNI significa «no identificado»: no es una prueba de vida extraterrestre. Aquí salen solas las noticias de nuestras fuentes que hablen del tema.",
 deportes:"Aquí salen solas las noticias de nuestras fuentes que hablen de deporte. Para resultados y partidos, abre las páginas oficiales."
};
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const RX={
 ovni:/\b(ovnis?|ufos?|uaps?|fanis?|extraterrestres?|alienigenas?|fenomenos? (?:aereos?|anomalos?) no identificados?|objetos? voladore?s? no identificados?|platillos? volantes?)\b/,
 deportes:/\b(deportes?|deportiv[oa]s?|deportistas?|futbol|futbolistas?|baloncesto|beisbol|tenis|tenistas?|ciclismo|ciclistas?|atletismo|atletas?|boxeo|boxeador(?:a|es|as)?|natacion|olimpic[oa]s?|olimpiadas?|paralimpic[oa]s?|copa mundial|maraton|voleibol|balonmano)\b/
};
export function clean(data,now=Date.now()){
 const seen=new Set(),out=[];
 for(const x of Array.isArray(data?.items)?data.items.slice(0,80):[]){
  let u;try{u=new URL(String(x?.url||""));}catch{continue;}
  const date=Date.parse(x.date),title=String(x.title||"").trim().slice(0,240);
  if(u.protocol!=="https:"||!HOSTS.includes(u.hostname)||u.username||u.port||!title||!Number.isFinite(date)||date>now+864e5||seen.has(u.href))continue;
  seen.add(u.href);out.push({title,url:u.href,date,author:String(x.author||"").slice(0,120),topic:String(x.topic||""),source:String(x.source||"").slice(0,60),license:String(x.license||"").slice(0,40)});
 }
 return out.sort((a,b)=>b.date-a.date);
}
export function pick(items,topic){
 if(topic==="todo")return mix(items);
 if(RX[topic])return items.filter(x=>RX[topic].test(norm(x.title)));
 return items.filter(x=>x.topic===topic);
}
// En «Todo» se alternan los temas para que una sola fuente no lo ocupe entero.
export function mix(items){
 const by=new Map();for(const x of items){if(!by.has(x.topic))by.set(x.topic,[]);by.get(x.topic).push(x);}
 const out=[];for(let i=0;out.length<items.length;i++)for(const l of by.values())if(l[i])out.push(l[i]);
 return out;
}
export function when(date,now=Date.now()){
 const h=Math.floor((now-date)/36e5);
 if(h<1)return "hace menos de una hora";if(h<24)return `hace ${h} h`;
 const days=Math.floor(h/24);return days===1?"ayer":days<7?`hace ${days} días`:new Date(date).toLocaleDateString("es-ES",{day:"numeric",month:"short",year:"numeric"});
}
export const STYLE=`.gyste-noticias h2{margin:0}.gyste-news-tabs{display:flex;gap:6px;overflow-x:auto;padding:8px 0;scrollbar-width:none}
.gyste-news-tabs button{flex:0 0 auto;border-radius:20px;white-space:nowrap}.gyste-news-tabs button[aria-pressed=true]{border-color:#5de1c3;color:#a6f2df}
.gyste-news-item{display:block;padding:10px 0;border-top:1px solid var(--line,#2a4050);color:inherit;text-decoration:none}
.gyste-news-item strong{display:block;overflow-wrap:anywhere;line-height:1.35}.gyste-news-item small{display:block;margin-top:4px}
.gyste-news-links{display:flex;gap:6px 14px;flex-wrap:wrap;margin:8px 0}.gyste-news-links a{padding:6px 0}`;
// Si no hay respuesta, se enseñan los últimos titulares guardados en este teléfono (máximo 7 días) o, si no hay, las portadas de las fuentes.
export const SAVED_KEY="gyste-noticias-v1",HOME_LINKS=[["Global Voices · Mundo","https://es.globalvoices.org/"],["Agencia SINC · Ciencia","https://www.agenciasinc.es/"],["NASA · Espacio","https://ciencia.nasa.gov/"]];
export function readSaved(storage,now=Date.now()){try{const x=JSON.parse(storage.getItem(SAVED_KEY)),items=clean(x,now);return items.length&&now-x.updated<7*864e5&&x.updated<=now+6e4?{items,updated:x.updated}:null;}catch{return null;}}
export function save(storage,state){try{storage.setItem(SAVED_KEY,JSON.stringify({updated:state.updated,items:state.items.slice(0,40).map(x=>({...x,date:new Date(x.date).toISOString()}))}));}catch{}}
export const SHOW=3,STEP=8;
let memory=null;
export async function load(fetchImpl=globalThis.fetch,now=Date.now()){
 if(memory&&now-memory.at<3e5)return memory;
 const r=await fetchImpl("/api/noticias",{credentials:"same-origin",signal:AbortSignal.timeout(15000)});if(!r.ok){let why="";try{why=((await r.json()).sources||[]).filter(x=>!x.ok).map(x=>String(x.id).slice(0,12)+" "+String(x.reason||"").slice(0,40)).join(", ");}catch{}throw Object.assign(Error("news"),{code:"N"+r.status+(why?" · "+why:"")});}
 if(!/json/i.test(r.headers?.get?.("content-type")||"json"))throw Object.assign(Error("news"),{code:"N-ACCESO"});
 const data=await r.json(),items=clean(data,now);if(!items.length)throw Object.assign(Error("empty"),{code:"N-VACIO"});
 return memory={at:now,items,updated:Date.parse(data.updated)||now};
}
export function resetMemory(){memory=null;}
export function mount(host,{fetchImpl=globalThis.fetch,storage,topic:start0="todo",only=false}={}){
 const d=host.ownerDocument;if(storage===undefined)try{storage=globalThis.localStorage;}catch{}
 if(!d.getElementById("gyste-noticias-style")){const s=d.createElement("style");s.id="gyste-noticias-style";s.textContent=STYLE;d.head.appendChild(s);}
 const box=el(d,"section","panel gyste-noticias");box.setAttribute("aria-label","Noticias");
 const tabs=el(d,"div","gyste-news-tabs"),list=el(d,"div"),foot=el(d,"p","muted");let topic=TOPICS.some(([k])=>k===start0)?start0:"todo",shown=only?STEP:SHOW,state=null,old=false;
 list.setAttribute("aria-live","polite");foot.style.fontSize="12px";
 const more=el(d,"button","secondary full","Ver más noticias");more.type="button";more.hidden=true;more.onclick=()=>{shown+=STEP;draw();};
 const link=(cls,href)=>{const a=el(d,"a",cls);a.href=href;a.target="_blank";a.rel="noopener noreferrer";return a;};
 for(const [id,label] of TOPICS){const b=el(d,"button","secondary",label);b.type="button";b.dataset.news=id;b.onclick=()=>{topic=id;shown=SHOW;draw();};tabs.append(b);}
 function draw(){
  for(const b of tabs.children)b.setAttribute("aria-pressed",String(b.dataset.news===topic));
  if(!state)return;
  const all=pick(state.items,topic),nodes=[];
  if(NOTE[topic])nodes.push(el(d,"p","muted",NOTE[topic]));
  for(const x of all.slice(0,shown)){const a=link("gyste-news-item",x.url);a.append(el(d,"strong",null,x.title),el(d,"small","muted",[x.source,x.author&&x.author!==x.source?x.author:"",when(x.date),x.license].filter(Boolean).join(" · ")+" ↗"));nodes.push(a);}
  if(!all.length)nodes.push(el(d,"p",null,"Ahora mismo no hay titulares recientes de este tema."));
  if(OFFICIAL[topic]){const w=el(d,"div","gyste-news-links");for(const [t,u] of OFFICIAL[topic]){const a=link("",u);a.textContent=t+" ↗";w.append(a);}nodes.push(w);}
  list.replaceChildren(...nodes);more.hidden=all.length<=shown;
  foot.textContent=(old?"Sin conexión con las fuentes: titulares guardados ":"Actualizado ")+when(state.updated)+". Al tocar un titular se abre la página original. Las fuentes no patrocinan ni avalan GYSTE.";
 }
 async function start(){
  list.replaceChildren(el(d,"p","muted","Cargando noticias…"));
  try{state=await load(fetchImpl);old=false;save(storage,state);if(box.isConnected)draw();}
  catch(e){if(!box.isConnected)return;state=readSaved(storage);if(state){old=true;draw();return;}const b=el(d,"button","secondary","Reintentar");b.type="button";b.onclick=start;const w=el(d,"div","gyste-news-links");for(const [t,u] of HOME_LINKS){const a=link("",u);a.textContent=t+" ↗";w.append(a);}list.replaceChildren(el(d,"p","muted","No se pudieron cargar los titulares. Puedes leerlos en la página de cada fuente:"),w,b,el(d,"small","muted","Código: "+(e?.code||(e?.name==="TimeoutError"?"N-TIEMPO":"N-RED"))));}
 }
 tabs.hidden=only;if(only)tabs.style.display="none";box.append(el(d,"h2",null,only?TOPICS.find(([k])=>k===topic)[1]:"📰 Noticias"),tabs,list,more,foot);host.replaceChildren(box);draw();void start();return box;
}
