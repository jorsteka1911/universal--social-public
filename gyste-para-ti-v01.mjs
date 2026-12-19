// GYSTE · Para Ti y Mi Círculo (r156).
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
export function mutualIds(following,followers){const back=new Set(followers||[]);return [...new Set(following||[])].filter(id=>back.has(id));}
const sat=(v,k)=>{const n=Math.max(0,Number(v)||0);return n/(n+k);};
// ranked: [{post,reason,discovery?}] en el orden de rankGystePage. Devuelve el mismo formato, reordenado.
export function scorePage(ranked,{comments=new Map(),reactions=new Map(),dwell=null,now=Date.now(),userId=null}={}){
 const n=ranked.length;if(n<2)return ranked.slice();
 const d=cleanDwell(dwell),authorMax=Math.max(1,...Object.values(d.authors)),wordMax=Math.max(1,...Object.values(d.words));
 const scored=ranked.map((x,i)=>{
  const p=x.post,c=comments.get(p.id)||0,r=reactions.has(p.id)?reactions.get(p.id):Number(p.likes)||0;
  const engagement=0.65*sat(c,4)+0.35*sat(r,8);
  const ageH=Math.max(0,(now-new Date(p.created_at).getTime())/3600000);
  const fresh=Number.isFinite(ageH)?Math.exp(-ageH/72):0;
  const author=p.user_id&&p.user_id!==userId?(d.authors[p.user_id]||0)/authorMax:0;
  const ws=words(p.content),topic=ws.length?Math.max(0,...ws.map(w=>(d.words[w]||0)/wordMax)):0;
  const base=1-i/n;
  const score=base*0.9+engagement*0.8+fresh*0.35+author*0.6+topic*0.35;
  let reason=x.reason;
  if(!x.discovery){
   if(author>=0.5&&author*0.6>=engagement*0.8)reason="Sueles detenerte en las publicaciones de esta persona.";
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
