import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext,Script} from 'node:vm';
import {MessageChannel} from 'node:worker_threads';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const origin='https://gyste.test';
const uid='11111111-1111-4111-8111-111111111111',peer='22222222-2222-4222-8222-222222222222',callId='33333333-3333-4333-8333-333333333333',other='44444444-4444-4444-8444-444444444444';
const now=Date.now(),call={recipientId:uid,from:peer,callId,expiresAt:now+30000};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function fixture({row={status:'pending',video:true,expires_at:new Date(now+25000).toISOString()},supportsV2=true,badFocus=false}={}){
 let client,click,wait;
 const routes=[],tabs=[],queries=[],rpcs=[];
 const start=html.indexOf('const GYSTE_PUSH_CALL_ID='),end=html.indexOf('let recoveryUserId',start);
 const listenerStart=html.indexOf('navigator.serviceWorker?.addEventListener("message",e=>{'),listenerEnd=html.indexOf('\nvoid gysteFlushReceipts();',listenerStart);
 assert.ok(start>=0&&end>start&&listenerStart>=0&&listenerEnd>listenerStart);
 const ctx={
  URL,AbortController,setTimeout,clearTimeout,location:{origin},bootEpoch:1,me:null,session:null,chatUser:null,
  confirmNavigationDraft:()=>true,gysteCallSlot:null,
  goTab:(tab)=>routes.push(tab),navigator:{serviceWorker:{addEventListener:(_,fn)=>client=fn}},
  db:{from(table){queries.push(['table',table]);return{
   select(){return this},eq(k,v){queries.push([k,v]);return this},maybeSingle:async()=>({data:await row})};
  },rpc:async(...a)=>{rpcs.push(a);return{error:null};}}
 };
 const activate=(id=uid,process=true)=>ctx.fn.activate(id,process);
 // The same scope holds the real queue, route, consume and worker listener.
 runInNewContext(html.slice(start,end)+'\n'+html.slice(listenerStart,listenerEnd)+
  '\nfn={activate:(id,process)=>{me={id};session={user:{id}};gystePushReadyUid=id;return process?gysteRoutePushCall(true):null},take:gysteTakePushCall,queue:gysteQueuePushCall,route:gysteRoutePushCall,reset:gysteResetPushCallState};',ctx);
 const existing={url:origin+'/',async focus(){if(badFocus)throw new Error('client gone');return this;},
  postMessage(data,ports){if(supportsV2)client({data,ports,source:{scriptURL:origin+'/sw.js'}});}
 };
 const workerStart=sw.indexOf('function deliverCallToWindow(');
 assert.ok(workerStart>=0);
 runInNewContext(sw.slice(workerStart),{
  URL,MessageChannel,setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,30)),clearTimeout,
  self:{location:{origin},clients:{matchAll:async()=>[existing],openWindow:async url=>tabs.push(new URL(url))},addEventListener:(_,fn)=>click=fn},
  readPushDevice:async()=>({uid})
 });
 return {ctx,routes,tabs,queries,rpcs,activate,legacy(payload){client({data:{type:'GYSTE_CALL_INTENT',call:payload},source:{scriptURL:origin+'/sw.js'}});},
  async tap(action='accept',dest={type:'call',...call,video:true},recipient=uid){click({action,notification:{data:{uid:recipient,dest},close(){}},waitUntil:p=>{wait=p;}});await wait;await tick();}
 };
}

test('click while booting is acknowledged, then opens the verified invite without auto-answering',async()=>{
 const x=fixture();await x.tap();
 assert.equal(x.tabs.length,0);assert.equal(x.queries.length,0);assert.equal(x.ctx.chatUser,null);
 assert.equal(await x.activate(),true);assert.equal(x.ctx.chatUser,peer);
 assert.deepEqual(x.queries,[['table','gyste_call_invites'],['call_id',callId],['caller_id',peer],['recipient_id',uid]]);
 const verified=x.ctx.fn.take(uid,peer);
 assert.equal(verified.video,true);assert.equal(verified.autoAccept,false);assert.equal(verified.autoReject,false);
 assert.equal(x.ctx.fn.take(uid,peer),null);
});

test('legacy worker accepted after boot only when the authenticated invite exists; never auto-answers',async()=>{
 const x=fixture();x.legacy({...call,recipientId:undefined,accept:true});
 assert.equal(await x.activate(),true);
 assert.equal(x.ctx.fn.take(uid,peer).autoAccept,false);
 const y=fixture({row:null});y.legacy({...call,recipientId:undefined,accept:true});
 assert.equal(await y.activate(),false);assert.equal(y.ctx.chatUser,null);
});

test('recipient mismatch, expiration and non-pending invite do not open a chat',async()=>{
 const x=fixture();await x.tap();assert.equal(await x.activate(other),false);assert.equal(x.queries.length,0);
 assert.equal(x.ctx.fn.queue({...call,recipientId:other,expiresAt:now-5}),false);
 const y=fixture({row:{status:'cancelled',video:true,expires_at:new Date(now+10000).toISOString()}});
 await y.tap();assert.equal(await y.activate(),false);assert.equal(y.ctx.chatUser,null);
});

test('old page without V2 ACK, or disappearing client, fall back to a safe normal link',async()=>{
 for(const option of [{supportsV2:false},{badFocus:true}]){
  const x=fixture(option);await x.tap();
  assert.equal(x.tabs.length,1);
  const url=x.tabs[0];assert.equal(url.origin,origin);assert.equal(url.searchParams.get('para'),null);
  assert.equal(url.searchParams.get('llamada'),callId);assert.equal(url.searchParams.get('aceptar'),null);assert.equal(url.searchParams.get('rechazar'),null);
 }
});

test('live rejection uses authenticated RPC only from the same-origin worker',async()=>{
 const x=fixture();await x.activate(uid,false);await x.tap('reject');await tick();
 assert.equal(x.rpcs.length,1);assert.equal(x.rpcs[0][0],'gyste_call_invite_reject');assert.equal(x.rpcs[0][1].p_call_id,callId);assert.equal(x.routes.length,0);
 const y=fixture();await y.activate(uid,false);
 assert.equal(y.ctx.fn.queue({...call,reject:true}),true);assert.equal(await y.ctx.fn.route(),true);assert.equal(y.rpcs.length,0);
});

test('retries do not reopen or re-reject an invite, and clearing session discards the queued call',async()=>{
 const x=fixture();await x.activate(uid,false);
 await x.tap();await x.tap();assert.deepEqual(x.routes,['messages']);assert.equal(x.queries.length,4);
 await x.tap('reject');await x.tap('reject');assert.equal(x.rpcs.length,1);
 const y=fixture();await y.tap();y.ctx.fn.reset();assert.equal(await y.activate(other),false);assert.equal(y.queries.length,0);
});

test('an invite query completed after switching accounts cannot navigate the new account',async()=>{
 let release;
 const row=new Promise(resolve=>{release=resolve;});
 const x=fixture({row});await x.activate(uid,false);
 await x.tap();await tick();assert.equal(x.queries.length,4);
 x.ctx.fn.reset();await x.activate(other,false);
 release({status:'pending',video:true,expires_at:new Date(now+25000).toISOString()});await tick();await tick();
 assert.deepEqual(x.routes,[]);assert.equal(x.ctx.fn.take(other,peer),null);
});

test('main and worker scripts parse',()=>{
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new Script(m[1]);
 new Script(sw);
});
