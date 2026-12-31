// Backend adapter only. Uses one fixed provider hostname; no request payload can
// choose the relay, provider URI, TTL, credentials, or account used for quota.
export const TTL_SECONDS=300;
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ORIGINS=new Set(["https://gyste-app.vercel.app","https://gyste2025.vercel.app"]);
const PROVIDER_HOST="https://rtc.live.cloudflare.com";
const URLS = new Set([
  "turn:turn.cloudflare.com:3478?transport=udp",
  "turn:turn.cloudflare.com:3478?transport=tcp",
  "turns:turn.cloudflare.com:5349?transport=tcp",
  "turn:turn.cloudflare.com:443?transport=udp",
  "turn:turn.cloudflare.com:80?transport=tcp",
  "turns:turn.cloudflare.com:443?transport=tcp",
]);
function response(data,status,headers={}) {
  return new Response(JSON.stringify(data),{status,headers:{
    "Content-Type":"application/json","Cache-Control":"no-store",Vary:"Origin",...headers,
  }});
}
async function smallJson(req,max) {
  const reader=req.body?.getReader();
  if(!reader) throw Error();
  const decoder=new TextDecoder("utf-8",{fatal:true});let n=0,s="";
  try {
    for(;;){
      const {done,value}=await reader.read();
      if(done)return JSON.parse(s+decoder.decode());
      n+=value.byteLength;
      if(n>max){void reader.cancel().catch(()=>{});throw Error();}
      s+=decoder.decode(value,{stream:true});
    }
  } finally {reader.releaseLock();}
}
export function normalizeCloudflareIce(payload) {
  if(!Array.isArray(payload?.iceServers)||payload.iceServers.length>3)return null;
  const relays=payload.iceServers.filter(row=>row?.username!==undefined||row?.credential!==undefined);
  if(relays.length!==1)return null;
  const {urls,username,credential}=relays[0];
  const opaque=x=>typeof x==="string"&&/^[a-zA-Z0-9_+=/.-]{16,512}$/.test(x);
  if(!Array.isArray(urls)||!urls.length||urls.length>6||!urls.every(x=>URLS.has(x))||!opaque(username)||!opaque(credential))return null;
  return {urls:[...new Set(urls)],username,credential};
}
async function mintCloudflare({fetchFn, keyId, keyToken}) {
  const endpoint=new URL("/v1/turn/keys/"+keyId+"/credentials/generate-ice-servers",PROVIDER_HOST);
  const r=await fetchFn(endpoint,{
    method:"POST",headers:{authorization:"Bearer "+keyToken,"content-type":"application/json"},
    body:JSON.stringify({ttl:TTL_SECONDS}),signal:AbortSignal.timeout(1800),redirect:"error",
  });
  return r.status===201?normalizeCloudflareIce(await smallJson(r,8192)):null;
}
export function createCloudflareHandler({
  getEnv, hasProviderConfirmedHardCap=false, fetchFn=fetch, now=Date.now,
}) {
  return async(req)=>{
    const origin=req.headers.get("origin");
    if(!ORIGINS.has(origin))return response({code:"forbidden"},403);
    const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods":"POST, OPTIONS"};
    if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{...cors,"Cache-Control":"no-store",Vary:"Origin"}});
    const fail=(code,status)=>response({code},status,cors);
    if(req.method!=="POST")return fail("method_not_allowed",405);
    // Production wrapper fixes this to false. No environment variable or client
    // request can certify a billing control. The parameter exists for fake tests.
    if(hasProviderConfirmedHardCap!==true||getEnv("GYSTE_CF_TURN_ENABLED")!=="true")return fail("disabled",404);
    const auth=req.headers.get("authorization")??"";
    if(auth.length>8192||!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth))return fail("unauthenticated",401);
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")??""))return fail("bad_request",400);
    let id;
    try{id=(await smallJson(req,256)).callId;}catch{return fail("bad_request",400);}
    if(typeof id!=="string"||!UUID.test(id))return fail("bad_request",400);
    const callId=id.toLowerCase();
    const pilot=(getEnv("GYSTE_CF_TURN_PILOT_UIDS")??"").split(",").map(x=>x.trim().toLowerCase());
    const keyId=getEnv("GYSTE_CF_TURN_KEY_ID")??"";
    const keyToken=getEnv("GYSTE_CF_TURN_KEY_TOKEN")??"";
    const anon=getEnv("SUPABASE_ANON_KEY")??"";
    const role=getEnv("SUPABASE_SERVICE_ROLE_KEY")??"";
    let project;
    try{project=new URL(getEnv("SUPABASE_URL")??"");}catch{return fail("unavailable",503);}
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/$/.test(project.href)||!anon||!role||anon===role||
       !/^[a-zA-Z0-9_-]{16,128}$/.test(keyId)||!/^[a-zA-Z0-9_.-]{16,512}$/.test(keyToken)||
       pilot.length>32||!pilot.every(x=>UUID.test(x))) return fail("unavailable",503);
    try{
      const headers={authorization:auth,apikey:anon};
      const upstream={headers,signal:AbortSignal.timeout(2000),redirect:"error"};
      const userResponse=await fetchFn(new URL("/auth/v1/user",project),upstream);
      if(!userResponse.ok)return [401,403].includes(userResponse.status)?fail("unauthenticated",401):fail("unavailable",503);
      const identity=await userResponse.json();
      const uid=typeof identity?.id==="string"?identity.id.toLowerCase():"";
      if(!UUID.test(uid)||identity.role!=="authenticated"||identity.is_anonymous===true||!pilot.includes(uid))return fail("forbidden",403);

      // Exact invitation read using user's JWT/RLS. Service role used only to
      // invoke the private quota reservation after validating the participant.
      const inviteUrl=new URL("/rest/v1/gyste_call_invites",project);
      inviteUrl.search=new URLSearchParams({select:"call_id,caller_id,recipient_id,status,expires_at,created_at",call_id:"eq."+callId,limit:"1"});
      const lookup=await fetchFn(inviteUrl,upstream);
      if(!lookup.ok)return fail("unavailable",503);
      const values=await lookup.json();
      const row=Array.isArray(values)&&values.length===1?values[0]:null;
      const t=now(),begin=Date.parse(row?.created_at),expires=Date.parse(row?.expires_at);
      if(row?.call_id!==callId||![row.caller_id,row.recipient_id].includes(uid)||
        !pilot.includes(row.caller_id)||!pilot.includes(row.recipient_id)||
        !Number.isFinite(begin)||begin>t||
        !((row.status==="pending"&&expires>t)||(row.status==="accepted"&&begin>t-30*60_000)))return fail("call_unavailable",403);
      const reservation=await fetchFn(new URL("/rest/v1/rpc/gyste_turn_cf_reserve_v1",project),{
        method:"POST", headers:{authorization:"Bearer "+role,apikey:role,"content-type":"application/json"},
        body:JSON.stringify({p_account_id:uid,p_call_id:callId}),signal:AbortSignal.timeout(1500),redirect:"error",
      });
      if(!reservation.ok)return fail("unavailable",503);
      if(await reservation.json()!==true)return fail("issuance_limited",429);

      const issuedAt=Math.floor(now()/1000);
      const iceServer=await mintCloudflare({fetchFn,keyId,keyToken});
      if(!iceServer||iceServer.credential===keyToken||iceServer.username===keyToken||
          getEnv("GYSTE_CF_TURN_ENABLED")!=="true")return fail("unavailable",503);
      return response({iceServer,expiresAt:issuedAt+TTL_SECONDS},200,cors);
    }catch{return fail("unavailable",503);}
  };
}
