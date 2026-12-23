// GYSTE r221 · «Seguir» guardado en la cuenta (tabla privada gyste_page_follows).
// El teléfono guarda una copia para que el botón responda al momento y funcione sin conexión.
// «Pendientes» son los cambios que aún no han llegado a la cuenta: {página: 1 seguir | 0 dejar de seguir}.
const VALID=/^[a-z0-9][a-z0-9-]{0,39}$/;
export const localKey=uid=>"gyste-pages-v1:"+uid,pendKey=uid=>"gyste-pages-pend-v1:"+uid;
export function readLocal(s,uid){try{const v=JSON.parse(s.getItem(localKey(uid))||"[]");return new Set(Array.isArray(v)?v.filter(x=>VALID.test(x)):[]);}catch{return new Set();}}
// La primera vez no hay registro de pendientes: todo lo que ya seguía en este teléfono se sube a la cuenta.
export function readPend(s,uid){let raw=null;try{raw=s.getItem(pendKey(uid));const v=JSON.parse(raw);if(v&&typeof v==="object"&&!Array.isArray(v))return Object.fromEntries(Object.entries(v).filter(([k,x])=>VALID.test(k)&&(x===0||x===1)));}catch{}return Object.fromEntries([...readLocal(s,uid)].map(x=>[x,1]));}
export function merge(remote,pend){const r=new Set(remote);for(const [k,v] of Object.entries(pend))v?r.add(k):r.delete(k);return r;}
const running=new Map();
// Sube los pendientes y trae lo que hay en la cuenta. Devuelve true si cambió la lista del teléfono.
export function sync({db,uid,storage=globalThis.localStorage,active=()=>true}){
 const prev=running.get(uid)||Promise.resolve();
 const job=prev.catch(()=>{}).then(async()=>{
  if(!active())return false;const sent=readPend(storage,uid),add=Object.keys(sent).filter(k=>sent[k]===1),del=Object.keys(sent).filter(k=>sent[k]===0);
  if(add.length){const r=await db.from("gyste_page_follows").upsert(add.map(page_id=>({user_id:uid,page_id})),{onConflict:"user_id,page_id",ignoreDuplicates:true});if(r.error)throw r.error;}
  if(!active())return false;
  if(del.length){const r=await db.from("gyste_page_follows").delete().eq("user_id",uid).in("page_id",del);if(r.error)throw r.error;}
  if(!active())return false;
  const got=await db.from("gyste_page_follows").select("page_id").eq("user_id",uid);if(got.error||!Array.isArray(got.data))throw got.error||new Error("sin datos");
  if(!active())return false;
  // Si tocó algo mientras se enviaba, ese cambio sigue pendiente.
  const now=readPend(storage,uid),left=Object.fromEntries(Object.entries(now).filter(([k,v])=>sent[k]!==v));
  const before=[...readLocal(storage,uid)].sort().join(),next=merge(got.data.map(x=>x.page_id),left);
  storage.setItem(pendKey(uid),JSON.stringify(left));storage.setItem(localKey(uid),JSON.stringify([...next]));
  return before!==[...next].sort().join();
 });
 running.set(uid,job);const done=()=>{if(running.get(uid)===job)running.delete(uid);};job.then(done,done);return job;
}
