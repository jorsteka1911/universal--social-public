// GYSTE · Para Ti y Mi Círculo (r156) · Tu algoritmo (r169).
// Ordena la página del feed con señales de retención (comentarios, reacciones, novedad y el
// tiempo que TÚ te detienes en cada persona o tema). El tiempo visto se guarda solo en este
// teléfono (localStorage); no se envía a ningún servidor ni a la base de datos.
const WORD=/[\p{L}\p{N}]+/gu;
const STOP=new Set("para como esta este estos estas pero porque cuando donde desde hasta sobre entre todo todos todas mucho muchas tambien solo mas muy hace hacer tiene tengo nuestro nuestra vuestro ellos ellas aqui alli hola gracias".split(" "));
export function words(text,limit=8){
 const out=[];for(const w of String(text??"").slice(0,2000).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().match(WORD)||[]){
  if(w.length<4||STOP.has(w)||/^\d+$/.test(w)||out.includes(w))continue;out.push(w);if(out.length>=limit)break;
 }
 return out;
}
export function storageKey(uid){return "gyste-para-ti-v1:"+uid;}
const MAX_AUTHORS=200,MAX_WORDS=300,MAX_MS=600000;
export function cleanDwell(raw){
 let r=raw;if(typeof r==="string"){try{r=JSON.parse(r);}catch{r=null;}}
 const out={authors:{},words:{}};if(!r||typeof r!=="object")return out;
 const take=(src,max,keyOk)=>Object.entries(src&&typeof src==="object"?src:{}).filter(([k,v])=>keyOk(k)&&Number.isFinite(v)&&v>0).map(([k,v])=>[k,Math.min(MAX_MS,Math.round(v))]).sort((a,b)=>b[1]-a[1]).slice(0,max);
 out.authors=Object.fromEntries(take(r.authors,MAX_AUTHORS,k=>/^[0-9a-f-]{8,40}$/i.test(k)));
 out.words=Object.fromEntries(take(r.words,MAX_WORDS,k=>/^[\p{L}\p{N}]{4,30}$/u.test(k)));
 return out;
}
// Suma el tiempo visto; lo antiguo pierde peso poco a poco para que el orden siga tus gustos de ahora.
export function addDwell(store,post,ms){
 const s=cleanDwell(store),t=Math.max(0,Math.min(60000,Number(ms)||0));if(!t||!post?.user_id)return s;
 const decay=x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,v*0.995]));
 s.authors=decay(s.authors);s.words=decay(s.words);
 s.authors[post.user_id]=(s.authors[post.user_id]||0)+t;
 for(const w of words(post.content))s.words[w]=(s.words[w]||0)+t/2;
 return cleanDwell(s);
}
// ── r169 · Tu algoritmo: señales fuertes y preferencias, solo en este teléfono ──
// Compartir, enviar, guardar, comentar y mirar un vídeo dicen más que un «me gusta».
// «Me interesa» sube a esa persona y a ese tema; «No me interesa» oculta la publicación
// y baja a esa persona y a ese tema. Nada de esto se envía a un servidor.
export function tasteKey(uid){return "gyste-tu-algoritmo-v1:"+uid;}
export const SIGNAL_POINTS={send:3,repost:3,save:2.5,comment:2,watch:1};
const ID_OK=k=>/^[0-9a-f-]{8,40}$/i.test(k),WORD_OK=k=>/^[\p{L}\p{N}]{4,30}$/u.test(k),POST_OK=k=>/^[\w-]{1,64}$/.test(k);
const MAX_SIG=200,MAX_PREF=100,MAX_HIDDEN=300,MAX_POINTS=500;
function takeMap(src,max,ok,cap=MAX_POINTS){return Object.fromEntries(Object.entries(src&&typeof src==="object"&&!Array.isArray(src)?src:{}).filter(([k,v])=>ok(k)&&Number.isFinite(v)&&v>0).map(([k,v])=>[k,Math.min(cap,Math.round(v*100)/100)]).sort((a,b)=>b[1]-a[1]).slice(0,max));}
export function cleanTaste(raw){
 let r=raw;if(typeof r==="string"){try{r=JSON.parse(r);}catch{r=null;}}
 if(!r||typeof r!=="object")r={};
 const g=(o,k)=>o&&typeof o==="object"?o[k]:null;
 return {
  sig:{authors:takeMap(g(r.sig,"authors"),MAX_SIG,ID_OK),words:takeMap(g(r.sig,"words"),MAX_SIG,WORD_OK)},
  yes:{authors:takeMap(g(r.yes,"authors"),MAX_PREF,ID_OK,9e15),words:takeMap(g(r.yes,"words"),MAX_PREF,WORD_OK,9e15)},
  no:{authors:takeMap(g(r.no,"authors"),MAX_PREF,ID_OK,9e15),words:takeMap(g(r.no,"words"),MAX_PREF,WORD_OK,9e15),posts:takeMap(g(r.no,"posts"),MAX_HIDDEN,POST_OK,9e15)}
 };
}
// kind: send | repost | save | comment | watch (amount = segundos vistos, máx. 60 por vez).
export function addSignal(store,post,kind,amount=1){
 const s=cleanTaste(store),base=SIGNAL_POINTS[kind];if(!base||!post?.user_id||!ID_OK(String(post.user_id)))return s;
 const pts=kind==="watch"?Math.min(3,Math.max(0,Number(amount)||0)/10):base;if(!pts)return s;
 const decay=x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,v*0.99]));
 s.sig.authors=decay(s.sig.authors);s.sig.words=decay(s.sig.words);
 s.sig.authors[post.user_id]=(s.sig.authors[post.user_id]||0)+pts;
 for(const w of words(post.content,5))s.sig.words[w]=(s.sig.words[w]||0)+pts/2;
 return cleanTaste(s);
}
export function markInterest(store,post,interested,now=Date.now()){
 const s=cleanTaste(store);if(!post)return s;
 const uid=post.user_id&&ID_OK(String(post.user_id))?String(post.user_id):"",ws=words(post.content,3);
 const [on,off]=interested?[s.yes,s.no]:[s.no,s.yes];
 if(uid){on.authors[uid]=now;delete off.authors[uid];}
 for(const w of ws){on.words[w]=now;delete off.words[w];}
 if(post.id&&POST_OK(String(post.id))){if(interested)delete s.no.posts[post.id];else s.no.posts[post.id]=now;}
 return cleanTaste(s);
}
export function undoNotInterested(store,post){
 const s=cleanTaste(store);if(!post)return s;
 if(post.id)delete s.no.posts[post.id];
 if(post.user_id)delete s.no.authors[post.user_id];
 for(const w of words(post.content,3))delete s.no.words[w];
 return cleanTaste(s);
}
export function isHidden(store,post){const s=cleanTaste(store);return !!(post?.id&&s.no.posts[post.id]);}
// group: sig | yes | no · kind: authors | words | posts
export function forget(store,group,kind,key){
 const s=cleanTaste(store);if(s[group]?.[kind])delete s[group][kind][key];
 return cleanTaste(s);
}
// Resumen para el panel «Tu algoritmo»: lo que más pesa (tiempo visto + señales + «Me interesa»).
export function tasteSummary(taste,dwell,limit=6){
 const t=cleanTaste(taste),d=cleanDwell(dwell);
 const mix=(sig,dw,yes,no)=>{const m=new Map();const dmax=Math.max(1,...Object.values(dw));
  for(const [k,v] of Object.entries(dw))m.set(k,(m.get(k)||0)+3*v/dmax);
  for(const [k,v] of Object.entries(sig))m.set(k,(m.get(k)||0)+Math.min(6,v));
  for(const k of Object.keys(yes))m.set(k,(m.get(k)||0)+5);
  for(const k of Object.keys(no))m.delete(k);
  return [...m].filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,limit).map(([key,score])=>({key,score:Math.round(score*10)/10,liked:key in yes}));};
 return {people:mix(t.sig.authors,d.authors,t.yes.authors,t.no.authors),topics:mix(t.sig.words,d.words,t.yes.words,t.no.words),
  notPeople:Object.keys(t.no.authors),notTopics:Object.keys(t.no.words),hidden:Object.keys(t.no.posts).length};
}
// Quita a una persona o un tema de todo (tiempo visto, señales y preferencias).
export function forgetEverywhere(taste,dwell,kind,key){
 const t=cleanTaste(taste),d=cleanDwell(dwell);
 for(const g of ["sig","yes","no"])if(t[g][kind])delete t[g][kind][key];
 if(d[kind])delete d[kind][key];
 return {taste:cleanTaste(t),dwell:cleanDwell(d)};
}
export function mutualIds(following,followers){const back=new Set(followers||[]);return [...new Set(following||[])].filter(id=>back.has(id));}
const sat=(v,k)=>{const n=Math.max(0,Number(v)||0);return n/(n+k);};
// ranked: [{post,reason,discovery?}] en el orden de rankGystePage. Devuelve el mismo formato, reordenado.
export function scorePage(ranked,{comments=new Map(),reactions=new Map(),dwell=null,taste=null,now=Date.now(),userId=null}={}){
 const n=ranked.length;if(n<2)return ranked.slice();
 const d=cleanDwell(dwell),authorMax=Math.max(1,...Object.values(d.authors)),wordMax=Math.max(1,...Object.values(d.words));
 const t=cleanTaste(taste),sigAuthorMax=Math.max(3,...Object.values(t.sig.authors)),sigWordMax=Math.max(3,...Object.values(t.sig.words));
 const scored=ranked.map((x,i)=>{
  const p=x.post,c=comments.get(p.id)||0,r=reactions.has(p.id)?reactions.get(p.id):Number(p.likes)||0;
  // r169: los comentarios pesan más que las reacciones («me gusta» es la señal más débil).
  const engagement=0.75*sat(c,4)+0.25*sat(r,8);
  const ageH=Math.max(0,(now-new Date(p.created_at).getTime())/3600000);
  const fresh=Number.isFinite(ageH)?Math.exp(-ageH/72):0;
  const author=p.user_id&&p.user_id!==userId?(d.authors[p.user_id]||0)/authorMax:0;
  const ws=words(p.content),topic=ws.length?Math.max(0,...ws.map(w=>(d.words[w]||0)/wordMax)):0;
  const base=1-i/n,mine=p.user_id&&p.user_id!==userId;
  const act=Math.max(mine?(t.sig.authors[p.user_id]||0)/sigAuthorMax:0,ws.length?Math.max(0,...ws.map(w=>(t.sig.words[w]||0)/sigWordMax))*0.7:0);
  const likedAuthor=mine&&t.yes.authors[p.user_id]!==undefined,likedTopic=ws.some(w=>t.yes.words[w]!==undefined);
  const notAuthor=mine&&t.no.authors[p.user_id]!==undefined,notTopic=ws.some(w=>t.no.words[w]!==undefined);
  const score=base*0.9+engagement*0.8+fresh*0.35+author*0.6+topic*0.35+act*0.7+(likedAuthor?0.6:likedTopic?0.35:0)-(notAuthor?1.2:0)-(notTopic?0.6:0)-(t.no.posts[p.id]!==undefined?5:0);
  let reason=x.reason;
  if(!x.discovery){
   if(likedAuthor)reason="Marcaste «Me interesa» en publicaciones de esta persona.";
   else if(likedTopic)reason="Marcaste «Me interesa» en este tema.";
   else if(act>=0.5&&act*0.7>=engagement*0.8)reason="Sueles compartir, guardar o comentar publicaciones así.";
   else if(author>=0.5&&author*0.6>=engagement*0.8)reason="Sueles detenerte en las publicaciones de esta persona.";
   else if(engagement>=0.4)reason=c>=3?"Muchas personas la están comentando.":"Está recibiendo muchas reacciones.";
   else if(topic>=0.5)reason="Trata un tema en el que sueles detenerte.";
  }
  return {...x,reason,i,score};
 });
 // Las publicaciones de descubrimiento se quedan en su sitio; el resto se ordena evitando
 // dos seguidas de la misma persona cuando hay alternativa.
 const fixed=new Map(scored.filter(x=>x.discovery).map(x=>[x.i,x])),rest=scored.filter(x=>!x.discovery).sort((a,b)=>b.score-a.score||a.i-b.i);
 const out=[];
 for(let pos=0;pos<n;pos++){
  if(fixed.has(pos)){out.push(fixed.get(pos));continue;}
  const prev=out[out.length-1]?.post?.user_id;
  let k=rest.findIndex(x=>x.post.user_id!==prev);if(k<0)k=0;
  out.push(rest.splice(k,1)[0]);
 }
 return out.filter(Boolean).map(({i,score,...x})=>x);
}
// Mide cuánto tiempo está visible cada publicación del feed (al menos 60 % en pantalla).
export function trackFeedDwell(root,{posts,load,save,minMs=1200}={}){
 if(!root||typeof IntersectionObserver!=="function")return ()=>{};
 const byId=new Map((posts||[]).map(p=>[p.id,p])),since=new Map();let pending=new Map();
 const idOf=el=>el.querySelector("[data-comments]")?.dataset.comments||"";
 const flush=()=>{
  const now=performance.now();
  for(const [id,t] of since){pending.set(id,(pending.get(id)||0)+(now-t));since.set(id,now);}
  if(!pending.size)return;let store=cleanDwell(load());
  for(const [id,ms] of pending){const p=byId.get(id);if(p&&ms>=minMs)store=addDwell(store,p,ms);}
  pending=new Map();save(store);
 };
 const io=new IntersectionObserver(entries=>{
  const now=performance.now();
  for(const e of entries){const id=idOf(e.target);if(!id)continue;
   if(e.isIntersecting&&e.intersectionRatio>=0.6&&document.visibilityState==="visible"){if(!since.has(id))since.set(id,now);}
   else if(since.has(id)){pending.set(id,(pending.get(id)||0)+(now-since.get(id)));since.delete(id);}
  }
 },{threshold:[0,0.6]});
 root.querySelectorAll("article.post").forEach(el=>{if(idOf(el))io.observe(el);});
 const vis=()=>{if(document.visibilityState!=="visible"){flush();since.clear();}};
 document.addEventListener("visibilitychange",vis);addEventListener("pagehide",flush);
 const timer=setInterval(()=>{if(!root.isConnected){stop();return;}flush();},15000);
 function stop(){clearInterval(timer);flush();io.disconnect();document.removeEventListener("visibilitychange",vis);removeEventListener("pagehide",flush);since.clear();}
 return stop;
}
// r169 · Datos mínimos de una tarjeta del feed (id, autor y texto) para guardar señales.
export function postFromCard(card){
 if(!card?.querySelector)return null;
 const id=card.dataset?.postSource||card.dataset?.postCard||"",user_id=card.querySelector("[data-author-id]")?.dataset.authorId||"";
 return id||user_id?{id,user_id,content:(card.querySelector(".bodytext")?.textContent||"").slice(0,2000)}:null;
}
// r169 · Tiempo real de reproducción de los vídeos del feed (≥ 3 s cuenta como señal).
export function trackVideoWatch(root,onWatch,{minSec=3}={}){
 if(!root?.addEventListener||typeof onWatch!=="function")return ()=>{};
 const started=new WeakMap();
 const card=v=>v?.closest?.("article.post");
 const play=e=>{const v=e.target;if(v?.tagName==="VIDEO"&&card(v))started.set(v,performance.now());};
 const stopOne=e=>{const v=e.target;if(v?.tagName!=="VIDEO")return;const t=started.get(v);if(t===undefined)return;started.delete(v);
  const sec=Math.min(60,(performance.now()-t)/1000),c=card(v);if(c&&sec>=minSec){try{onWatch(c,sec);}catch{}}};
 root.addEventListener("play",play,true);root.addEventListener("pause",stopOne,true);root.addEventListener("ended",stopOne,true);
 return ()=>{root.removeEventListener("play",play,true);root.removeEventListener("pause",stopOne,true);root.removeEventListener("ended",stopOne,true);};
}
