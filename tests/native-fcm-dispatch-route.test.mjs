import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {createOutboxWorker,createGoogleTokenProvider} from "../supabase/functions/gyste-native-dispatch/route.mjs";
const id=i=>"10000000-0000-4000-8000-"+String(i).padStart(12,"0");
const [A,B,C,N,L,D]=Array.from({length:6},(_,i)=>id(i+1));
const secret="synthetic_".repeat(4);
const token="unique_opaque_device_token_".repeat(4);
const req=(value=secret)=>new Request("https://gyste.test/functions/v1/gyste-native-dispatch",{
 method:"POST",headers:{"x-gyste-native-cron":value},
});
const conf={ enabled:true,cronSecret:secret,supabaseUrl:"https://stage.invalid",serviceRoleKey:"test-server-secret",
 projectId:"gyste-stage",getAccessToken:async()=>"ya29.test_approved" };
function worker({intent="incoming", provider=200, stopAt=Infinity, reserve=true}={}){
 const calls=[]; let snapshots=0;
 const handle=createOutboxWorker({...conf,fetchImpl:async(url,input)=>{
  const body=JSON.parse(input.body);
  calls.push({url,body,options:input});
  if(url.endsWith("lease_v1"))return Response.json([{notification_id:N,intent,lease:L}]);
  if(url.endsWith("context_v1")) {
   if(++snapshots>=stopAt)return Response.json(null);
   return Response.json({invite:{notification_id:N,call_id:C,caller_id:A,recipient_id:B,
    status:intent==="ended"?"cancelled":"pending",expires_at:new Date(Date.now()+31000).toISOString()},
    devices:[{account_id:B,installation_id:D,fcm_token:token,binding:"verified-binding"}]});
  }
  if(url.endsWith("device_v1"))return Response.json(body.p_outcome===null?reserve:true);
  if(url.endsWith("finish_v1"))return Response.json(true);
  if(url==="https://fcm.googleapis.com/v1/projects/gyste-stage/messages:send")return new Response(null,{status:provider});
  throw Error("unexpected");
 }});
 return {calls,handle};
}

