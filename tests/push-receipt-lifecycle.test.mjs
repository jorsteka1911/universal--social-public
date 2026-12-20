import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { MessageChannel } from 'node:worker_threads';
import { setImmediate as nextTurn } from 'node:timers/promises';

const script=readFileSync(process.env.GYSTE_SW_UNDER_TEST || new URL('../sw.js',import.meta.url),'utf8');
const uid='10000000-0000-4000-8000-000000000001';
const deviceId='10000000-0000-4000-8000-000000000002';
const caller='10000000-0000-4000-8000-000000000003';
const callId='10000000-0000-4000-8000-000000000004';
const first='10000000-0000-4000-8000-000000000005';
const second='10000000-0000-4000-8000-000000000006';
const delay=()=>{let finish;const promise=new Promise(resolve=>{finish=resolve;});return {promise,finish};};
async function reached(predicate){
 for(let i=0;i<100;i++){if(predicate())return;await nextTurn();}
 assert.fail('Timed out waiting for mocked worker');
}

function worker(response,{shortTimeout=false,warm=false,failClient='',warmReply='opened',wait=0,deviceSkew=0,clock=()=>({ok:false,headers:{get:()=>null}}),activeDevice={uid,deviceId,preview:false}}={}){
 const listeners=new Map(),shown=[],posts=[],opened=[],messages=[],clockReads=[];
 class DeviceDate extends Date{static now(){return Date.now()+deviceSkew;}}
 const origin="https://gyste.example";
 const stores=new Map([
  ['settings',new Map([['active',activeDevice]])],
  ['pending',new Map()],['keys',new Map()],['dead',new Map()],
 ]);
 const db={
  close(){},
  transaction(name){
   const store=stores.get(name),tx={objectStore:()=>({
    get(key){return request(()=>store.get(key));},
    getAll(){return request(()=>[...store.values()]);},
    getAllKeys(){return request(()=>[...store.keys()].sort());},
    put(value){store.set(value.key,value);setImmediate(()=>tx.oncomplete?.());},
    delete(key){store.delete(key);setImmediate(()=>tx.oncomplete?.());},
   })};
   return tx;
  },
 };
 function request(read){const q={};setImmediate(()=>{q.result=read();q.onsuccess?.();});return q;}
 runInNewContext(script,{
  self:{addEventListener:(type,fn)=>listeners.set(type,fn),location:{origin},
   clients:{
    matchAll:async ()=>{
     if(failClient==='enumerate')throw Error('window enumeration failed');
     return warm?[{url:origin+'/',focus:async()=>{if(failClient==='focus')throw Error('tab no longer open');},
      postMessage:(m,ports)=>{if(failClient==='post')throw Error('tab no longer accepts messages');messages.push(m);if(!ports?.[0])return;const p=ports[0];if(warmReply)setTimeout(()=>{p.postMessage({state:warmReply});p.close();},wait);else p.close();}}]:[];
    },
    openWindow:async url=>{opened.push(url);},
   },
   registration:{
   showNotification:async (...args)=>{shown.push(args);},
  }},
  indexedDB:{open:()=>request(()=>db)}, URL, AbortController, MessageChannel, performance, Date:DeviceDate,
  setTimeout:shortTimeout?(fn,ms)=>setTimeout(fn,Math.min(ms,25)):setTimeout,clearTimeout,
  fetch:async (url,{body,signal,method,credentials,cache,redirect})=>{
   if(method==='HEAD'){clockReads.push([String(url),credentials,cache,redirect]);return clock(signal);}
   const args=JSON.parse(body);posts.push(args);return await response(args,signal);
  },
 });
 function emit(type,extra){
  let pending;
  listeners.get(type)({...extra,waitUntil(value){pending=value;}});
  assert.ok(pending,'worker must extend event lifetime');
  return pending;
 }
 return {
  push:(noticeId,patch={})=>emit('push',{data:{json:()=>({
   uid,deviceId,kind:'call',noticeId,call:{callId,from:caller,video:false,expiresAt:Date.now()+20000},
   receiptTokens:{received:'test-received-token',opened:'test-opened-token'},...patch,
  })}}),
  click:(action='accept',destPatch={},dataPatch={})=>emit('notificationclick',{action,notification:{close(){},data:{
   uid,deviceId,noticeId:first,openedToken:'test-opened-token',
   dest:{type:'call',callId,from:caller,video:false,expiresAt:Date.now()+20000,noticeId:first,...destPatch},...dataPatch,
  }}}),
  retry:()=>emit('message',{data:{type:'GYSTE_FLUSH_RECEIPTS'}}),
  changeDevice(value){stores.get('settings').set('active',value);},
  posts,shown,opened,messages,clockReads,pending:stores.get('pending'),dead:stores.get('dead'),
 };
}

