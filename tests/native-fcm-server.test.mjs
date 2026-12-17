import test from "node:test";
import assert from "node:assert/strict";
import { dispatchNativeCall, registerNativeDevice } from "../supabase/functions/_shared/gyste-native-fcm.mjs";
const date = Date.parse("2026-12-17T14:00:00Z");
const [A,B,C,N,D,D2,SESSION]=Array.from({length:7},(_,i)=>"10000000-0000-4000-8000-00000000000"+(i+1));
const device = { accountId:B, installationId:D, token:"abc:_123".repeat(12) };
const nativeJob = {enabled:true,projectId:"gyste-stage",noticeId:N,intent:"incoming",senderId:A,recipientId:B};
const INV = {notification_id:N,call_id:C,caller_id:A,recipient_id:B,status:"pending",expires_at:new Date(date+45555).toISOString()};
const request={enabled:true,authorization:"Bearer abc.x.y789",body:{action:"register",installation_id:D,token:device.token}};

function setup(deps={},job={}){
 const calls = [];
 const staged = {
   ...nativeJob,...job,
 };
 const run = () => dispatchNativeCall(staged,{
   now:()=>date, readInvitation:async()=>INV, isBlocked:async()=>false,
   listActiveDevices:async()=>[device], getAccessToken:async()=>"ya29.test_123",
   claim:async(_claim,work)=>work(),
   fetchImpl:async(url,created)=>{calls.push({url,...created,body:JSON.parse(created.body)});return new Response(null,{status:200});},
   ...deps,
 });
 return {calls,run};
}

test("internal sender defaults off and rejects invalid jobs before any dependencies",async()=>{
 const throwing=()=>assert.fail("no backend touch");
 for(const job of [{enabled:undefined},{enabled:"true"},{projectId:"*.external.test/"},{noticeId:"not-an-id"},{recipientId:A},{intent:"generic"}]){
   const f=setup({readInvitation:throwing},job);
   assert.equal((await f.run()).state,"skipped");
   assert.equal(f.calls.length,0);
 }
});

test("strict notice, verified participants and status match; stale/malformed rows fail closed",async()=>{
 for(const bad of [{notification_id:C},{call_id:"invalid"},{caller_id:D},{recipient_id:A},{status:"accepted"},{status:null},
  {expires_at:"invalid"},{expires_at:new Date(date-1).toISOString()},{expires_at:new Date(date+500).toISOString()},
  {expires_at:new Date(date+60001).toISOString()}]){
   const f=setup({readInvitation:async()=>({...INV,...bad})});
   assert.deepEqual(await f.run(),{state:"skipped",reason:"not_live"});
   assert.equal(f.calls.length,0);
 }
});

test("block, unknown result, outages, wrong-account and malformed tokens do not dispatch",async()=>{
 for(const deps of [{isBlocked:async()=>true},{isBlocked:async()=>null},
  {isBlocked:async()=>{throw Error("test");}},
  {listActiveDevices:async()=>[{...device,accountId:A}]},{listActiveDevices:async()=>[]},
  {listActiveDevices:async()=>Array.from({length:6},()=>device)},
  {listActiveDevices:async()=>[device,{...device,installationId:D2}]},
  {listActiveDevices:async()=>[device,{...device,token:"z".repeat(42)}]},
  {listActiveDevices:async()=>[{...device,token:"not-a-token"}]},
  {getAccessToken:async()=>null}]){
   const f=setup(deps);
   assert.equal((await f.run()).state,"skipped");
   assert.equal(f.calls.length,0);
 }
});

test("persisted invite delivers the minimal Android data payload through a fixed HTTPS endpoint",async()=>{
 const f=setup();
 const outcome=await f.run();
 assert.equal(outcome.provider_accepted,1);
 assert.equal(f.calls.length,1);
 const r=f.calls[0];
 assert.equal(r.url,"https://fcm.googleapis.com/v1/projects/gyste-stage/messages:send");
 assert.equal(r.method,"POST");
 assert.equal(r.redirect,"error");
 assert.ok(r.signal instanceof AbortSignal);
 assert.equal(r.headers.authorization,"Bearer ya29.test_123");
 assert.deepEqual(r.body,{message:{token:device.token,android:{priority:"HIGH",ttl:"45s"},
  data:{v:"1",kind:"gyste_call_changed",call_id:C,recipient_id:B}}});
 assert.equal(JSON.stringify(outcome).includes(device.token), false);
});

