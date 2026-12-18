import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createTurnHandler } from "../supabase/functions/gyste-turn-v1/core.mjs";
import { createTurnResolver } from "../gyste-call-turn-v01.mjs";
const now = 1797556800000;
const owner = "10000000-0000-4000-8000-000000000001";
const callee = "20000000-0000-4000-8000-000000000001";
const outsider = "30000000-0000-4000-8000-000000000001";
const callId = "40000000-0000-4000-8000-000000000001";
const secret = "local-test-placeholder-no-production-keys";
const origin = "https://gyste-app.vercel.app";
const base = {
  GYSTE_TURN_ENABLED:"true", GYSTE_TURN_URLS:"turn:relay.example.test:3478?transport=udp,turns:relay.example.test:443?transport=tcp",
  GYSTE_TURN_SHARED_SECRET:secret, GYSTE_TURN_PILOT_UIDS:[owner,callee,outsider].join(","),
  SUPABASE_URL:"https://project.example.test", SUPABASE_ANON_KEY:"fixture-project-key",
};
const call = {
  call_id:callId, caller_id:owner, recipient_id:callee, status:"pending",
  created_at:new Date(now-1_000).toISOString(), expires_at:new Date(now+44_000).toISOString(),
};
const request = ({ requestOrigin=origin, auth="Bearer header.payload.signature", body=JSON.stringify({callId}), method="POST" }={}) =>
  new Request("https://project.example.test/functions/v1/gyste-turn-v1", {
    method, headers:{Origin:requestOrigin, Authorization:auth, "Content-Type":"application/json"},
    ...(method==="POST"?{body}:{}),
  });
