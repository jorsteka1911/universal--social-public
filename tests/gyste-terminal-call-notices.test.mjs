import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const engine=readFileSync(new URL("../gyste-calls-v02.mjs",import.meta.url),"utf8");
const pageSource=html.match(/const gysteHandledCallNotices=[\s\S]*?(?=function gysteForegroundCanRead)/)?.[0];
const pollSource=engine.match(/ async function pollInvite\(\)[\s\S]*?(?= const onVisible=)/)?.[0];
assert.ok(pageSource&&pollSource,"test imports exact page and engine helpers");
assert.match(html,/gysteRefreshVisibleCallNotices\(\);/);
assert.match(html,/gysteHandleLocalCallNotice\(uid,e\?\.detail\?\.id\)/);

const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const uid=id(1), from=id(2), deviceId=id(20);
const statuses=["accepted","rejected","cancelled","expired"];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function later(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
function notification(n,{user=uid,dev=deviceId,source=from,expires=Date.now()+25000,type="call",tag}={}){
 const callId=id(n),dest={callId,from:source,expiresAt:expires,type};return {
  tag:tag||"gyste-call-"+callId,data:{uid:user,deviceId:dev,dest},closed:0,close(){this.closed++;}
 };
}
function row(n,status="pending",opts={}){
 return {call_id:id(n),caller_id:from,recipient_id:uid,status,expires_at:new Date(Date.now()+25000).toISOString(),...opts};
}
function load({notes=[],getRows=async()=>({data:[]}),device={uid,deviceId},hidden=false,incoming=null,timeout=2500}={}){
 const seen=[];
 const context=vm.createContext({
  AbortController,setTimeout:(fn,delay)=>setTimeout(fn,delay===2500?timeout:delay),clearTimeout,Date,
  document:{hidden},navigator:{onLine:true,serviceWorker:{getRegistration:async path=>{
   assert.equal(path,"/");return {getNotifications:async ({tag}={})=>notes.filter(n=>!n.closed&&(!tag||n.tag===tag))};
  }}},
  pushDeviceStore:async()=>device,gysteLogoutBusy:false,gysteWarmCallReadyUid:uid,session:{user:{id:uid}},me:{id:uid},gysteIncoming:incoming,gysteClearForegroundCall:()=>{context.gysteIncoming=null;},
  db:{from:table=>{
   assert.equal(table,"gyste_call_invites");
   const q={select:()=>q,eq:(key,v)=>{assert.equal(key,"recipient_id");assert.equal(v,uid);return q;},
    in:(key,ids)=>{assert.equal(key,"call_id");seen.push(Array.from(ids));return q;},
    abortSignal:signal=>getRows(signal)};
   return q;
  }}
 });
 const {sweep,local,handled}=vm.runInContext(pageSource+"\n ({sweep:gysteReconcileCallNotices,local:gysteHandleLocalCallNotice,handled:gysteCallNoticeWasHandled})",context);
 return {sweep,local,context,handled,seen};
}
test("a visible page closes only exact terminal invitations and preserves a live call",async()=>{
 const notes=[...statuses.map((s,i)=>notification(i+4)),notification(12)];
 const q=load({notes,getRows:async()=>({data:[...statuses.map((s,i)=>row(i+4,s)),row(12)]})});
 await q.sweep(uid);
 assert.deepEqual(notes.map(n=>n.closed),[1,1,1,1,0]);
});
test("protected by device and account and exact call id, caller, recipient, and tag",async()=>{
 const notes=[notification(4,{user:id(3)}),notification(5,{dev:id(99)}),notification(6,{type:"chat"}),notification(7,{tag:"gyste-other"}),notification(8),notification(9),notification(10)];
 const q=load({notes,getRows:async()=>({data:[row(4,"accepted"),row(5,"accepted"),row(6,"accepted"),row(7,"accepted"),row(8,"accepted",{recipient_id:id(3)}),row(9,"accepted",{caller_id:id(3)}),row(10,"accepted")]})});
 await q.sweep(uid);
 assert.deepEqual(notes.map(n=>n.closed),[0,0,0,0,0,0,1]);
 assert.deepEqual(q.seen,[[id(8),id(9),id(10)]]);
});
test("local expiry closes while offline without treating a missing row as terminal",async()=>{
 const notes=[notification(4,{expires:Date.now()-1}),notification(5),notification(6)];
 const q=load({notes,getRows:async()=>({data:[]})});
 q.context.navigator.onLine=false;await q.sweep(uid);
 assert.deepEqual(notes.map(n=>n.closed),[1,0,0]);assert.equal(q.seen.length,0);
 q.context.navigator.onLine=true;await q.sweep(uid);
 assert.deepEqual(notes.map(n=>n.closed),[1,0,0]);
});
test("local handling closes only exact OS notice immediately and clears only its in-app banner",async()=>{
 const notes=[notification(4),notification(5)];
 const q=load({notes,hidden:true,incoming:{uid,id:id(5)}});
 q.local(uid,id(4));await tick();
 assert.deepEqual(notes.map(n=>n.closed),[1,0]);assert.equal(q.context.gysteIncoming.id,id(5));
 assert.equal(q.handled(uid,id(4)),true);assert.equal(q.handled(id(3),id(4)),false);
 q.local(uid,id(5));await tick();
 assert.deepEqual(notes.map(n=>n.closed),[1,1]);assert.equal(q.context.gysteIncoming,null);assert.equal(q.seen.length,0);
});
test("login/device switches during asynchronous classification do not close any notice",async()=>{
 for(const switchKind of ["account","device","epoch"]){
  const n=notification(4), wait=later(), device={uid,deviceId};
  const q=load({notes:[n],device,getRows:()=>wait.promise});
  const run=q.sweep(uid);await tick();
  if(switchKind==="account")q.context.session={user:{id:id(3)}};
  if(switchKind==="device")device.deviceId=id(66);
  if(switchKind==="epoch")vm.runInContext("gysteCallNoticeEpoch++",q.context);
  wait.resolve({data:[row(4,"cancelled")]});await run;assert.equal(n.closed,0,switchKind);
 }
});
test("timeout in status lookup does not hold a future sweep or close the wrong notice",async()=>{
 const n=notification(4);let attempt=0,aborted=false;
 const q=load({notes:[n],timeout:12,getRows:signal=>++attempt===1?new Promise(()=>signal.addEventListener("abort",()=>{aborted=true;})):Promise.resolve({data:[row(4,"rejected")]})});
 await q.sweep(uid);assert.equal(n.closed,0);assert.equal(aborted,true);
 await q.sweep(uid);assert.equal(n.closed,1);
});
function pollContext(data,{phase="incoming",ready=false,owner=from}={}){
 const finished=[], before={id:id(4),phase,owner};
 const q={select:()=>q,eq:(k,n)=>{assert.equal(k,"call_id");assert.equal(n,id(4));return q;},order:()=>q,limit:()=>q,maybeSingle:async()=>({data})};
 const ctx={call:before,alive:()=>true,document:{hidden:false},invitePollController:null,AbortController,performance,setTimeout,clearTimeout,opening:false,ending:false,channels:new Map([[from,{ready}]]),peer:from,uid,db:{from:()=>q},finish:(...x)=>finished.push(x),Date,serverNow:()=>Date.now()};
 const run=vm.runInNewContext(pollSource+"\n pollInvite",ctx);
 return {run,finished};
}
test("incoming terminal call stops ringtone even while signaling reconnects",async()=>{
 for(const state of statuses){
  const x=pollContext(row(4,state));await x.run();assert.equal(x.finished.length,1,state);assert.equal(x.finished[0][1],false);
 }
 const expired=pollContext(row(4,"pending",{expires_at:new Date(Date.now()-1000).toISOString()}));await expired.run();assert.equal(expired.finished.length,1);
});
test("wrong exact row, live row and our accepted/connecting call are not cut",async()=>{
 for(const sample of [pollContext(row(4,"pending")),pollContext(row(6,"accepted")),pollContext(row(4,"accepted",{recipient_id:id(3)})),pollContext(row(4,"accepted"),{phase:"joining",ready:true})]){
  await sample.run();assert.equal(sample.finished.length,0);
 }
});

test("pair fallback releases a hanging read, ignores its late answer, and requires confirmed blocks",async()=>{
 const calls=[],created=[];let reads=0,blockReads=0,aborts=0,late;
 const row1=row(4,"pending",{video:false});
 const ctx={call:null,alive:()=>true,document:{hidden:false},invitePollController:null,AbortController,performance:{now:()=>0},
  setTimeout:(fn,delay)=>setTimeout(fn,delay===10000?15:delay),clearTimeout,opening:false,ending:false,peer:from,uid,Date,serverNow:()=>Date.now(),
  finishedInvites:new Set(),blocked:new Set(),blockedAt:0,blockEpoch:0,uuid:()=>true,isBlocked:()=>false,
  externalInviteDecision:()=>({state:"live"}),create:(callId)=>{created.push(callId);return{id:callId,phase:"incoming"};},say:()=>{},ui:()=>{},setTimer:()=>{},
  db:{from(table){let signal;const q={select:()=>q,eq:()=>q,gt:()=>q,order:()=>q,limit:()=>q,abortSignal(s){signal=s;return q;},
    maybeSingle(){reads++;if(reads===1){signal.addEventListener("abort",()=>aborts++,{once:true});return new Promise(r=>late=r);}return Promise.resolve({data:row1,error:null});},
    then(resolve){blockReads++;return Promise.resolve(blockReads===1?{error:{code:"timeout"},data:null}:{data:[],error:null}).then(resolve);}};calls.push(table);return q;}}
 };
 const run=vm.runInNewContext(pollSource+"\n pollInvite",ctx);
 const first=run();await run();assert.equal(reads,1,"single logical read");await first;
 assert.equal(aborts,1);assert.equal(created.length,0);assert.equal(ctx.invitePollController,null);
 await run();assert.equal(created.length,0,"unknown block state fails closed");assert.equal(blockReads,1);
 await run();assert.deepEqual(created,[id(4)]);assert.equal(reads,3);assert.equal(blockReads,2);
 late({data:row(99,"pending",{video:false}),error:null});await tick();assert.deepEqual(created,[id(4)]);
});
test("pair fallback discards an exact terminal row when the session becomes invalid",async()=>{
 const pending=later(),finished=[];
 const before={id:id(4),owner:from,phase:"incoming"};
 let alive=true;
 const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,maybeSingle:()=>pending.promise,abortSignal:()=>q};
 const ctx={call:before,alive:()=>alive,document:{hidden:false},opening:false,ending:false,invitePollController:null,peer:from,uid,Date,performance,AbortController,setTimeout,clearTimeout,serverNow:()=>Date.now(),db:{from:()=>q},finish:(...x)=>finished.push(x)};
 const run=vm.runInNewContext(pollSource+"\n pollInvite",ctx);const task=run();alive=false;pending.resolve({data:row(4,"cancelled")});await task;
 assert.equal(finished.length,0);
});