test('incoming call is shown first, and receipt remains in push waitUntil without Background Sync',async()=>{
 const gate=delay(),w=worker(()=>gate.promise);
 let done=false;
 const run=w.push(first).then(()=>{done=true;});
 await reached(()=>w.posts.length===1);
 assert.equal(w.shown[0][0],'Llamada entrante');
 assert.equal(w.posts[0].receiptKind,'received');
 await nextTurn();
 assert.equal(done,false,'push waitUntil ended before the receipt response');
 gate.finish({status:200});
 await run;
 assert.equal(w.pending.size,0);
});

test('second receipt waits for its own attempt even if another flush already read IndexedDB',async()=>{
 const gate=delay(),w=worker(args=>args.noticeId===first?gate.promise:{status:200});
 const a=w.push(first);
 await reached(()=>w.posts.length===1);
 const b=w.push(second);
 await reached(()=>w.pending.size===2);
 gate.finish({status:200});
 await Promise.all([a,b]);
 assert.deepEqual(w.posts.map(p=>p.noticeId),[first,second]);
 assert.equal(w.pending.size,0);
});

test('stalled response aborts and leaves the receipt for the next legitimate wake',async()=>{
 let retry=false;
 const w=worker((_args,signal)=>retry?{status:200}:new Promise((resolve,reject)=>{
  assert.ok(signal);
  signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true});
 }),{shortTimeout:true});
 await w.push(first);
 assert.equal(w.shown.length,1);
 assert.equal(w.pending.size,1);
 retry=true;
 await w.retry();
 assert.equal(w.pending.size,0);
 assert.equal(w.posts.length,2);
});

test('an expired or different-account invitation is never rendered as an active call',async()=>{
 const w=worker(()=>({status:200}));
 await w.push(first,{uid:caller});
 assert.equal(w.shown.length,0);
 await w.push(second,{call:{callId,from:caller,video:false,expiresAt:Date.now()-4000}});
 assert.equal(w.shown[0][0],'Llamada perdida');
 assert.equal(w.shown[0][1].actions,undefined);
 assert.equal(w.posts.length,1);
});

for(const warm of [false,true]){
 test(`call click opens immediately while its receipt remains pending (warm=${warm})`,async()=>{
  const gate=delay(),w=worker(()=>gate.promise,{warm});
  let done=false;
  const run=w.click(warm?'reject':'accept').then(()=>{done=true;});
  try{
   await reached(()=>w.posts.length===1);
   await reached(()=>w.opened.length+w.messages.length===1);
   assert.equal(done,false,'waitUntil ended before the opened receipt finished');
   assert.equal(w.posts[0].receiptKind,'opened');
   if(warm){
    assert.equal(w.messages[0].type,'GYSTE_CALL_INTENT_V2');
    assert.equal(w.messages[0].call.recipientId,uid);
    assert.equal(w.messages[0].call.reject,true);
    assert.equal(w.messages[0].call.callId,callId);
   }else{
    const url=new URL(w.opened[0]);
    assert.equal(url.searchParams.get('llamada'),callId);
    assert.equal(url.searchParams.get('aceptar'),'1');
   }
  }finally{
   gate.finish({status:200});
   await run;
  }
  assert.equal(w.pending.size,0);
 });
}