test("exact terminal state is required for cancel hints; TTL remains bounded by original expiry",async()=>{
 const ordinary=setup({}, {intent:"ended"});
 assert.equal((await ordinary.run()).state,"skipped");
 for(const [remaining,ttl] of [[45555,"10s"],[1200,"1s"],[421,"0s"]]){
  const f=setup({readInvitation:async()=>({...INV,status:"cancelled",expires_at:new Date(date+remaining).toISOString()})},{intent:"ended"});
  assert.equal((await f.run()).provider_accepted,1);
  assert.equal(f.calls[0].body.message.android.ttl,ttl);
  assert.equal(f.calls[0].body.message.data.kind,"gyste_call_changed");
 }
});

test("read again inside atomic claim, no stale/blocked invite or duplicate transmission",async()=>{
 for(const patch of [{status:"cancelled"},{call_id:D},{expires_at:new Date(date).toISOString()}]){
 let reads=0;
 const f=setup({readInvitation:async()=>reads++ ? {...INV,...patch} : INV});
 assert.equal((await f.run()).not_sent,1);
 assert.equal(f.calls.length,0);
 }
 let checks=0;
 const f=setup({isBlocked:async()=>++checks>1});
 assert.equal((await f.run()).not_sent,1);
 assert.equal(f.calls.length,0);
 const duplicate=setup({claim:async()=>null});
 assert.equal((await duplicate.run()).skipped,1);
 assert.equal(duplicate.calls.length,0);
});

test("route does not leak provider response; status 404 alone never retires a device",async()=>{
 for(const [http,key] of [[404,"not_sent"],[408,"retryable"],[429,"retryable"],[503,"retryable"]]){
  const f=setup({fetchImpl:async()=>new Response("DO NOT EXPOSE", {status:http})});
  const result=await f.run();
  assert.equal(result[key],1);
  assert.equal(JSON.stringify(result).includes("DO NOT EXPOSE"),false);
 }
 const rejected=setup({fetchImpl:async()=>{throw Error(device.token);}});
 assert.equal((await rejected.run()).retryable,1);
});

test("registration and revocation derive both account and session from verified bearer",async()=>{
 const mutations=[];
 const deps={authenticate:async bearer=>{
  assert.equal(bearer,request.authorization);
  return {accountId:B,sessionId:SESSION};
 },mutateOwnedDevice:async d=>{mutations.push(d);return true;}};
 assert.deepEqual(await registerNativeDevice(request,deps),{status:204});
 assert.deepEqual(await registerNativeDevice({...request, body:{action:"revoke",installation_id:D}},deps),{status:204});
 assert.deepEqual(mutations,[
  {action:"register",accountId:B,sessionId:SESSION,installationId:D, token:device.token},
  {action:"revoke",accountId:B,sessionId:SESSION,installationId:D},
 ]);
});

test("registration rejects caller-controlled identity, disabled route, and expired verified session",async()=>{
 const deps={authenticate:async()=>({accountId:B,sessionId:SESSION}),mutateOwnedDevice:async()=>assert.fail("do not mutate")};
 for(const body of [{...request.body,accountId:B},{...request.body,session_id:SESSION},
  {action:"revoke",installation_id:D,token:device.token},{...request.body,token:"malformed"},
  {action:"make_public",installation_id:D}]) {
  assert.deepEqual(await registerNativeDevice({...request,body},deps),{status:400,code:"invalid_request"});
 }
 assert.equal((await registerNativeDevice({...request,enabled:false},deps)).status,503);
 assert.equal((await registerNativeDevice({...request,authorization:"no"},deps)).status,401);
 assert.equal((await registerNativeDevice(request,{...deps,authenticate:async()=>null})).status,401);
 assert.equal((await registerNativeDevice(request,{...deps,authenticate:async()=>{throw Error("down");}})).status,503);
 assert.equal((await registerNativeDevice(request,{...deps,mutateOwnedDevice:async()=>false})).status,409);
});
