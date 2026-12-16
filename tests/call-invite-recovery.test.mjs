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
 let played=0,vibrations=0,signalled=0;
 win.AudioContext=class{state="running";currentTime=1;destination={};
  createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){played++},stop(){}};}
  createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){}}};}
  async close(){}};
 const doc={hidden:false,visibilityState:'visible',body:{},addEventListener:()=>{},removeEventListener:()=>{}};
 mock('window',win);mock('document',doc);mock('navigator',{vibrate:()=>{vibrations++;},mediaDevices:{getUserMedia:async()=>({getTracks:()=>[],getVideoTracks:()=>[],getAudioTracks:()=>[]})}});
 mock('RTCPeerConnection',class {});mock('MutationObserver',class{observe(){}disconnect(){}});
 mock('setInterval',(fn,ms)=>{const n=next++;intervals.set(n,{fn,ms});return n;});mock('clearInterval',n=>intervals.delete(n));
 const host={isConnected:true,querySelector(sel){if(!nodes.has(sel))nodes.set(sel,{hidden:true,disabled:false,textContent:'',srcObject:null});return nodes.get(sel);},dispatchEvent(e){events.push(e.type);}};
 const channel={on(){return this},subscribe(fn){fn('SUBSCRIBED');return this},send:async()=>{signalled++;return 'ok';}};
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
  await node('test-ring').onclick();
  assert.equal(played,6);
  assert.equal(vibrations,0);
  assert.equal(signalled,0);
  assert.match(node('status').textContent,/Prueba de timbre/);
  row={call_id:id,caller_id:peer,recipient_id:uid,video:true,status:'pending',expires_at:new Date(Date.now()+30000).toISOString()};
  const poll=[...intervals.values()].find(x=>x.ms===4000);assert.ok(poll);
  poll.fn();await tick();await tick();
  assert.equal(node('accept').hidden,false);
  assert.match(node('status').textContent,/Videollamada entrante/);
  assert.equal(played,12);assert.ok(vibrations>0);assert.equal(node('test-ring').disabled,true);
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
 const nodes=new Map(), listeners=new Map(),intervals=new Map(),handlers=new Map(),old=new Map();
 let next=1,frames=12,cameraGets=0,stoppedAudio=0,stoppedVideo=0,replaced=0,pc;
 const audio={kind:'audio',enabled:true,stop(){stoppedAudio++;}};
 const camera=()=>({kind:'video',enabled:true,muted:false,readyState:'live',stop(){stoppedVideo++;this.readyState='ended';}});
 const first=camera();
 function stream(tracks){return {getTracks:()=>tracks.slice(),getVideoTracks:()=>tracks.filter(x=>x.kind==='video'),getAudioTracks:()=>tracks.filter(x=>x.kind==='audio'),removeTrack:t=>{tracks.splice(tracks.indexOf(t),1);},addTrack:t=>tracks.push(t)};}
 const media=stream([audio,first]);
 function mock(k,v){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
 mock('window',{addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k)});
 mock('document',{hidden:false,visibilityState:'visible',body:{},addEventListener(){},removeEventListener(){}});
 mock('navigator',{mediaDevices:{getUserMedia:async opts=>{if(opts.audio===false){cameraGets++;return stream([camera()]);}return media;}}});
 mock('RTCPeerConnection',class{constructor(){pc=this;this.connectionState='new';this.senders=[];}addTrack(t){this.senders.push({track:t,replaceTrack:async n=>{const s=this.senders.find(x=>x.track.kind===n.kind);s.track=n;replaced++;}});}getSenders(){return this.senders;}getStats(){return Promise.resolve(new Map([['v',{type:'outbound-rtp',kind:'video',framesEncoded:frames}]]));}close(){this.connectionState='closed';}});
 mock('MutationObserver',class{observe(){}disconnect(){}});
 mock('setInterval',(fn,ms)=>{const n=next++;intervals.set(n,{fn,ms});return n;});mock('clearInterval',n=>intervals.delete(n));
 const host={isConnected:true,querySelector(sel){if(!nodes.has(sel))nodes.set(sel,{hidden:true,disabled:false,textContent:'',srcObject:null,play:async()=>{}});return nodes.get(sel);},dispatchEvent(){}};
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