for(const failClient of ['enumerate','focus','post']){
 test(`call goes to exact cold URL if tab cannot be used (${failClient})`,async()=>{
  const w=worker(()=>({status:200}),{warm:true,failClient});
  await w.click('reject');
  assert.equal(w.messages.length,0);
  assert.equal(w.opened.length,1);
  const url=new URL(w.opened[0]);
  assert.equal(url.origin,'https://gyste.example');
  assert.equal(url.searchParams.get('llamada'),callId);
  assert.equal(url.searchParams.get('de'),caller);
  assert.equal(url.searchParams.get('rechazar'),'1');
  assert.equal(url.searchParams.has('aceptar'),false);
  assert.equal(w.posts[0].deviceId,deviceId);
 });
}
for(const warm of [false,true]){
 test(`a click after call expiry opens notices without call metadata (warm=${warm})`,async()=>{
  const w=worker(()=>({status:200}),{warm});
  await w.click('accept',{expiresAt:Date.now()-1});
  assert.equal(w.posts[0].receiptKind,'opened');
  if(warm){
   assert.equal(w.messages[0].type,'GYSTE_OPEN_NOTICES');
   assert.equal(w.messages[0].call,undefined);
   assert.equal(w.opened.length,0);
  }else{
   assert.equal(w.opened[0],'https://gyste.example/?avisos=1');
  }
 });
}
for(const activeUid of [uid,caller]){
 test(`an old device cannot route, and the receipt uses the original device (same account=${activeUid===uid})`,async()=>{
  const w=worker(()=>({status:200}),{warm:true,activeDevice:{uid:activeUid,deviceId:second}});
  await w.click('reject');
  assert.equal(w.messages[0].type,'GYSTE_OPEN_NOTICES');
  assert.equal(w.messages[0].call,undefined);
  assert.equal(w.posts[0].deviceId,deviceId);
  assert.equal(w.posts[0].receiptKind,'opened');
 });
}
test('message keeps the exact private chat path after a stale tab throws',async()=>{
 const w=worker(()=>({status:200}),{warm:true,failClient:'focus'});
 await w.click('',{type:'chat'});
 assert.equal(w.opened[0],`https://gyste.example/?chat=${caller}`);
 assert.equal(w.messages.length,0);
});
for(const warmReply of ['', 'unready']){
 test(`unready or old tab falls back without replaying a call action (${warmReply||'no ACK'})`,async()=>{
  const w=worker(()=>({status:200}),{warm:true,warmReply,shortTimeout:true});
  await w.click('accept');
  assert.equal(w.messages.length,1);
  assert.equal(w.opened.length,1);
  const url=new URL(w.opened[0]);
  assert.equal(url.searchParams.get('llamada'),callId);
  assert.equal(url.searchParams.get('de'),caller);
  assert.equal(url.searchParams.has('aceptar'),false);
  assert.equal(url.searchParams.has('rechazar'),false);
  assert.equal(url.searchParams.has('para'),false);
 });
}
test('a different account focused in the old tab opens notices only',async()=>{
 const w=worker(()=>({status:200}),{warm:true,warmReply:'foreign'});
 await w.click('reject');
 assert.deepEqual(w.opened,['https://gyste.example/?avisos=1']);
 assert.equal(w.posts[0].deviceId,deviceId);
});
test('a device change while waiting for ACK hides the private URL',async()=>{
 const w=worker(()=>({status:200}),{warm:true,warmReply:'',shortTimeout:true});
 const running=w.click('accept');
 await reached(()=>w.messages.length===1);
 w.changeDevice({uid,deviceId:second,preview:false});
 await running;
 assert.deepEqual(w.opened,['https://gyste.example/?avisos=1']);
});
test('an invite that expires during the wait opens notices only',async()=>{
 const w=worker(()=>({status:200}),{warm:true,warmReply:'',shortTimeout:true});
 await w.click('accept',{expiresAt:Date.now()+20});
 assert.deepEqual(w.opened,['https://gyste.example/?avisos=1']);
});

