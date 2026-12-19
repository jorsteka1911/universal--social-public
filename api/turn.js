// GYSTE r164: ICE servers for calls. Free STUN always. TURN only when the
// owner sets FREE credentials in Vercel env (never in GitHub):
//   METERED_TURN_DOMAIN (e.g. "gyste.metered.live") + METERED_TURN_API_KEY
//     -> asks Metered for short-lived credentials (free plan is hard-capped).
//   TURN_URLS (comma list, e.g. "turns:turn.example.org:443?transport=tcp")
//     + TURN_SHARED_SECRET -> own coturn server with use-auth-secret:
//     temporary credentials (1 h), standard TURN REST (HMAC-SHA1).
// Own coturn is preferred over Metered when both exist.
// Nothing configured -> STUN only (same behaviour as before r164).
const crypto=require("node:crypto");
const STUN={urls:["stun:stun.l.google.com:19302","stun:stun.cloudflare.com:3478"]};
const ALLOWED_ORIGINS=["https://gyste2025.vercel.app","https://gyste-app.vercel.app"];
const DOMAIN_RE=/^[a-z0-9-]{1,63}\.metered\.live$/;
const URL_RE=/^(stun|turn|turns):[a-z0-9.-]{3,253}(:\d{2,5})?(\?transport=(udp|tcp))?$/i;
function cleanList(list){
 if(!Array.isArray(list))return [];
 const out=[];
 for(const s of list.slice(0,6)){
  if(!s||typeof s!=="object")continue;
  const urls=(Array.isArray(s.urls)?s.urls:[s.urls]).filter(u=>typeof u==="string"&&URL_RE.test(u)).slice(0,6);
  if(!urls.length)continue;
  if(urls.some(u=>/^turns?:/i.test(u))){
   if(typeof s.username!=="string"||typeof s.credential!=="string"||s.username.length>256||s.credential.length>256)continue;
   out.push({urls,username:s.username,credential:s.credential});
  }else out.push({urls});
 }
 return out;
}
async function meteredServers(env,fetchImpl){
 const domain=String(env.METERED_TURN_DOMAIN||"").trim().toLowerCase();
 const key=String(env.METERED_TURN_API_KEY||"").trim();
 if(!DOMAIN_RE.test(domain)||!/^[A-Za-z0-9_-]{8,200}$/.test(key))return null;
 const ctl=new AbortController();const t=setTimeout(()=>ctl.abort(),5000);
 try{
  const r=await fetchImpl("https://"+domain+"/api/v1/turn/credentials?apiKey="+encodeURIComponent(key),{redirect:"error",signal:ctl.signal});
  if(!r.ok)return null;
  const list=cleanList(await r.json());
  return list.some(s=>s.urls.some(u=>/^turns?:/i.test(u)))?list:null;
 }catch{return null;}finally{clearTimeout(t);}
}
function coturnServers(env,now=Date.now()){
 const secret=String(env.TURN_SHARED_SECRET||"");
 const urls=String(env.TURN_URLS||"").split(",").map(u=>u.trim()).filter(u=>URL_RE.test(u)&&/^turns?:/i.test(u)).slice(0,6);
 if(secret.length<16||!urls.length)return null;
 const username=Math.floor(now/1000+3600)+":gyste";
 const credential=crypto.createHmac("sha1",secret).update(username).digest("base64");
 return [{urls,username,credential}];
}
async function handler(req,res,deps={}){
 const env=deps.env||process.env,fetchImpl=deps.fetch||globalThis.fetch;
 res.setHeader("X-Content-Type-Options","nosniff");
 const origin=req.headers?.origin||"";
 if(origin&&!ALLOWED_ORIGINS.includes(origin)){res.setHeader("Cache-Control","no-store");return res.status(403).json({error:"origin_not_allowed"});}
 if(req.method!=="GET"){res.setHeader("Allow","GET");res.setHeader("Cache-Control","no-store");return res.status(405).json({error:"method_not_allowed"});}
 const turn=coturnServers(env,deps.now)||await meteredServers(env,fetchImpl);
 // Credentials must not be stored by shared caches.
 res.setHeader("Cache-Control",turn?"private, no-store":"public, max-age=300, s-maxage=3600");
 return res.status(200).json({iceServers:turn?[STUN,...turn]:[STUN],turn:Boolean(turn)});
}
module.exports=handler;
module.exports.cleanList=cleanList;
module.exports.coturnServers=coturnServers;
