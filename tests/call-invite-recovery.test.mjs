import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountGysteGroupCalls} from '../gyste-calls-v02.mjs';

const uid='11111111-1111-4111-8111-111111111111',peer='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('private persisted invitation opens even when broadcast was missed; rejected invite is not reopened',async()=>{
 const nodes=new Map(), listeners=new Map(),intervals=new Map(),events=[];
 let next=1, row=null;
 const old=new Map();
 function mock(k,v){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
 const win={addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k)};
 const doc={hidden:false,visibilityState:'visible',body:{},addEventListener:()=>{},removeEventListener:()=>{}};
 mock('window',win);mock('document',doc);mock('navigator',{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[],getVideoTracks:()=>[],getAudioTracks:()=>[]})}});
 mock('RTCPeerConnection',class {});mock('MutationObserver',class{observe(){}disconnect(){}});
 mock('setInterval',(fn,ms)=>{const n=next++;intervals.set(n,{fn,ms});return n;});mock('clearInterval',n=>intervals.delete(n));
 const host={isConnected:true,querySelector(sel){if(!nodes.has(sel))nodes.set(sel,{hidden:true,disabled:false,textContent:'',srcObject:null});return nodes.get(sel);},dispatchEvent(e){events.push(e.type);}};
 const channel={on(){return this},subscribe(fn){fn('SUBSCRIBED');return this},send:async()=> 'ok'};
 const db={channel:()=>channel,removeChannel:async()=>{},from(table){
   if(table==='gyste_blocks')return{select(){return this},eq:async()=>({data:[]})};
   assert.equal(table,'gyste_call_invites');
   return{select(){return this},eq(){return this},gt(){return this},order(){return this},limit(){return this},maybeSingle:async()=>({data:row,error:null})};
 }};
 const node=n=>nodes.get('[data-call-'+n+']');
 try{
  mountGysteGroupCalls({db,uid,peer,host,valid:()=>true});
  await tick();
  assert.equal(node('audio').disabled,false);
  assert.equal(node('accept').hidden,true);
  row={call_id:id,caller_id:peer,recipient_id:uid,video:true,status:'pending',expires_at:new Date(Date.now()+30000).toISOString()};
  const poll=[...intervals.values()].find(x=>x.ms===4000);assert.ok(poll);
  poll.fn();await tick();await tick();
  assert.equal(node('accept').hidden,false);
  assert.match(node('status').textContent,/Videollamada entrante/);
  node('diag').onclick();await tick();
  assert.match(node('diagout').textContent,/Invitación recibida/);
  assert.match(node('diagout').textContent,/canal conectado/);
  node('reject').onclick();await tick();
  assert.equal(node('accept').hidden,true);
  poll.fn();await tick();await tick();
  assert.equal(node('accept').hidden,true);
  assert.ok(events.includes('gyste-call-rejected'));
  row={...row,call_id:'44444444-4444-4444-8444-444444444444',expires_at:new Date(Date.now()-1000).toISOString()};
  poll.fn();await tick();await tick();assert.equal(node('accept').hidden,true);
 }finally{listeners.get('pagehide')?.();for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}
});

test('active call remains mounted outside app across navigation, duplicate calls blocked, signout disposes',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const start=html.indexOf('let gysteCallSlot=null;'),end=html.indexOf('\nlet tab=',start);
 assert.ok(start>=0&&end>start);
 let disposes=0,plays=0;
 function element(){return {children:[],style:{},append(...nodes){for(const node of nodes){node.parent?.children.splice(node.parent.children.indexOf(node),1);node.parent=this;this.children.push(node);}},replaceChildren(){this.children=[];},remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1);},setAttribute(){}};}
 const body=element(),app=element(),host=element(),placeholder=element();body.append(app);app.append(host);
 host.querySelectorAll=()=>[{srcObject:{},play:async()=>{plays++;}}];host.querySelector=()=>null;
 const controller={busy:()=>true,dispose:()=>{disposes++;}};
 const context={document:{body,createElement:()=>element()},me:{id:uid},session:{user:{id:uid}},slot:{uid,peer,host,controller,dock:null},placeholder};
 runInNewContext(html.slice(start,end)+'\ngysteCallSlot=slot;',context);
 context.gysteCallPark();assert.equal(disposes,0);assert.equal(host.parent,context.slot.dock);assert.equal(context.slot.dock.parent,body);assert.equal(plays,1);
 app.replaceChildren();context.gysteCallPark();assert.equal(disposes,0);assert.equal(host.parent,context.slot.dock);
 assert.equal(context.gysteCallReplacePlaceholder(placeholder),true);assert.equal(placeholder.children.length,2);
 context.session=null;context.gysteCallPark();assert.equal(disposes,1);assert.equal(body.children.includes(context.slot.dock),false);
 assert.equal(context.gysteCallReplacePlaceholder(placeholder),false);
});