function app({ready=true,signed=uid,source='https://gyste.example/sw.js',draft={},busy=false,storageFails=false,dropRoute=false,exp=Date.now()+20000,deadline=Date.now()+600}={}){
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const start=html.indexOf('function gysteOpenWarmPushCall('),end=html.indexOf('navigator.serviceWorker?.addEventListener("message",e=>{',start);
 assert.ok(start>=0&&end>start,'app must expose the actual warm handler in its entry point');
 const actions=[],stored=[],replies=[];
 let lastSaved=null;
 const box={URL,Date,tab:"feed",location:{origin:'https://gyste.example'},chatUser:null,
  session:signed?{user:{id:signed}}:null,me:signed?{id:signed}:null,
  gysteWarmCallReadyUid:ready?signed:null,gysteCallSlot:busy?{controller:{busy:()=>true}}:null,
  navigationDraftState:()=>draft,sessionStorage:{getItem:()=>lastSaved,removeItem:()=>{lastSaved=null;},setItem:(k,v)=>{if(storageFails)throw Error('no storage');stored.push([k,JSON.parse(v)]);lastSaved=v;}},
  goTab:(...args)=>{actions.push(args);if(!dropRoute)box.tab=args[0];},
  event:{source:{scriptURL:source},data:{call:{callId,from:caller,recipientId:uid,video:true,expiresAt:exp,dispatchDeadlineAt:deadline,accept:true}},
   ports:[{postMessage:m=>replies.push(m.state),close(){}}]}
 };
 runInNewContext(html.slice(start,end)+'\ngysteOpenWarmPushCall(event);',box);
 return {actions,stored,replies,finalSaved:lastSaved,chatUser:box.chatUser};
}
test('the real app listener acknowledges only after storing and routing an exact session-bound call',()=>{
 const x=app();
 assert.deepEqual(x.actions,[['messages',null,true]]);
 assert.deepEqual(x.replies,['opened']);
 assert.equal(x.stored[0][1].uid,uid);
 assert.equal(x.stored[0][1].callId,callId);
 assert.equal(x.stored[0][1].accept,true);
});
for(const [description,options,status] of [
 ['boot in progress',{ready:false},'unready'],
 ['no current session',{signed:null},'unready'],
 ['different account',{signed:second},'foreign'],
 ['other worker',{source:'https://tracker.example/sw.js'},'unready'],
 ['expired',{exp:Date.now()-1},'unready'],
 ['suspended past acknowledgment deadline',{deadline:Date.now()-1},'unready'],
 ['invalid deadline',{deadline:NaN},'unready'],
 ['draft',{draft:{text:true}},'unready'],
 ['live call',{busy:true},'unready'],
 ['storage blocked',{storageFails:true},'unready'],
]){
 test(`warm handler does not acknowledge navigation or remove state: ${description}`,()=>{
  const x=app(options);
  assert.deepEqual(x.actions,[]);
  assert.deepEqual(x.replies,[status]);
  assert.deepEqual(x.stored,[]);
 });
}

test('a synchronous navigation that never selects the chat restores the former state',()=>{
 const x=app({dropRoute:true});
 assert.deepEqual(x.actions,[['messages',null,true]]);
 assert.deepEqual(x.replies,['unready']);
 assert.equal(x.finalSaved,null);
 assert.equal(x.chatUser,null);
});

function verifyV2({row,error=null,change=false,hang=false}={}){
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const start=html.indexOf('async function gysteVerifyWarmCallInvitation('),end=html.indexOf('function gysteOpenWarmPushCall(',start);
 assert.ok(start>=0&&end>start);
 let active=true;
 const filters=[],db={from(table){
  assert.equal(table,'gyste_call_invites');
  const q={select(){return q;},eq(col,val){filters.push([col,val]);return q;},
   maybeSingle(){return hang?new Promise(()=>{}):Promise.resolve().then(()=>{if(change)active=false;return {data:row,error};});}};
  return q;
 }};
 const context={AbortController,Date,clearTimeout,setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,25)),db,uid,caller,isCurrent:()=>active,intent:{uid,callId,from:caller,video:true,expiresAt:Date.now()+20000,accept:true}};
 const result=runInNewContext(html.slice(start,end)+'\ngysteVerifyWarmCallInvitation(db,intent,uid,caller,isCurrent)',context);
 return {result,filters};
}
const liveRow=()=>({call_id:callId,caller_id:caller,recipient_id:uid,status:'pending',video:false,expires_at:new Date(Date.now()+12000).toISOString()});
test('V2 requires the exact authenticated pending row and trusts server media type',async()=>{
 const {result,filters}=verifyV2({row:liveRow()});
 assert.deepEqual(filters,[['call_id',callId],['caller_id',caller],['recipient_id',uid]]);
 const confirmed=await result;
 assert.equal(confirmed.id,callId);
 assert.equal(confirmed.video,false);
 assert.equal(confirmed.autoAccept,true);
 assert.equal(confirmed.expiresAt<=Date.now()+12000,true);
});
for(const [desc,options] of [
 ['no row',{}],
 ['rejected query',{row:liveRow(),error:{message:'unavailable'}}],
 ['different recipient',{row:{...liveRow(),recipient_id:second}}],
 ['different caller',{row:{...liveRow(),caller_id:second}}],
 ['different call',{row:{...liveRow(),call_id:second}}],
 ['already rejected',{row:{...liveRow(),status:'rejected'}}],
 ['expired at the server',{row:{...liveRow(),expires_at:new Date(Date.now()-1000).toISOString()}}],
 ['session changed during lookup',{row:liveRow(),change:true}],
 ['query never settles',{hang:true}],
]){
 test(`V2 never returns an automatic action for unconfirmed server state: ${desc}`,async()=>{
  assert.equal(await verifyV2(options).result,null);
 });
}

