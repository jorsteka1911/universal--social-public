import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountGysteGroupCalls} from '../gyste-calls-v02.mjs';

const uid='11111111-1111-4111-8111-111111111111',peer='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function stubNode(extra={}){
 return {hidden:true,disabled:false,textContent:'',srcObject:null,volume:1,muted:false,paused:false,
  setAttribute(){},before(){},addEventListener(){},removeEventListener(){},remove(){},...extra};
}


test('private persisted invitation opens even when broadcast was missed; rejected invite is not reopened',async()=>{
 const nodes=new Map(), listeners=new Map(),intervals=new Map(),events=[];
 let next=1, row=null;
 const old=new Map();
 function mock(k,v){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
 const win={addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k)};
 const doc={hidden:false,visibilityState:'visible',body:{},createElement:()=>stubNode(),addEventListener:()=>{},removeEventListener:()=>{}};
 mock('window',win);mock('document',doc);mock('navigator',{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[],getVideoTracks:()=>[],getAudioTracks:()=>[]})}});
 mock('RTCPeerConnection',class {});mock('MutationObserver',class{observe(){}disconnect(){}});
 mock('setInterval',(fn,ms)=>{const n=next++;intervals.set(n,{fn,ms});return n;});mock('clearInterval',n=>intervals.delete(n));
 const host={isConnected:true,querySelector(sel){if(!nodes.has(sel))nodes.set(sel,stubNode());return nodes.get(sel);},dispatchEvent(e){events.push(e.type);}};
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
 const context={window:{},document:{body,createElement:()=>element(),addEventListener(){}},me:{id:uid},session:{user:{id:uid}},slot:{uid,peer,host,controller,dock:null},placeholder};
 runInNewContext(html.slice(start,end)+'\ngysteCallSlot=slot;',context);
 context.gysteCallPark();assert.equal(disposes,0);assert.equal(host.parent,context.slot.dock);assert.equal(context.slot.dock.parent,body);assert.equal(plays,1);
 app.replaceChildren();context.gysteCallPark();assert.equal(disposes,0);assert.equal(host.parent,context.slot.dock);
 assert.equal(context.gysteCallReplacePlaceholder(placeholder),true);assert.equal(placeholder.children.length,2);
 context.session=null;context.gysteCallPark();assert.equal(disposes,1);assert.equal(body.children.includes(context.slot.dock),false);
 assert.equal(context.gysteCallReplacePlaceholder(placeholder),false);
});

