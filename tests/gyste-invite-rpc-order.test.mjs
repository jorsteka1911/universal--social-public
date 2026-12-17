import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const source=html.match(/const gysteInviteWriteTails=[\s\S]*?(?=function pushKeyBytes)/)?.[0];
assert.ok(source,"the test loads the actual persistence binding from index.html");
assert.match(html,/gysteBindInvitePersistence\(\{db,host:callPanel,uid,peer:target/);
assert.match(html,/role="status" data-call-persistence/);

const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const event=(host,name,detail)=>host.dispatchEvent(Object.assign(new Event("gyste-call-"+name),{detail}));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
function setup(handler,{fastTimers=false,abortable=false}={}){
 const calls=[], warnings=[];
 const db={rpc:(fn,args)=>{calls.push([fn,args]);return abortable?{abortSignal:signal=>handler(fn,args,signal)}:handler(fn,args);}};
 const bind=vm.runInNewContext(source+"\n gysteBindInvitePersistence",{AbortController,clearTimeout,setTimeout:fastTimers?(fn,ms)=>setTimeout(fn,ms===8000?10:1):setTimeout,console:{warn:(...args)=>warnings.push(args)}});
 let signedIn=true;
 const attach=(peer=id(2))=>{
  const alert={textContent:""},host=new EventTarget();
  host.isConnected=true;host.querySelector=()=>alert;
  bind({db,host,uid:id(1),peer,isSignedIn:()=>signedIn});
  return {host,alert,start:(callId)=>event(host,"start",{id:callId,peer,video:true}),end:(callId)=>event(host,"end",{id:callId}),rebind:()=>bind({db,host,uid:id(1),peer,isSignedIn:()=>signedIn})};
 };
 return {attach,calls,warnings,logout:()=>{signedIn=false;}};
}
const create="gyste_call_invite_create",cancel="gyste_call_invite_cancel";
test("fast hang-up waits for exact old-id create and new call waits for exact cancellation",async()=>{
 const creating=deferred(),cancelling=deferred();let pending;
 const s=setup(async(fn,args)=>{
  const idNow=args.p_call_id;
  if(fn===create){if(idNow===id(10))await creating.promise;if(pending)return {error:{code:"23505"}};pending=idNow;}
  else {await cancelling.promise;assert.equal(idNow,pending);pending=null;}
  return {error:null};
 });
 const old=s.attach();old.start(id(10));await tick();
 old.end(id(10));old.host.isConnected=false;
 const next=s.attach();next.start(id(11));await tick();
 assert.deepEqual(s.calls.map(([fn])=>fn),[create]);
 creating.resolve();await tick();
 assert.deepEqual(s.calls.map(([fn])=>fn),[create,cancel]);
 cancelling.resolve();await tick();
 assert.deepEqual(s.calls.map(([fn,p])=>[fn,p.p_call_id]),[[create,id(10)],[cancel,id(10)],[create,id(11)]]);
 assert.equal(next.alert.textContent,"");assert.equal(pending,id(11));
});
test("ended before queue starts sends no stale invitation or cancellation",async()=>{
 const s=setup(()=>({error:null}));const p=s.attach();
 p.start(id(10));p.end(id(10));await tick();assert.equal(s.calls.length,0);
});
test("incoming reject and subsequent end never send caller-only cancellation",async()=>{
 const s=setup(()=>({error:null}));const p=s.attach();
 event(p.host,"rejected",{id:id(10)});p.end(id(10));await tick();
 assert.deepEqual(s.calls.map(([fn])=>fn),["gyste_call_invite_reject"]);
});
test("accept, reject and create failures are visible without raw database detail",async()=>{
 const s=setup(()=>({error:{code:"42501",message:"raw:user",details:"raw:token"}}));const p=s.attach();
 event(p.host,"accepted",{id:id(10)});await tick();assert.match(p.alert.textContent,/aceptación/);
 event(p.host,"rejected",{id:id(11)});await tick();assert.match(p.alert.textContent,/rechazo/);
 p.start(id(12));await tick();assert.match(p.alert.textContent,/aviso/);
 assert.equal(JSON.stringify(s.warnings).includes("raw:"),false);
 assert.deepEqual(s.warnings.map(x=>x[2]),["42501","42501","42501"]);
});
test("existing remote pending is never replaced and duplicate result is visible",async()=>{
 const s=setup(()=>({error:{code:"23505"}}));const p=s.attach();p.start(id(10));await tick();
 assert.deepEqual(s.calls.map(([fn])=>fn),[create]);assert.match(p.alert.textContent,/45 segundos/);
});
test("queued writes do not run after logout and prior account errors do not display",async()=>{
 const waiting=deferred();const s=setup(()=>waiting.promise);const p=s.attach();
 p.start(id(10));await tick();p.end(id(10));s.logout();
 waiting.resolve({error:{code:"42501"}});await tick();assert.equal(s.calls.length,1);assert.equal(p.alert.textContent,"");
});
test("same host cannot bind twice and another pair is not delayed",async()=>{
 const waiting=deferred();
 const s=setup((fn,args)=>args.p_call_id===id(10)?waiting.promise:{error:null});
 const p=s.attach();p.rebind();p.start(id(10));await tick();
 const q=s.attach(id(3));q.start(id(11));await tick();assert.equal(s.calls.length,2);
 waiting.resolve({error:null});await tick();assert.equal(s.calls.length,2);
});
test("failed exact-id cancellation is visible and never forces a replacement",async()=>{
 const s=setup(fn=>fn===cancel?({error:{code:"unrecognized",message:"private"}}):({error:null}));const p=s.attach();
 p.start(id(10));await tick();p.end(id(10));await tick();
 assert.match(p.alert.textContent,/cancelación/);assert.equal(s.warnings[0][2],"unavailable");assert.equal(s.calls.length,2);
});
test("accepted old invitation is not overwritten while the next start waits",async()=>{
 const cancellation=deferred();const s=setup(fn=>fn===cancel?cancellation.promise:{error:null});const p=s.attach();
 p.start(id(10));await tick();p.end(id(10));await tick();
 p.start(id(11));await tick();assert.deepEqual(s.calls.map(([fn])=>fn),[create,cancel]);
 cancellation.resolve({error:{code:"23514"}});await tick();
 assert.deepEqual(s.calls.map(([fn,p])=>[fn,p.p_call_id]),[[create,id(10)],[cancel,id(10)],[create,id(11)]]);
 assert.equal(s.warnings.length,0);
});
test("hung create aborts; briefly retries exact-old-ID compensation after a late commit",async()=>{
 const hung=deferred();let pending=null,aborted=false,oldCancelCount=0;
 const s=setup((fn,args,signal)=>{
  const callId=args.p_call_id;
  if(fn===create&&callId===id(10)){
   signal.addEventListener("abort",()=>{aborted=true;}, {once:true});
   return hung.promise;
  }
  if(fn===cancel&&callId===id(10)){
   oldCancelCount++;
   if(oldCancelCount===1){
    pending=callId;hung.resolve({error:null});
    return {error:{code:"P0002"}};
   }
   assert.equal(callId,pending);pending=null;return {error:null};
  }
  assert.equal(pending,null,"next invite waits for exact old-id compensation");
  return {error:null};
 },{fastTimers:true,abortable:true});
 const p=s.attach();p.start(id(10));await tick();p.end(id(10));p.start(id(11));await new Promise(r=>setTimeout(r,65));
 assert.equal(aborted,true);assert.equal(oldCancelCount,2);
 assert.deepEqual(s.calls.map(([fn,p])=>[fn,p.p_call_id]),[[create,id(10)],[cancel,id(10)],[cancel,id(10)],[create,id(11)]]);
 assert.equal(p.alert.textContent,"");
});