for(const state of ['stay','navigate','detach']){
 test(`call setup does not continue on a stale chat after the asynchronous V2 check (${state})`,async()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const start=html.indexOf('async function gysteVerifyWarmCallInvitation('),end=html.indexOf('function gysteOpenWarmPushCall(',start);
  const a=html.indexOf('const callOptions={db,uid,peer:target,host:callPanel'),b=html.indexOf('gysteBindInvitePersistence({db,host:callPanel',a);
  assert.ok(start>=0&&end>start&&a>=0&&b>a);
  const row=liveRow(),panel={isConnected:true};
  let active=true;
  const incoming=JSON.stringify({uid,callId,from:caller,video:true,expiresAt:Date.now()+20000,accept:true});
  const context={AbortController,clearTimeout,setTimeout,Date,uid,target:caller,me:{id:uid},session:{user:{id:uid}},
   valid:()=>active,gysteCallSlot:null,callPanel:panel,sessionStorage:{getItem:()=>incoming,removeItem(){}},
   db:{from(){const builder={select:()=>builder,eq:()=>builder,maybeSingle:()=>Promise.resolve().then(()=>{
    if(state==='navigate')active=false;
    if(state==='detach')panel.isConnected=false;
    return {data:row};
   })};return builder;}}
  };
  const reached=await runInNewContext(html.slice(start,end)+'\n(async()=>{'+html.slice(a,b)+'\nreturn callOptions;})()',context);
  if(state==='stay')assert.equal(reached?.externalInvite?.id,callId);
  else assert.equal(reached,undefined,'stale setup must return before accessing new chat DOM');
 });
}

const serverClock=()=>({ok:true,headers:{get:key=>key.toLowerCase()==='date'?new Date().toUTCString():null}});
test('worker with no open tab: phone ahead 2 minutes still shows a live call and accepts it',async()=>{
 const w=worker(()=>({status:200}),{deviceSkew:120000,clock:serverClock});
 await w.push(first);
 assert.equal(w.shown[0][0],'Llamada entrante');
 assert.equal(w.shown[0][1].actions[0].action,'accept');
 await w.click('accept');
 assert.equal(new URL(w.opened[0]).searchParams.get('aceptar'),'1');
 assert.deepEqual(w.clockReads,[['https://gyste.example/version.json','omit','no-store','error']]);
});
test('phone behind 2 minutes: server-expired push has no actions and click opens only notices',async()=>{
 const w=worker(()=>({status:200}),{deviceSkew:-120000,clock:serverClock});
 const expiresAt=Date.now()-10000;
 await w.push(first,{call:{callId,from:caller,video:false,expiresAt}});
 assert.equal(w.shown[0][0],'Llamada perdida');
 assert.equal(w.shown[0][1].actions,undefined);
 await w.click('accept',{expiresAt});
 assert.equal(w.opened[0],'https://gyste.example/?avisos=1');
});
test('clock timeout falls back and does not read the clock for unrelated notifications',async()=>{
 const w=worker(()=>({status:200}),{shortTimeout:true,clock:(signal)=>new Promise((_r,reject)=>signal.addEventListener('abort',()=>reject(new Error('timeout')),{once:true}))});
 await w.push(first,{kind:'test'});
 assert.equal(w.clockReads.length,0);
 await w.push(second);
 assert.equal(w.clockReads.length,1);
 assert.equal(w.shown[1][0],'Llamada entrante');
});
test('switching accounts while checking the clock never exposes the previous call',async()=>{
 const gate=delay(),w=worker(()=>({status:200}),{clock:()=>gate.promise});
 const p=w.push(first);
 await reached(()=>w.clockReads.length===1);
 w.changeDevice({uid:caller,deviceId,preview:true});
 gate.finish(serverClock());
 await p;
 assert.equal(w.shown.length,0);
 assert.equal(w.posts.length,0);
});
