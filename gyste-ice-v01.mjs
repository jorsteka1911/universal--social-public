// GYSTE r164: ICE servers for calls. Free STUN always (Google + Cloudflare,
// no account). TURN only if the server (/api/turn) has free credentials
// configured; otherwise STUN only, exactly as before. Never throws.
export const DEFAULT_ICE=Object.freeze([{urls:["stun:stun.l.google.com:19302","stun:stun.cloudflare.com:3478"]}]);
export const ICE_URL="/api/turn";
const URL_RE=/^(stun|turn|turns):[a-z0-9.-]{3,253}(:\d{2,5})?(\?transport=(udp|tcp))?$/i;
const str=(v,max)=>typeof v==="string"&&v.length>0&&v.length<=max&&!/[\u0000-\u001f]/.test(v);
export function cleanIceServers(list){
 if(!Array.isArray(list))return null;
 const out=[];
 for(const s of list.slice(0,6)){
  if(!s||typeof s!=="object")continue;
  const urls=(Array.isArray(s.urls)?s.urls:[s.urls]).filter(u=>str(u,300)&&URL_RE.test(u)).slice(0,6);
  if(!urls.length)continue;
  const relay=urls.some(u=>/^turns?:/i.test(u));
  if(relay){
   if(!str(s.username,256)||!str(s.credential,256))continue;
   out.push({urls,username:s.username,credential:s.credential});
  }else out.push({urls});
 }
 return out.length?out:null;
}
let memo=null,pending=null;
export function currentIce(){return memo||DEFAULT_ICE.map(s=>({urls:[...s.urls]}));}
export function hasTurn(list=currentIce()){return list.some(s=>s.urls.some(u=>/^turns?:/i.test(u)));}
export function loadIce({fetchImpl=globalThis.fetch,timeoutMs=4000}={}){
 if(memo)return Promise.resolve(memo);
 if(pending)return pending;
 pending=(async()=>{
  try{
   if(typeof fetchImpl!=="function")return currentIce();
   const ctl=typeof AbortController==="function"?new AbortController():null;
   const t=ctl?setTimeout(()=>ctl.abort(),timeoutMs):null;
   try{
    const r=await fetchImpl(ICE_URL,{credentials:"omit",cache:"no-store",signal:ctl?.signal});
    if(!r||!r.ok)return currentIce();
    const j=await r.json();
    const clean=cleanIceServers(j?.iceServers);
    if(clean){
     // Keep the free STUN servers too.
     const stun=clean.some(s=>s.urls.some(u=>/^stun:/i.test(u)))?[]:currentIce();
     memo=[...stun,...clean];
    }
    return currentIce();
   }finally{if(t)clearTimeout(t);}
  }catch{return currentIce();}
  finally{pending=null;}
 })();
 return pending;
}
export function resetIce(){memo=null;pending=null;}
