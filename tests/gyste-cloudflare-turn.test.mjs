import test from "node:test";
import assert from "node:assert/strict";
import {createCloudflareHandler,normalizeCloudflareIce,TTL_SECONDS} from "../supabase/functions/gyste-cloudflare-turn-v1/core.mjs";
const origin="https://gyste-app.vercel.app";
const uid="10000000-0000-4000-8000-000000000001";
const callee="20000000-0000-4000-8000-000000000001";
const stranger="30000000-0000-4000-8000-000000000001";
const id="40000000-0000-4000-8000-000000000001";
const now=1800000000000;
const providerToken="fixture_provider_token_no_access";
const env={
 GYSTE_CF_TURN_ENABLED:"true",GYSTE_CF_TURN_PILOT_UIDS:[uid,callee,stranger].join(","),
 GYSTE_CF_TURN_KEY_ID:"fixture_key_id_for_contract_only",GYSTE_CF_TURN_KEY_TOKEN:providerToken,
 SUPABASE_URL:"https://fixture-project.supabase.co",SUPABASE_ANON_KEY:"fixture-anon-key",
 SUPABASE_SERVICE_ROLE_KEY:"fixture-service-role-key",
};
const row={call_id:id,caller_id:uid,recipient_id:callee,status:"pending",
 created_at:new Date(now-1_000).toISOString(),expires_at:new Date(now+44_000).toISOString()};
const iceServer={urls:["turn:turn.cloudflare.com:443?transport=udp","turns:turn.cloudflare.com:443?transport=tcp"],
 username:"fixture_credential_username",credential:"fixture_credential_password"};
const request=({site=origin,auth="Bearer one.two.three",body={callId:id},method="POST"}={})=>
 new Request("https://fixture-project.supabase.co/functions/v1/gyste-cloudflare-turn-v1",
 {method,headers:{origin:site,authorization:auth,"content-type":"application/json"},...(method==="POST"?{body:JSON.stringify(body)}:{})});