test("worker defaults off and does not lease for wrong cron secret",async()=>{
 const fetchImpl=()=>assert.fail("no backend");
 assert.equal((await createOutboxWorker({...conf,enabled:false,fetchImpl})(req())).status,503);
 assert.equal((await createOutboxWorker({...conf,fetchImpl})(req("wrong"))).status,401);
 assert.equal((await createOutboxWorker({...conf,fetchImpl})(req(""))).status,401);
});
test("worker lease -> authenticated DB read -> deduplicated device -> FCM -> finish",async()=>{
 const w=worker();
 const response=await w.handle(req());
 assert.deepEqual(await response.json(),{leased:1,providerAccepted:1,retry:0,finished:1,unconfirmed:0});
 assert.deepEqual(w.calls.map(x=>x.url.split("/").at(-1)),[
  "gyste_native_outbox_lease_v1","gyste_native_outbox_context_v1","gyste_native_outbox_context_v1",
  "gyste_native_outbox_device_v1","gyste_native_outbox_context_v1","messages:send",
  "gyste_native_outbox_device_v1","gyste_native_outbox_finish_v1",
 ]);
 const provider=w.calls[5];
 assert.deepEqual(provider.body.message.data,{v:"1",kind:"gyste_call_changed",call_id:C,recipient_id:B});
 assert.equal(provider.body.message.token,token);
 assert.equal(provider.options.headers.authorization,"Bearer ya29.test_approved");
 assert.ok(w.calls.every(c=>c.options.redirect==="error" && c.options.signal instanceof AbortSignal));
 assert.deepEqual(w.calls.at(-1).body,{p_notice:N,p_lease:L,p_intent:"incoming",p_retry:false});
});
test("terminal cue is data-only; lost lease/blocked context, duplicate and cancelled-before-send fail closed",async()=>{
 const ended=worker({intent:"ended"});
 assert.equal((await (await ended.handle(req())).json()).providerAccepted,1);
 assert.equal(ended.calls.find(x=>x.url.includes("messages:send")).body.message.android.ttl,"10s");
 for(const bad of [{stopAt:1},{stopAt:2},{stopAt:3},{reserve:false}]) {
  const b=worker(bad);
  assert.equal((await (await b.handle(req())).json()).providerAccepted,0);
  assert.ok(!b.calls.some(x=>x.url.includes("messages:send")));
 }
});
test("provider retry status keeps the job retryable without exposing device/result secrets",async()=>{
 const w=worker({provider:429});const response=await w.handle(req());
 const data=await response.json();
 assert.deepEqual(data,{leased:1,providerAccepted:0,retry:1,finished:0,unconfirmed:0});
 assert.equal(w.calls.at(-1).body.p_retry,true);
 assert.ok(!JSON.stringify(data).includes(token));
 assert.equal(w.calls.at(-2).body.p_outcome,"retryable");
});
test("OAuth provider signs scoped short-lived assertion and caches one token",async()=>{
 const {privateKey,publicKey}=await crypto.subtle.generateKey({
  name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:Uint8Array.of(1,0,1),hash:"SHA-256",
 },true,["sign","verify"]);
 const encoded=Buffer.from(await crypto.subtle.exportKey("pkcs8",privateKey)).toString("base64");
 const email="gyste-lab@stage.iam.gserviceaccount.com";
 let calls=0;
 const get=createGoogleTokenProvider({email,privateKeyPem:"-----BEGIN PRIVATE KEY-----\n"+encoded+"\n-----END PRIVATE KEY-----",fetchImpl:async(url, init)=>{
  calls++;
  assert.equal(url,"https://oauth2.googleapis.com/token");
  assert.equal(init.redirect,"error");
  assert.equal(init.body.get("grant_type"),"urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [a,b,s]=init.body.get("assertion").split(".");
  assert.equal(await crypto.subtle.verify("RSASSA-PKCS1-v1_5",publicKey,Buffer.from(s,"base64url"),Buffer.from(a+"."+b)),true);
  const claims=JSON.parse(Buffer.from(b,"base64url"));
  assert.equal(claims.iss,email);assert.equal(claims.aud,url);
  assert.equal(claims.scope,"https://www.googleapis.com/auth/firebase.messaging");
  assert.equal(claims.exp-claims.iat,300);
  return Response.json({access_token:"ya29.synthetic",expires_in:3600,token_type:"Bearer"});
 }});
 const tokens=await Promise.all([get(),get()]);
 assert.deepEqual(tokens,["ya29.synthetic","ya29.synthetic"]);
 assert.equal(await get(),"ya29.synthetic");
 assert.equal(calls,1);
});

const ref = "abcdefghijklmnopqrst";
const epoch = 1797534000;
const signature = (at, projectRef = ref, key = secret) => createHmac("sha256", key)
 .update("gyste-native-dispatch:v1:" + projectRef + ":" + at).digest("hex");
const signedRequest = headers => new Request("https://gyste.test/functions/v1/gyste-native-dispatch",
 {method:"POST",headers});
const signedHeaders = (at=epoch, proof=signature(at)) => ({
 "x-gyste-native-at":String(at), "x-gyste-native-signature":proof,
});
const signedConfig = { ...conf, cronMode:"signed-v1",
 supabaseUrl:"https://"+ref+".supabase.co", now:()=>epoch*1000 };

test("valid fresh HMAC reaches the real worker lease route with no static secret in request",async()=>{
 const handle=createOutboxWorker({...signedConfig,fetchImpl:async(url,input)=>{
  assert.ok(url.endsWith("/rpc/gyste_native_outbox_lease_v1"));
  assert.equal(input.headers.authorization,"Bearer test-server-secret");
  assert.ok(!JSON.stringify(input.headers).includes(secret));
  return Response.json([]);
 }});
 const response=await handle(signedRequest(signedHeaders()));
 assert.equal(response.status,200);
 assert.equal((await response.json()).leased,0);
});

test("signed mode rejects legacy bearer, invalid signatures, other project, stale or future ticks before leasing",async()=>{
 let leases=0;
 const handle=createOutboxWorker({...signedConfig,fetchImpl:async()=>{leases++;return Response.json([]);}});
 for(const headers of [
   {},{"x-gyste-native-cron":secret},signedHeaders(epoch,"z".repeat(64)),
   signedHeaders(epoch,signature(epoch,"bcdefghijklmnopqrstu")),
   signedHeaders(epoch,signature(epoch,ref,"incorrect-synthetic-key")),
   signedHeaders(epoch-13),signedHeaders(epoch+4),signedHeaders("1797534e03"),
 ]) assert.equal((await handle(signedRequest(headers))).status,401);
 assert.equal(leases,0);
});

test("mismatched mode or non-Supabase origin keeps signed worker disabled",async()=>{
 for(const bad of [{cronMode:"typo"},{supabaseUrl:"https://tenant.example.org"}]){
  const handle=createOutboxWorker({...signedConfig,...bad,fetchImpl:()=>assert.fail("no backend")});
  assert.equal((await handle(signedRequest(signedHeaders()))).status,503);
 }
});
