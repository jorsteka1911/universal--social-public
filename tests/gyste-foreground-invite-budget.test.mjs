import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const poll=html.match(/async function gystePollForegroundCall\(\)\{[\s\S]*?(?=setInterval\(\(\)=>\{void gystePollForegroundCall)/)?.[0];
assert.ok(poll,"coverage must execute the served foreground polling function");
const account="00000000-0000-4000-8000-000000000001";
const caller="00000000-0000-4000-8000-000000000002";
const call="00000000-0000-4000-8000-000000000003";
const epoch=Date.UTC(2026,11,17,12,0,0);
function lab({inviteMs=2200,blockMs=2200,expires=45000,block=undefined,blockError=null,inviteError=null,recipient=account,ignoreAbort=false,hang=null,source=poll,rows=null,blocks=null,handled=()=>false,phoneSkew=0}={}){
 let time=0,sequence=0,closed=false;
 const timers=new Map(),reads=[],shown=[],aborted=[],limits=[];
 const setTimeout=(fn,delay)=>{const id=++sequence;timers.set(id,{fn,at:time+Number(delay)});return id;};
 const clearTimeout=id=>timers.delete(id);
 const DateFixture=class extends Date {
  constructor(...a){super(...(a.length?a:[epoch+time+phoneSkew]));}
  static now(){return epoch+time+phoneSkew;}
 };
 const row={call_id:call,caller_id:caller,recipient_id:recipient,status:"pending",video:false,expires_at:new Date(epoch+expires).toISOString()};
 const inviteRows=rows||[row];
 const blockRows=blocks||(block?[block]:[]);
 const context={AbortController,performance:{now:()=>time},Date:DateFixture,setTimeout,clearTimeout,session:{user:{id:account}},
  gysteIncomingQuery:null,gysteIncoming:null,gysteServerNow:()=>epoch+time,gysteSyncServerClock:()=>Promise.resolve(0),gysteForegroundCanRead:uid=>!closed&&uid===context.session?.user?.id,
  gysteClearForegroundCall:()=>{},gysteShowForegroundCall:(row,uid)=>shown.push([row.call_id,uid,time]),gysteCallNoticeWasHandled:(uid,id)=>handled(id),
  db:{from(table){
   let signal;const eqs={},ins={};
   const exec=single=>{
     const invite=table==="gyste_call_invites";if(!invite)assert.equal(table,"gyste_blocks");
     assert.equal(eqs[invite?"recipient_id":"blocker_id"],account);
     if(!invite&&!single)assert.ok(ins.blocked_id.includes(caller)||ins.blocked_id.length>0);
     reads.push([table,time]);
     const data=invite?(single?inviteRows[0]:inviteRows):(single?blockRows[0]:blockRows);
     return new Promise(resolve=>{
      const id=hang===table?null:setTimeout(()=>resolve(invite?{data,error:inviteError}:{data,error:blockError}),invite?inviteMs:blockMs);
      signal.addEventListener("abort",()=>{aborted.push([table,time]);if(!ignoreAbort){clearTimeout(id);resolve({data:null,error:{name:"AbortError"}});}},{once:true});
     });
   };
   const q={select:()=>q,eq:(key,v)=>{eqs[key]=v;return q;},in:(key,v)=>{ins[key]=v;return q;},gt:()=>q,order:()=>q,limit:n=>{limits.push([table,n]);return q;},
    abortSignal:s=>{signal=s;return q;},maybeSingle:()=>exec(true),then:(yes,no)=>exec(false).then(yes,no)};
    return q;
  }}
 };
 const run=vm.runInNewContext(source+"\n gystePollForegroundCall",context);
 const pending=()=>context.gysteIncomingQuery!==null;
 const reset=()=>{closed=true;context.gysteIncomingQuery?.abort();context.gysteIncomingQuery=null;};
 const flush=async()=>{for(let i=0;i<32;i++)await Promise.resolve();};
 const advance=async (target)=>{
  await flush();
  while(true){
   const next=[...timers].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];
   if(!next)break;
   const [id,t]=next;timers.delete(id);time=t.at;t.fn();await flush();
  }
  time=target;await flush();
 };
 return {run,pending,reset,advance,reads,shown,aborted,limits,context};
}
test("two checked 2.2-second reads show the right live call rather than dropping it at 3.8 seconds",async()=>{
 const x=lab();void x.run();await x.advance(4399);assert.equal(x.shown.length,0);
 await x.advance(4400);assert.deepEqual(x.shown,[[call,account,4400]]);
 assert.deepEqual(x.reads,[["gyste_call_invites",0],["gyste_blocks",2200]]);assert.equal(x.pending(),false);assert.equal(x.aborted.length,0);
});
test("valid slow first read retains the previous individual limit",async()=>{
 const x=lab({inviteMs:3700,blockMs:50});void x.run();await x.advance(3800);
 assert.equal(x.shown.length,1);assert.equal(x.shown[0][2],3750);
});
test("blocked caller or block query error stays silent, even on a slow valid invite",async()=>{
 for(const option of [{block:{blocked_id:caller}},{blockError:{name:"unavailable"}}]){
  const x=lab(option);void x.run();await x.advance(5500);
  assert.equal(x.reads.length,2);assert.equal(x.shown.length,0);assert.equal(x.pending(),false);
 }
});
test("invalid recipient or first read error never even checks the contact",async()=>{
 for(const option of [{recipient:caller},{inviteError:{name:"not available"}}]){
  const x=lab(option);void x.run();await x.advance(5500);
  assert.equal(x.reads.length,1);assert.equal(x.shown.length,0);
 }
});
test("elapsed server-stamped deadline aborts block stage and cannot surface a stale invite",async()=>{
 const x=lab({expires:4000,ignoreAbort:true});void x.run();await x.advance(4001);
 assert.equal(x.pending(),false);assert.equal(x.shown.length,0);assert.ok(x.aborted.some(x=>x[0]==="gyste_blocks"&&x[1]===4000));
 await x.advance(5800);assert.equal(x.shown.length,0);
});
test("per-stage and combined deadlines release the next poll even when a client ignores abort",async()=>{
 // r174: 10 s por consulta y 14 s por pasada (redes lentas, Cuba).
 const first=lab({hang:"gyste_call_invites",ignoreAbort:true});void first.run();await first.advance(9999);assert.equal(first.pending(),true);
 await first.advance(10001);assert.equal(first.pending(),false);
 const x=lab({inviteMs:6000,hang:"gyste_blocks",ignoreAbort:true});void x.run();await x.advance(13999);
 assert.equal(x.pending(),true);assert.equal(x.shown.length,0);
 await x.advance(14001);assert.equal(x.pending(),false);
 void x.run();await x.advance(14002);assert.deepEqual(x.reads.at(-1),["gyste_call_invites",14001]);
});
test("r174: a slow network (6 s + 5 s reads) still shows the live call",async()=>{
 const x=lab({inviteMs:6000,blockMs:5000});void x.run();await x.advance(10999);assert.equal(x.shown.length,0);
 await x.advance(11000);assert.deepEqual(x.shown,[[call,account,11000]]);assert.equal(x.aborted.length,0);
});
test("logout/reset drops the out-of-date pass while a read is in flight",async()=>{
 const x=lab({ignoreAbort:true});void x.run();await x.advance(2600);x.reset();
 assert.equal(x.pending(),false);await x.advance(4500);assert.equal(x.shown.length,0);
});
const older="00000000-0000-4000-8000-000000000004";
const other="00000000-0000-4000-8000-000000000005";
const invite=(id,from,ms=45000)=>({call_id:id,caller_id:from,recipient_id:account,status:"pending",video:true,expires_at:new Date(epoch+ms).toISOString()});
test("asks for at most five pending invites and checks all their callers in one block read",async()=>{
 const x=lab({rows:[invite(call,caller),invite(older,other)]});void x.run();await x.advance(5000);
 assert.deepEqual(x.limits,[["gyste_call_invites",5]]);assert.equal(x.reads.length,2);assert.deepEqual(x.shown,[[call,account,4400]]);
});
test("a newer invite from a blocked contact does not hide an older valid call",async()=>{
 const x=lab({rows:[invite(call,caller),invite(older,other)],blocks:[{blocked_id:caller}]});void x.run();await x.advance(5000);
 assert.deepEqual(x.shown,[[older,account,4400]]);
});
test("a newer invite already answered elsewhere does not hide an older valid call",async()=>{
 const x=lab({rows:[invite(call,caller),invite(older,other)],handled:id=>id===call});void x.run();await x.advance(5000);
 assert.deepEqual(x.shown,[[older,account,4400]]);
});
test("invalid or expired rows are skipped; only valid rows reach the block check",async()=>{
 const bad={...invite(call,caller),recipient_id:caller};
 const x=lab({rows:[bad,invite(other,caller,-1),invite(older,other)]});void x.run();await x.advance(5000);
 assert.deepEqual(x.shown,[[older,account,4400]]);
});
test("every candidate blocked stays silent",async()=>{
 const x=lab({rows:[invite(call,caller),invite(older,other)],blocks:[{blocked_id:caller},{blocked_id:other}]});void x.run();await x.advance(5000);
 assert.equal(x.shown.length,0);assert.equal(x.pending(),false);
});
test("a call already on screen stays put without another block read",async()=>{
 const x=lab({rows:[invite(call,caller),invite(older,other)]});x.context.gysteIncoming={uid:account,id:older};void x.run();await x.advance(5000);
 assert.equal(x.reads.length,1);assert.equal(x.shown.length,0);
});
if(process.env.GYSTE_FOREGROUND_BASELINE){
 const prior=readFileSync(process.env.GYSTE_FOREGROUND_BASELINE,"utf8").match(/async function gystePollForegroundCall\(\)\{[\s\S]*?(?=setInterval\(\(\)=>\{void gystePollForegroundCall)/)[0];
 test("comparative exact prior code: no alert for two 2.2-second reads",async()=>{
  const x=lab({source:prior});void x.run();await x.advance(5500);
  assert.equal(x.shown.length,0);assert.ok(x.aborted.some(x=>x[0]==="gyste_blocks"&&x[1]===3800));
 });
}

test("r176: a phone clock 2 minutes ahead or behind still shows the live call (server time)",async()=>{
 for(const phoneSkew of [120000,-120000]){
  const x=lab({phoneSkew});void x.run();await x.advance(4400);
  assert.deepEqual(x.shown,[[call,account,4400]],"skew "+phoneSkew);
 }
});
test("r176: an invite that expired by server time stays hidden even if the phone clock is behind",async()=>{
 const x=lab({phoneSkew:-120000,expires:-1000});void x.run();await x.advance(6000);assert.equal(x.shown.length,0);
});