function setup({env={},user={id:owner,role:"authenticated"},rows=[call],authStatus=200,dbStatus=200, throws=false}={}) {
  const calls = [];
  const handler = createTurnHandler({
    now:() => now,
    getEnv:key => ({...base,...env})[key],
    fetchFn:async (url, opts) => {
      calls.push({url,opts});
      if (throws) throw Error("synthetic backend failure");
      if (url.pathname === "/auth/v1/user") return Response.json(user,{status:authStatus});
      assert.equal(url.pathname,"/rest/v1/gyste_call_invites");
      assert.equal(url.searchParams.get("call_id"),"eq."+callId);
      assert.equal(opts.headers.authorization,"Bearer header.payload.signature");
      assert.equal(opts.headers.apikey,"fixture-project-key");
      assert.equal(opts.redirect,"error");
      return Response.json(rows,{status:dbStatus});
    },
  });
  return {handler,calls};
}
for(const [title, options, req, status, count] of [
  ["off by default",{env:{GYSTE_TURN_ENABLED:""}},{},404,0],
  ["exact origin",{}, {requestOrigin:origin+".evil.example.test"},403,0],
  ["non-POST no issue",{}, {method:"GET"},405,0],
  ["no auth",{}, {auth:""},401,0],
  ["bad id",{}, {body:'{"callId":"bad"}'},400,0],
  ["oversized body",{}, {body:JSON.stringify({callId,pad:"x".repeat(256)})},400,0],
  ["bad relay URL",{env:{GYSTE_TURN_URLS:"https://example.test"}},{},503,0],
  ["bad TLS transport",{env:{GYSTE_TURN_URLS:"turns:example.test:443?transport=udp"}},{},503,0],
  ["no secret",{env:{GYSTE_TURN_SHARED_SECRET:""}},{},503,0],
  ["missing pilot allowlist",{env:{GYSTE_TURN_PILOT_UIDS:""}},{},503,0],
  ["auth rejected",{authStatus:401},{},401,1],
  ["anonymous Auth session",{user:{id:owner,role:"authenticated",is_anonymous:true}},{},403,1],
  ["outside pilot",{env:{GYSTE_TURN_PILOT_UIDS:callee}},{},403,1],
  ["nonparticipant despite visible row",{user:{id:outsider,role:"authenticated"}},{},403,2],
  ["row not visible",{rows:[]},{},403,2],
  ["cross call row",{rows:[{...call,call_id:callee}]},{},403,2],
  ["cancelled",{rows:[{...call,status:"cancelled"}]},{},403,2],
  ["rejected",{rows:[{...call,status:"rejected"}]},{},403,2],
  ["expired pending",{rows:[{...call,expires_at:new Date(now).toISOString()}]},{},403,2],
  ["old accepted",{rows:[{...call,status:"accepted",created_at:new Date(now-3_600_000).toISOString()}]},{},403,2],
  ["backend failure",{dbStatus:502},{},503,2],
  ["network failure",{throws:true},{},503,1],
]) test(title,async()=> {
  const {handler,calls}=setup(options);
  const r=await handler(request(req));
  assert.equal(r.status,status);
  assert.equal(calls.length,count);
  assert.equal(r.headers.get("Cache-Control"),"no-store");
  assert.doesNotMatch(await r.text(),/credential|fixture-project-key|local-test-placeholder/);
});
test("CORS preflight does not contact the backend",async()=>{
  const {handler,calls}=setup();
  const r=await handler(request({method:"OPTIONS"}));
  assert.equal(r.status,204);assert.equal(r.headers.get("Access-Control-Allow-Origin"),origin);assert.equal(calls.length,0);
});
test("caller, callee and recent accepted receive compatible HMAC data",async()=>{
  for (const [uid,row] of [[owner,call],[callee,call],[owner,{...call,status:"accepted",created_at:new Date(now-60_000).toISOString(),expires_at:new Date(now-15_000).toISOString()}]]) {
    const {handler}=setup({user:{id:uid,role:"authenticated"},rows:[row]});
    const r=await handler(request());assert.equal(r.status,200);assert.equal(r.headers.get("Cache-Control"),"no-store");
    const data=await r.json();const {expiresAt,iceServer}=data;
    assert.equal(expiresAt,Math.floor(now/1000)+1200);
    const nick=createHmac("sha256",secret).update("gyste-turn-account:"+uid).digest("hex").slice(0,32);
    assert.equal(iceServer.username,expiresAt+":"+nick);
    assert.equal(iceServer.credential,createHmac("sha1",secret).update(iceServer.username).digest("base64"));
    assert.doesNotMatch(JSON.stringify(data),new RegExp(uid+"|"+secret));
    const resolver=createTurnResolver({enabled:true,invoke:async()=>data,now:()=>now});
    assert.deepEqual(await resolver(callId),iceServer);
  }
});
test("disabled browser does not call Edge or wait",async()=>{
  let called=false;
  const resolve=createTurnResolver({invoke:()=>{called=true;}});
  assert.equal(await resolve(callId),null);assert.equal(called,false);
});
test("slow browser returns STUN fallback and aborts even if SDK never settles",async()=>{
  let signal;
  const resolve=createTurnResolver({enabled:true,timeoutMs:8,invoke:(_id,s)=>{signal=s;return new Promise(()=>{});}});
  assert.equal(await resolve(callId),null);assert.equal(signal.aborted,true);
});
test("browser deduplicates reads and refreshes near expiry",async()=>{
  const {handler}=setup();const data=await (await handler(request())).json();
  let time=now,calls=0;
  const resolve=createTurnResolver({enabled:true,now:()=>time,invoke:async()=>{calls++;return calls===1?data:null;}});
  assert.deepEqual((await Promise.all([resolve(callId),resolve(callId)])).map(x=>x.urls),[data.iceServer.urls,data.iceServer.urls]);
  assert.equal(calls,1);time+=1200_000-55_000;assert.equal(await resolve(callId),null);assert.equal(calls,2);
});
test("browser rejects malformed response instead of supplying arbitrary server config",async()=>{
  const {handler}=setup();const data=await (await handler(request())).json();
  const resolve=createTurnResolver({enabled:true,now:()=>now,invoke:async()=>({...data,iceServer:{...data.iceServer,urls:["https://misconfig.example.test"]}})});
  assert.equal(await resolve(callId),null);
});