test('stalled outbound camera recovered without stopping audio; disabled camera stays disabled',async()=>{
 const nodes=new Map(), listeners=new Map(),intervals=new Map(),handlers=new Map(),old=new Map(),created=[];
 let next=1,frames=12,cameraGets=0,stoppedAudio=0,stoppedVideo=0,replaced=0,pc;
 const audio={kind:'audio',enabled:true,stop(){stoppedAudio++;}};
 const camera=()=>({kind:'video',enabled:true,muted:false,readyState:'live',stop(){stoppedVideo++;this.readyState='ended';}});
 const first=camera();
 function stream(tracks){return {getTracks:()=>tracks.slice(),getVideoTracks:()=>tracks.filter(x=>x.kind==='video'),getAudioTracks:()=>tracks.filter(x=>x.kind==='audio'),removeTrack:t=>{tracks.splice(tracks.indexOf(t),1);},addTrack:t=>tracks.push(t)};}
 const media=stream([audio,first]);
 function mock(k,v){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
 mock('window',{addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k)});
 mock('document',{hidden:false,visibilityState:'visible',body:{},createElement(){const node=stubNode();created.push(node);return node;},addEventListener(){},removeEventListener(){}});
 mock('navigator',{mediaDevices:{getUserMedia:async opts=>{if(opts.audio===false){cameraGets++;return stream([camera()]);}return media;}}});
 mock('RTCPeerConnection',class{constructor(){pc=this;this.connectionState='new';this.senders=[];}addTrack(t){this.senders.push({track:t,replaceTrack:async n=>{const s=this.senders.find(x=>x.track.kind===n.kind);s.track=n;replaced++;}});}getSenders(){return this.senders;}getStats(){return Promise.resolve(new Map([['v',{type:'outbound-rtp',kind:'video',framesEncoded:frames}]]));}close(){this.connectionState='closed';}});
 mock('MutationObserver',class{observe(){}disconnect(){}});
 mock('setInterval',(fn,ms)=>{const n=next++;intervals.set(n,{fn,ms});return n;});mock('clearInterval',n=>intervals.delete(n));
 const host={isConnected:true,querySelector(sel){if(!nodes.has(sel))nodes.set(sel,stubNode({play:async()=>{}}));return nodes.get(sel);},dispatchEvent(){}};
 const channel={on(type,filter,fn){handlers.set(filter.event,fn);return this},subscribe(fn){fn('SUBSCRIBED');return this},send:async()=> 'ok'};
 const db={channel:()=>channel,removeChannel:async()=>{},from(table){if(table==='gyste_blocks')return{select(){return this},eq:async()=>({data:[]})};return{select(){return this},eq(){return this},gt(){return this},order(){return this},limit(){return this},maybeSingle:async()=>({data:null,error:null})};}};
 const node=n=>nodes.get('[data-call-'+n+']');
 try{
  mountGysteGroupCalls({db,uid,peer,host,valid:()=>true,externalInvite:{id,from:peer,video:true,status:'pending',expiresAt:Date.now()+40000}});
  await tick();await node('accept').onclick();await tick();
  assert.ok(pc);pc.connectionState='connected';pc.onconnectionstatechange();
  const watchdog=[...intervals.values()].find(x=>x.ms===5000);assert.ok(watchdog);
  for(let i=0;i<4;i++){watchdog.fn();await tick();await tick();}
  assert.equal(cameraGets,1);assert.equal(replaced,1);assert.equal(stoppedAudio,0);assert.equal(stoppedVideo,1);
  assert.equal(media.getAudioTracks()[0],audio);assert.notEqual(media.getVideoTracks()[0],first);
  node('cam').onclick();assert.equal(media.getVideoTracks()[0].enabled,false);
  for(let i=0;i<5;i++){watchdog.fn();await tick();}
  assert.equal(cameraGets,1);assert.equal(stoppedAudio,0);
  // Real engine: native low level is detectable but not changed mid-call.
  const remote=node('remote'), remoteAudio={kind:'audio',readyState:'live'};
  remote.volume=.03;remote.muted=true;remote.paused=true;
  let attempts=0;
  remote.play=async()=>{if(++attempts===1)throw new DOMException('Gesture required','NotAllowedError');remote.paused=false;};
  const remoteStream=stream([remoteAudio]);
  pc.ontrack({streams:[remoteStream],track:remoteAudio});await tick();
  assert.equal(created[0].hidden,false);assert.equal(remote.volume,.03);assert.equal(remote.muted,true);assert.equal(remote.paused,true);
  created[0].onclick();await tick();
  assert.equal(created[0].hidden,true);assert.equal(remote.volume,1);assert.equal(remote.muted,false);assert.equal(remote.paused,false);
  remote.volume=.03;remote.muted=true;
  handlers.get('group-v2')({payload:{id,from:peer,to:uid,kind:'end',v:2}});
  await tick();await tick();
  assert.equal(remote.srcObject,null);assert.equal(node('local').srcObject,null);
  assert.equal(remote.volume,1);assert.equal(remote.muted,false);
  assert.equal(created[0].hidden,true);assert.equal(stoppedAudio,1);
  assert.match(node('status').textContent,/finalizó la llamada/);
 }finally{listeners.get('pagehide')?.();for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}
});

