// The fragment is first-party and opaque, but untrusted until this account proves the row.
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const PREFIX="#gyste-llamada=";
const MAX_PENDING_MS=60000;
const LOOKUP_MS=2800;

export function nativeCallLinkId(hash){
 if(typeof hash!=="string"||!hash.startsWith(PREFIX))return null;
 const suffix=hash.slice(PREFIX.length);
 return UUID.test(suffix)?suffix.toLowerCase():null;
}

export async function resolveNativeCallLink({hash,uid,db,active,now=Date.now,waitMs=LOOKUP_MS}){
 const callId=nativeCallLinkId(hash);
 if(!callId||typeof uid!=="string"||!UUID.test(uid)||!active())return null;
 const recipient=uid.toLowerCase();
 let timer;
 const controller=new AbortController();
 try{
  const filters=db.from("gyste_call_invites")
   .select("call_id,caller_id,recipient_id,status,video,expires_at")
   .eq("call_id",callId).eq("recipient_id",recipient);
  const bounded=typeof filters.abortSignal==="function"?filters.abortSignal(controller.signal):filters;
  const result=await Promise.race([
   bounded.maybeSingle(),
   new Promise(resolve=>{timer=setTimeout(()=>{resolve(null);controller.abort();},waitMs);})
  ]);
  if(!active()||!result||result.error)return null;
  const row=result.data;
  if(row?.call_id!==callId||row.recipient_id!==recipient||row.status!=="pending"||
     typeof row.caller_id!=="string"||!UUID.test(row.caller_id)||row.caller_id.toLowerCase()===recipient||
     typeof row.video!=="boolean"||typeof row.expires_at!=="string")return null;
  const expiresAt=Date.parse(row.expires_at),current=now();
  if(!Number.isFinite(expiresAt)||expiresAt<=current||expiresAt>current+MAX_PENDING_MS)return null;
  return {uid:recipient,id:callId,from:row.caller_id.toLowerCase(),video:row.video,expiresAt,
   status:"pending",autoAccept:false,autoReject:false};
 }catch{return null;}
 finally{clearTimeout(timer);}
}