function fixture({overrides={},cap=true,user={id:uid,role:"authenticated"},rows=[row],grant=true,db=200,
 auth=200,mint=201,mintData={iceServers:[{urls:["stun:stun.cloudflare.com:443"]},iceServer]},afterMint=null}={}){
 const seen=[];
 const config={...env,...overrides};
 const handler=createCloudflareHandler({
  getEnv:key=>config[key],hasProviderConfirmedHardCap:cap,now:()=>now,
  fetchFn:async(url,opts)=>{
   const path=url.pathname;
   assert.equal(opts.redirect,"error");
   assert.ok(opts.signal instanceof AbortSignal);
   if(path==="/auth/v1/user"){
    seen.push("auth");assert.equal(opts.headers.authorization,"Bearer one.two.three");return Response.json(user,{status:auth});
   }
   if(path==="/rest/v1/gyste_call_invites"){
    seen.push("row");assert.equal(opts.headers.authorization,"Bearer one.two.three");assert.equal(url.searchParams.get("call_id"),"eq."+id);return Response.json(rows);
   }
   if(path==="/rest/v1/rpc/gyste_turn_cf_reserve_v1"){
    seen.push("reserve");assert.equal(opts.headers.authorization,"Bearer fixture-service-role-key");
    assert.deepEqual(JSON.parse(opts.body),{p_account_id:user.id,p_call_id:id});return Response.json(grant,{status:db});
   }
   seen.push("cloudflare");assert.equal(url.origin,"https://rtc.live.cloudflare.com");
   assert.equal(path,"/v1/turn/keys/fixture_key_id_for_contract_only/credentials/generate-ice-servers");
   assert.equal(opts.headers.authorization,"Bearer "+providerToken);
   assert.deepEqual(JSON.parse(opts.body),{ttl:300});
   afterMint?.(config);
   return Response.json(mintData,{status:mint});
  },
 });
 return {handler,seen};
}
for(const [title,options,req,status,order] of [
 ["real cap not certified despite flags",{cap:false},{},404,[]],
 ["kill switch off",{overrides:{GYSTE_CF_TURN_ENABLED:"false"}},{},404,[]],
 ["wrong origin",{}, {site:origin+".evil.example.test"},403,[]],
 ["no JWT",{}, {auth:""},401,[]],
 ["bad UUID",{}, {body:{callId:"bad"}},400,[]],
 ["large body",{}, {body:{callId:id,pad:"x".repeat(300)}},400,[]],
 ["blocked unsafe Supabase upstream",{overrides:{SUPABASE_URL:"https://relay.example.test"}},{},503,[]],
 ["missing provider token",{overrides:{GYSTE_CF_TURN_KEY_TOKEN:""}},{},503,[]],
 ["Auth unauthorized",{auth:401},{},401,["auth"]],
 ["anon user",{user:{id:uid,role:"authenticated",is_anonymous:true}},{},403,["auth"]],
 ["participant not in pilot",{overrides:{GYSTE_CF_TURN_PILOT_UIDS:uid}},{},403,["auth","row"]],
 ["outside participant",{user:{id:stranger,role:"authenticated"}},{},403,["auth","row"]],
 ["row missing",{rows:[]},{},403,["auth","row"]],
 ["row cancelled",{rows:[{...row,status:"cancelled"}]},{},403,["auth","row"]],
 ["row pending expired",{rows:[{...row,expires_at:new Date(now-1).toISOString()}]},{},403,["auth","row"]],
 ["old accepted",{rows:[{...row,status:"accepted",created_at:new Date(now-30*60_000).toISOString()}]},{},403,["auth","row"]],
 ["quota denied",{grant:false},{},429,["auth","row","reserve"]],
 ["no quota proof for malformed return",{grant:{ok:true}},{},429,["auth","row","reserve"]],
 ["quota unavailable fails closed",{db:503},{},503,["auth","row","reserve"]],
 ["provider denial not retried",{mint:429},{},503,["auth","row","reserve","cloudflare"]],
 ["non-contract response rejected",{mintData:{iceServers:[{...iceServer,urls:["turns:untrusted.example.test:443?transport=tcp"]}]}},{},503,["auth","row","reserve","cloudflare"]],
 ["provider key leak not forwarded",{mintData:{iceServers:[{...iceServer,credential:providerToken}]}},{},503,["auth","row","reserve","cloudflare"]],
 ["switch disabled during provider request: withhold result",{afterMint:c=>c.GYSTE_CF_TURN_ENABLED="false"},{},503,["auth","row","reserve","cloudflare"]],
])test(title,async()=>{
 const {handler,seen}=fixture(options);const r=await handler(request(req));assert.equal(r.status,status);
 assert.deepEqual(seen,order);assert.equal(r.headers.get("cache-control"),"no-store");assert.doesNotMatch(await r.text(),/fixture_provider_token|fixture-service-role/);
});
test("preflight leaves both backends untouched",async()=>{
 const {handler,seen}=fixture();const r=await handler(request({method:"OPTIONS"}));assert.equal(r.status,204);assert.deepEqual(seen,[]);
 assert.equal(r.headers.get("access-control-allow-origin"),origin);
});
test("successful fake provider strips STUN, returns short-lived credential only after DB reservation",async()=>{
 const {handler,seen}=fixture({user:{id:callee,role:"authenticated"}});
 const r=await handler(request({body:{callId:id,ttl:3600,account:uid}}));
 assert.equal(r.status,200);assert.deepEqual(seen,["auth","row","reserve","cloudflare"]);
 assert.deepEqual(await r.json(),{expiresAt:Math.floor(now/1000)+TTL_SECONDS,iceServer});
});
test("adapter rejects ambiguous relay objects",()=>{
 assert.equal(normalizeCloudflareIce({iceServers:[iceServer,iceServer]}),null);
});
test("actual shipped Edge wrapper cannot admit even if env tries to enable",async()=>{
 let serve;
 let read=0;
 globalThis.Deno={serve:fn=>{serve=fn;},env:{get:()=>{read++;return "true";}}};
 try{
  await import("../supabase/functions/gyste-cloudflare-turn-v1/index.ts");
  const res=await serve(request());assert.equal(res.status,404);assert.equal(read,0);
 }finally{delete globalThis.Deno;}
});