test('ordinary media and Academy playback never pause streams in a call', async()=>{
 const {readFileSync}=await import('node:fs');const {runInNewContext}=await import('node:vm');
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const listener=html.split('\n').find(line=>line.startsWith('document.addEventListener("play",'));
 const academy=html.split('\n').find(line=>line.includes('document.querySelectorAll("video,audio")')&&!line.includes('addEventListener("play"'));
 assert.ok(listener&&academy);
 const academyPause=academy.match(/document\.querySelectorAll\("video,audio"\)\.forEach\(m=>\{[^}]+\}\);/)?.[0];
 assert.ok(academyPause);
 class HTMLMediaElement{constructor(srcObject){this.srcObject=srcObject;this.paused=true;}pause(){this.paused=true;}}
 const local=new HTMLMediaElement({}),remote=new HTMLMediaElement({}),feedA=new HTMLMediaElement(null),feedB=new HTMLMediaElement(null);
 const all=[local,remote,feedA,feedB];let play;
 const context={HTMLMediaElement,document:{querySelectorAll:()=>all,addEventListener:(_,fn)=>{play=fn;}}};
 runInNewContext(listener,context);
 for(const target of all){target.paused=false;play({target});}
 assert.deepEqual(all.map(m=>m.paused),[false,false,true,false]);
 runInNewContext(academyPause,context);
 assert.deepEqual(all.map(m=>m.paused),[false,false,true,true]);
});

// Use the actual receive dispatch and the real one-description gate, with a
// synthetic transport, to deliver a delayed SDP before the current one.
{
 const {readFileSync}=await import('node:fs');
 const {createCallSignalGate}=await import('../gyste-call-signal-gate.mjs');
 const {answerDecision}=await import('../gyste-call-reconnect-v01.mjs');
 const src=readFileSync(new URL('../gyste-calls-v02.mjs',import.meta.url),'utf8');
 const start=src.indexOf('  if((p.kind==="offer"||p.kind==="answer"||p.kind==="ice")&&!l.gate.accept');
 const validate=src.lastIndexOf('  if(p.kind==="offer"||p.kind==="answer"){',start);
 const end=src.indexOf('\n }\n // Mid-call block watch triggers',start);
 assert.ok(start>=0&&end>start);
 const dispatch=new (Object.getPrototypeOf(async()=>{}).constructor)(
  'p','l','uid','other','c','answerDecision','remoteDesc','desc','say',
  src.slice(validate>=0?validate:start,end)
 );
 async function receiving(kind,{round=2,ready=true}={}){
  const [self,other]=kind==='answer'?[uid,peer]:[peer,uid];
  const c={id},accepted=[];
  const l={offered:ready,remoteSet:false,localReady:ready,restartRound:round,
   gate:createCallSignalGate({selfId:self,peerId:other,callId:id,role:kind==='answer'?'caller':'callee'}),
   pc:{createAnswer:async()=>({}),setLocalDescription:async()=>{}}
  };
  return {accepted,l,async receive(round,sid){
   await dispatch({kind,round,sid,sdp:'v=0'},l,self,other,c,answerDecision,
    async(l,type)=>{accepted.push(type);l.remoteSet=true;},async()=>{},()=>{});
  }};
 }
 for(const kind of ['answer','offer']){
  test('late '+kind+' cannot consume the current ICE round gate',async()=>{
   const r=await receiving(kind);
   await r.receive(1,'old');
   assert.deepEqual(r.accepted,[]);
   await r.receive(2,'current');
   assert.deepEqual(r.accepted,[kind]);
   await r.receive(2,'duplicate');
   assert.deepEqual(r.accepted,[kind]);
  });
  test('initial unnumbered '+kind+' still works',async()=>{
   const r=await receiving(kind,{round:0});
   await r.receive(undefined,'initial');
   assert.deepEqual(r.accepted,[kind]);
  });
  test('early '+kind+' cannot consume the gate before local readiness',async()=>{
   const r=await receiving(kind,{round:0,ready:false});
   await r.receive(undefined,'early');
   assert.deepEqual(r.accepted,[]);
   r.l.offered=r.l.localReady=true;
   await r.receive(undefined,'ready');
   assert.deepEqual(r.accepted,[kind]);
  });
 }
}
