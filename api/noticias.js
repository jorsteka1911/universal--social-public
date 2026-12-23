// GYSTE r215 · Noticias que se actualizan solas.
// Fuentes FIJAS con permiso de reutilización comprobado (ver docs/r215-noticias.md).
// Solo devuelve titular, fecha, autor, fuente, licencia y enlace: nunca el artículo, el resumen ni las fotos.
// No recibe parámetros, no reenvía datos de usuarios y no usa claves ni servicios de pago.
const SOURCES=[
 {id:"caribe",topic:"caribe",name:"Global Voices",license:"CC BY 3.0",home:"https://es.globalvoices.org/",feed:"https://es.globalvoices.org/category/world/caribbean/feed/",hosts:["es.globalvoices.org"]},
 {id:"mundo",topic:"mundo",name:"Global Voices",license:"CC BY 3.0",home:"https://es.globalvoices.org/",feed:"https://es.globalvoices.org/feed/",hosts:["es.globalvoices.org"]},
 {id:"ciencia",topic:"ciencia",name:"Agencia SINC",license:"CC BY 4.0",home:"https://www.agenciasinc.es/",feed:"https://www.agenciasinc.es/feed/Noticias",hosts:["www.agenciasinc.es","agenciasinc.es"]},
 {id:"espacio",topic:"espacio",name:"NASA Ciencia",license:"Contenido de la NASA",home:"https://ciencia.nasa.gov/",feed:"https://ciencia.nasa.gov/feed/",hosts:["ciencia.nasa.gov"]}
];
const MAX_ITEMS=12,MAX_BYTES=4_000_000,MAX_ITEM_CHARS=1_500_000,TIMEOUT=8000,DAY=86400000,MAX_AGE=120*DAY;
const ENT={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",laquo:"«",raquo:"»",hellip:"…",ndash:"–",mdash:"—",lsquo:"‘",rsquo:"’",ldquo:"“",rdquo:"”"};
function decode(s){
 return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,(m,e)=>{
  if(e[0]!=="#")return ENT[e.toLowerCase()]??m;
  const n=/^#x/i.test(e)?parseInt(e.slice(2),16):parseInt(e.slice(1),10);
  return n>=32&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):"";
 });
}
function field(item,tag){
 const m=item.match(new RegExp("<"+tag+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+tag+">","i"));if(!m)return "";
 const cd=m[1].match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
 return decode(cd?cd[1]:m[1]).replace(/<[^>]*>/g," ").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g," ").replace(/\s+/g," ").trim();
}
function parseItem(raw,src,now=Date.now()){
 const title=field(raw,"title").slice(0,240),link=field(raw,"link"),date=Date.parse(field(raw,"pubDate"));
 if(!title||!link||!Number.isFinite(date)||date>now+DAY||date<now-MAX_AGE)return null;
 let url;try{url=new URL(link,src.home);}catch{return null;}
 if(url.protocol==="http:")url.protocol="https:";
 if(url.protocol!=="https:"||!src.hosts.includes(url.hostname)||url.username||url.password||url.port)return null;
 const author=(field(raw,"dc:creator")||field(raw,"author")).slice(0,120);
 return {title,url:url.href,date:new Date(date).toISOString(),author:/@/.test(author)?"":author,topic:src.topic,source:src.name,license:src.license};
}
// Lee el canal por partes y corta en cuanto tiene bastantes titulares (el de SINC pesa más de 3 MB).
async function readFeed(src,fetchImpl=globalThis.fetch,now=Date.now()){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),TIMEOUT);let reader;
 try{
  const r=await fetchImpl(src.feed,{redirect:"error",signal:ctl.signal,headers:{Accept:"application/rss+xml, application/xml, text/xml","User-Agent":"GYSTE-Noticias/1.0 (+https://gyste-app.vercel.app/)"}});
  if(!r.ok||!r.body)throw Error("upstream "+r.status);
  reader=r.body.getReader();const dec=new TextDecoder("utf-8"),items=[];let buf="",bytes=0,head=false,seen=0;
  while(seen<MAX_ITEMS){
   const {value,done}=await reader.read();
   if(value){bytes+=value.byteLength;buf+=dec.decode(value,{stream:true});}
   if(!head&&(buf.length>2000||done||/<item[\s>]/i.test(buf))){const h=buf.slice(0,4000);if(!/<rss\b/i.test(h)||/<!DOCTYPE|<!ENTITY/i.test(h))throw Error("invalid feed");head=true;}
   for(let end;seen<MAX_ITEMS&&(end=buf.indexOf("</item>"))>=0;){
    const start=buf.search(/<item[\s>]/i);const raw=start>=0&&start<end?buf.slice(start,end):"";buf=buf.slice(end+7);
    seen++;const it=raw&&parseItem(raw,src,now);if(it)items.push(it);
   }
   if(done||bytes>MAX_BYTES||buf.length>MAX_ITEM_CHARS)break;
  }
  if(!head)throw Error("invalid feed");
  return items;
 }finally{clearTimeout(timer);try{await reader?.cancel();}catch{}ctl.abort();}
}
async function collect(fetchImpl,now){
 const res=await Promise.allSettled(SOURCES.map(s=>readFeed(s,fetchImpl,now)));
 const seen=new Set(),items=[];
 res.forEach(r=>{if(r.status==="fulfilled")for(const it of r.value)if(!seen.has(it.url)){seen.add(it.url);items.push(it);}});
 items.sort((a,b)=>b.date.localeCompare(a.date));
 return {items,sources:SOURCES.map((s,i)=>({id:s.id,name:s.name,license:s.license,home:s.home,ok:res[i].status==="fulfilled",...(res[i].status==="fulfilled"?{}:{reason:String(res[i].reason?.cause?.code||res[i].reason?.name||"Error").slice(0,40)+(/^upstream \d+$/.test(res[i].reason?.message)?" "+res[i].reason.message.slice(9):"")})}))};
}
async function handler(req,res,deps={}){
 res.setHeader("X-Content-Type-Options","nosniff");
 if(req.method!=="GET"){res.setHeader("Allow","GET");res.setHeader("Cache-Control","no-store");return res.status(405).json({error:"method_not_allowed"});}
 const now=deps.now||Date.now(),out=await collect(deps.fetch||globalThis.fetch,now);
 if(!out.items.length){res.setHeader("Cache-Control","no-store");return res.status(503).json({error:"Noticias temporalmente no disponibles",sources:out.sources});}
 // Una consulta a las fuentes cada 30 minutos para todos los usuarios (5 si alguna falló).
 res.setHeader("Cache-Control","public, max-age=300, s-maxage="+(out.sources.every(s=>s.ok)?1800:300)+", stale-while-revalidate=86400");
 return res.status(200).json({updated:new Date(now).toISOString(),...out});
}
module.exports=handler;
Object.assign(module.exports,{SOURCES,parseItem,readFeed,collect});
