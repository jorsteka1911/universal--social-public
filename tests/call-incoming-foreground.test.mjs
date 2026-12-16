import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createIncomingForeground,readIncomingInvite} from '../gyste-incoming-foreground.mjs';
function fixture(){
 const A='10000000-0000-0000-0000-000000000001', B='10000000-0000-0000-0000-000000000002', id='10000000-0000-0000-0000-000000000003';
 const state={uid:A,visible:true,online:true,busy:false};
 let now=1000,row={call_id:id,caller_id:B,recipient_id:A,video:false,status:'pending',expires_at:new Date(3500).toISOString()}, banner=null, reads=0, override=null, blocked=false;
 const routes=[]; const timers=new Map();
 const engine=createIncomingForeground({context:()=>state,read:async(...a)=>{reads++;return override?override(...a):[row];},now:()=>now,
  render:(value,open,dismiss)=>{banner=value?{value,open,dismiss}:null;},route:v=>{if(blocked)return false;routes.push(v);},
  setTimer:(fn,delay)=>{const key=Symbol();timers.set(key,{at:now+delay,fn});return key;},clearTimer:key=>timers.delete(key)});
 return {state,engine,A,B,id,routes,get reads(){return reads},get banner(){return banner},get row(){return row},set row(v){row=v},
  override:fn=>{override=fn;},block:val=>{blocked=val;},advance:value=>{now+=value;for(const [k,item] of timers)if(item.at<=now){timers.delete(k);item.fn();}}};
}
test('first poll in Inicio or another chat presents manual launcher only once',async()=>{
 const f=fixture();f.state.excludeCaller=f.id;await f.engine.poll();const b=f.banner;
 assert.ok(b);assert.deepEqual(f.routes,[]);await f.engine.poll();assert.equal(f.banner,b);
 b.open();assert.equal(f.routes.length,1);assert.equal(f.routes[0].accept,false);assert.equal(f.routes[0].reject,false);
 await f.engine.poll();assert.equal(f.banner,null);
});
test('existing caller chat suppressed; refusal to abandon draft preserves banner',async()=>{
 const f=fixture();f.state.excludeCaller=f.B;await f.engine.poll();assert.equal(f.banner,null);
 f.state.excludeCaller=null;await f.engine.poll();assert.ok(f.banner);f.block(true);f.banner.open();assert.ok(f.banner);
 f.banner.dismiss();await f.engine.poll();assert.equal(f.banner,null);assert.deepEqual(f.routes,[]);
});
test('hidden and offline prevent network reads; request is cancelled; follows single in-flight',async()=>{
 const f=fixture();f.state.visible=false;await f.engine.poll();assert.equal(f.reads,0);
 f.state.visible=true;f.state.online=false;await f.engine.poll();assert.equal(f.reads,0);
 let signal,resolve; f.override((uid,now,s)=>{signal=s;return new Promise(r=>{resolve=r;});});
 f.state.online=true;const pending=f.engine.poll();await f.engine.poll();assert.equal(f.reads,1);
 f.state.visible=false;f.engine.sync();assert.equal(signal.aborted,true);resolve([f.row]);await pending;assert.equal(f.banner,null);
});
test('old account response and clicks are ignored after session change',async()=>{
 const f=fixture();await f.engine.poll();const b=f.banner;
 let resolve; f.override(()=>new Promise(r=>{resolve=r;}));const pending=f.engine.poll();
 f.state.uid=f.B;await f.engine.poll();assert.equal(f.reads,2);b.open();assert.deepEqual(f.routes,[]);resolve([f.row]);await pending;
 f.override(null);await f.engine.poll();assert.equal(f.banner,null);
});
test('banner expires without new reads, cancelled rows or old clicks cannot open',async()=>{
 const f=fixture();await f.engine.poll();const b=f.banner;f.advance(2501);assert.equal(f.banner,null);b.open();assert.deepEqual(f.routes,[]);
 await f.engine.poll();assert.equal(f.banner,null);
 f.row={...f.row,expires_at:new Date(13000).toISOString(),status:'cancelled'};await f.engine.poll();assert.equal(f.banner,null);
});
test('query uses only the bounded authorized recipient path',async()=>{
 const f=fixture(),calls=[],query={then:resolve=>resolve({data:[f.row]})};
 for(const fn of ['select','eq','gt','order','limit','abortSignal'])query[fn]=(...args)=>(calls.push([fn,...args]),query);
 const signal=new AbortController().signal;
 const row=await readIncomingInvite({from:t=>(calls.push(['from',t]),query)},f.A,1000,signal);
 assert.deepEqual(row,[f.row]);assert.deepEqual(calls.map(c=>c[0]),['from','select','eq','eq','gt','order','limit','abortSignal']);
 assert.deepEqual(calls[2],['eq','recipient_id',f.A]);assert.deepEqual(calls[3],['eq','status','pending']);assert.deepEqual(calls[6],['limit',5]);assert.equal(calls[7][1],signal);
});

test('dismissed or already-open newest caller does not mask an older invite',async()=>{
 const f=fixture(),older={...f.row,caller_id:'10000000-0000-0000-0000-000000000004',call_id:'10000000-0000-0000-0000-000000000005'};
 f.override(()=>[f.row,older]);f.state.excludeCaller=f.B;await f.engine.poll();
 assert.equal(f.banner.value.callId,older.call_id);
 f.state.excludeCaller=null;await f.engine.poll();assert.equal(f.banner.value.callId,f.id);
 f.banner.dismiss();await f.engine.poll();assert.equal(f.banner.value.callId,older.call_id);
});
