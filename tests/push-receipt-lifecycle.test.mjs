import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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

function worker(response,{shortTimeout=false,warm=false,failClient='',activeDevice={uid,deviceId,preview:false}}={}){
 const listeners=new Map(),shown=[],posts=[],opened=[],messages=[];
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
      postMessage:m=>{if(failClient==='post')throw Error('tab no longer accepts messages');messages.push(m);}}]:[];
    },
    openWindow:async url=>{opened.push(url);},
   },
   registration:{
   showNotification:async (...args)=>{shown.push(args);},
  }},
  indexedDB:{open:()=>request(()=>db)}, URL, AbortController,
  setTimeout:shortTimeout?(fn,ms)=>setTimeout(fn,Math.min(ms,25)):setTimeout,clearTimeout,
  fetch:async (_url,{body,signal})=>{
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
  posts,shown,opened,messages,pending:stores.get('pending'),dead:stores.get('dead'),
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
    assert.equal(w.messages[0].type,'GYSTE_CALL_INTENT');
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