test('after offline, network and foreground signals share one ICE restart and watchdog',async()=>{
 const nodes=new Map(), listeners=new Map(), dl=new Map(), timers=new Map(), signals=[],saved=new Map();
 let counter=0, pc, unblock, holdRestart, updateChannel;const events={};
 function mock(k,v){saved.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
 const win={addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k)};
 const doc={hidden:false,visibilityState:'visible',body:{},addEventListener:(k,v)=>dl.set(k,v),removeEventListener:k=>dl.delete(k)};
 const net={onLine:true,mediaDevices:{getUserMedia:async()=>({getTracks:()=>[],getVideoTracks:()=>[],getAudioTracks:()=>[]})}};
 mock('window',win);mock('document',doc);mock('navigator',net);
 mock('RTCPeerConnection',class{constructor(){pc=this;this.connectionState='new';this.restarts=0;}
  addTrack(){} close(){this.connectionState='closed';}
  restartIce(){this.restarts++;}
  async createOffer(){return {sdp:'v=0'};}
  async setLocalDescription(x){this.localDescription=x;}
  async setRemoteDescription(x){(this.answers??=[]).push(x.sdp);}
 });
 mock('MutationObserver',class{observe(){}disconnect(){}});
 mock('setInterval',()=>++counter);mock('clearInterval',()=>{});
 mock('setTimeout',(fn,ms)=>{const n=++counter;timers.set(n,{fn,ms});return n;});mock('clearTimeout',n=>timers.delete(n));
 const run=(ms)=>{const item=[...timers].find(([,x])=>x.ms===ms);assert.ok(item,'expected timer '+ms);timers.delete(item[0]);item[1].fn();};
 const count=ms=>[...timers.values()].filter(x=>x.ms===ms).length;
 const host={isConnected:true,querySelector(sel){if(!nodes.has(sel))nodes.set(sel,{hidden:true,disabled:false,textContent:'',srcObject:null,play:async()=>{}});return nodes.get(sel);},dispatchEvent(){}};
 const channel={on(_event,{event},fn){events[event]=fn;return this},subscribe(fn){updateChannel=fn;fn('SUBSCRIBED');return this},async send({payload}){
  signals.push(payload.kind);if(payload.kind==='restart'&&holdRestart)await holdRestart;return 'ok';
 }};
 const db={channel:()=>channel,removeChannel:async()=>{},from(table){
   if(table==='gyste_blocks')return{select(){return this},eq:async()=>({data:[]})};
   return{select(){return this},eq(){return this},gt(){return this},order(){return this},limit(){return this},maybeSingle:async()=>({data:null,error:null})};
 }};
 let ctl;
 try{
  ctl=mountGysteGroupCalls({db,host,uid,peer,valid:()=>true,externalInvite:{id,from:peer,expiresAt:Date.now()+45000,status:'pending',video:false}});
  await nodes.get('[data-call-accept]').onclick();
  pc.connectionState='connected';pc.onconnectionstatechange();
  listeners.get('online')();assert.equal(count(2500),0);
  net.onLine=false;pc.connectionState='disconnected';pc.onconnectionstatechange();assert.equal(count(2500),0);
  updateChannel('TIMED_OUT');assert.equal(pc.connectionState,'disconnected');assert.equal(count(30000),1);
  net.onLine=true;listeners.get('online')();assert.equal(count(2500),0);
  updateChannel('SUBSCRIBED');assert.equal(count(30000),0);
  listeners.get('online')();listeners.get('online')();dl.get('visibilitychange')();assert.equal(count(2500),1);
  holdRestart=new Promise(r=>{unblock=r;});run(2500);await tick();
  listeners.get('online')();pc.onconnectionstatechange();dl.get('visibilitychange')();
  assert.equal(count(5000),0);assert.equal(signals.filter(x=>x==='restart').length,1);
  unblock();holdRestart=null;await tick();assert.equal(pc.restarts,1);assert.equal(count(5000),1);
  listeners.get('online')();assert.equal(count(5000),1,'the supervision timer is not duplicated');
  const answer=(round,sid)=>events["group-v2"]({payload:{id,from:peer,to:uid,kind:"answer",v:2,round,sid,sdp:"v=0 round "+round}});
  answer(0,"old-round");await tick();assert.equal(pc.answers?.length??0,0);
  answer(1,"current-round");await tick();assert.deepEqual(pc.answers,["v=0 round 1"]);
  net.onLine=false;pc.connectionState='connecting';run(5000);assert.equal(count(5000),0);
  net.onLine=true;listeners.get('online')();assert.equal(count(5000),1);
  run(5000);await tick();assert.equal(pc.restarts,2);
  pc.connectionState='connected';pc.onconnectionstatechange();assert.equal(count(10000),0);
  ctl.dispose();assert.equal(listeners.has('online'),false);
 } finally {
  ctl?.dispose();
  for(const [k,d] of saved)d?Object.defineProperty(globalThis,k,d):delete globalThis[k];
 }
});

test('same bounded three-pulse audio serves incoming calls and the user test',async()=>{
 const {playCallTone,RING_REPEAT_MS}=await import('../gyste-call-ring-v01.mjs');
 const starts=[],stops=[],levels=[],nodes=new Set();
 const ctx={state:'running',currentTime:3,destination:{},createOscillator(){return {frequency:{},connect(){},disconnect(){},start(t){starts.push(t)},stop(t){stops.push(t)}};},createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime:(v)=>levels.push(v),linearRampToValueAtTime(){}}};}};
 assert.equal(playCallTone(ctx,nodes,true),true);
 assert.equal(nodes.size,6);assert.deepEqual(starts.map(x=>Math.round(x*100)),[300,300,342,342,384,384]);
 assert.ok(Math.abs(levels.reduce((sum,v)=>sum+v,0)/3-.94)<1e-10);
 assert.ok(Math.max(...stops)<3+RING_REPEAT_MS/1000);
 assert.equal(playCallTone(ctx,nodes,true),false);
 for(const osc of nodes)osc.onended();
 assert.equal(nodes.size,0);
 ctx.state='suspended';assert.equal(playCallTone(ctx,nodes,true),false);
});
