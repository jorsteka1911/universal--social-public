import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {preparePhoneBell,playPhoneBell,PHONE_BELL_URL,PHONE_BELL_REPEAT_MS} from '../gyste-call-bell-v01.mjs';
test('the first context loads the real bell once, plays a single copy and cleans up',async()=>{
 const nodes=new Set();let starts=0,loads=0,disconnected=0;
 const source={connect(){},disconnect(){disconnected++;},start(){starts++;}};
 const ctx={state:"running",destination:{},async decodeAudioData(){return {duration:2.377};},createBufferSource(){return source;}};
 const fetchAudio=async path=>{assert.equal(path,PHONE_BELL_URL);loads++;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(16)};};
 assert.equal(playPhoneBell(ctx,nodes),false);
 const p=preparePhoneBell(ctx,fetchAudio);assert.equal(p,preparePhoneBell(ctx,fetchAudio));await p;
 assert.equal(loads,1);assert.equal(playPhoneBell(ctx,nodes),true);assert.equal(playPhoneBell(ctx,nodes),false);
 assert.equal(starts,1);assert.ok(source.buffer.duration*1000<PHONE_BELL_REPEAT_MS);
 source.onended();assert.equal(nodes.size,0);assert.equal(disconnected,1);
});
test('both the live incoming engine and the public test use the credited bell module',async()=>{
 const call=await readFile(new URL('../gyste-calls-v02.mjs',import.meta.url),'utf8');
 const demo=await readFile(new URL('../prueba-timbre.html',import.meta.url),'utf8');
 const asset=await readFile(new URL('..'+PHONE_BELL_URL,import.meta.url));
 const attribution=await readFile(new URL('../audio-gyste/timbre-telefonico.LICENSE.txt',import.meta.url),'utf8');
 assert.match(call,/playPhoneBell\(ringContext,ringNodes,incoming\)/);
 assert.match(demo,/playPhoneBell\(ctx,nodes\)/);
 assert.ok(asset.length<28000&&asset.length>14000);assert.match(attribution,/CianMcCann/);
 assert.match(attribution,/creativecommons\.org\/licenses\/by-sa\/3\.0/);
 const own=await readFile(new URL('../audio-gyste/timbre-gyste-r175.LICENSE.txt',import.meta.url),'utf8');
 assert.match(PHONE_BELL_URL,/timbre-gyste-r175\.mp3$/);assert.match(own,/Timbre telefónico de GYSTE/);
});

test('a live incoming invitation rings the recorded asset through the currently mounted chat',async()=>{
 const {mountGysteGroupCalls}=await import('../gyste-calls-v02.mjs');
 const uid="11111111-1111-4111-8111-111111111111",peer="22222222-2222-4222-8222-222222222222";
 const id="33333333-3333-4333-8333-333333333333",saved=new Map(),nodes=new Map();
 let starts=0,stops=0,selectedURL=null,callsToOscillator=0;
 const set=(k,v)=>{saved.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});};
 class AC{constructor(){this.state="running";this.destination={};}
  decodeAudioData(){return Promise.resolve({duration:2.377});}
  createBufferSource(){return {connect(){},disconnect(){},start(){starts++;},stop(){stops++;}};}
  createOscillator(){callsToOscillator++;throw Error("Legacy oscillator should not ring incoming");}
  close(){return Promise.resolve();}
 }
 const win={AudioContext:AC,addEventListener(){},removeEventListener(){}};
 const makeNode=()=>({hidden:true,disabled:false,textContent:'',srcObject:null,volume:1,muted:false,
  setAttribute(){},before(){},addEventListener(){},removeEventListener(){},remove(){}});
 const doc={hidden:false,body:{},createElement:makeNode,addEventListener(){},removeEventListener(){}};
 set("window",win);set("document",doc);set("navigator",{mediaDevices:{getUserMedia(){}},vibrate(){}});
 set("fetch",async url=>{selectedURL=url;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(16)};});
 set("RTCPeerConnection",class {});set("MutationObserver",class{observe(){}disconnect(){}});
 const host={isConnected:true,querySelector(sel){if(!nodes.has(sel))nodes.set(sel,makeNode());return nodes.get(sel);},dispatchEvent(){}};
 const ch={on(){return this;},subscribe(cb){cb("SUBSCRIBED");return this;},send:async()=> "ok"};
 const db={channel:()=>ch,removeChannel:async()=>{},from(table){if(table==="gyste_blocks")return{select(){return this;},eq:async()=>({data:[]})};
  return {select(){return this},eq(){return this},gt(){return this},order(){return this},limit(){return this},maybeSingle:async()=>({data:null})};}};
 let mounted;try{
  mounted=mountGysteGroupCalls({db,host,uid,peer,valid:()=>true,externalInvite:{id,from:peer,expiresAt:Date.now()+45000,status:"pending",video:false}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(selectedURL,PHONE_BELL_URL);assert.equal(starts,1);assert.equal(callsToOscillator,0);
  assert.equal(nodes.get("[data-call-accept]").hidden,false);
  mounted.dispose();mounted=null;assert.equal(stops,1);
 }finally{mounted?.dispose();for(const [k,d] of saved)d?Object.defineProperty(globalThis,k,d):delete globalThis[k];}
});

test('outgoing waiting audio uses the same bell at reduced gain, with no synthetic beep',async()=>{
 const {PHONE_RINGBACK_LEVEL}=await import('../gyste-call-bell-v01.mjs');
 let levelNode,disconnected=0;
 const source={connect(out){levelNode=out;},disconnect(){disconnected++;},start(){}};
 const ctx={state:"running",destination:{},decodeAudioData:async()=>({duration:2.377}),
  createBufferSource:()=>source,createGain:()=>({gain:{value:1},connect(){},disconnect(){disconnected++;}}),
  createOscillator(){throw Error("Oscillators are not the ringback");}};
 await preparePhoneBell(ctx,async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(16)}));
 const nodes=new Set();assert.equal(playPhoneBell(ctx,nodes,false),true);
 assert.equal(levelNode.gain.value,PHONE_RINGBACK_LEVEL);assert.equal(PHONE_RINGBACK_LEVEL,.75);
 source.onended();assert.equal(disconnected,2);assert.equal(nodes.size,0);
 const call=await readFile(new URL('../gyste-calls-v02.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(call,/createOscillator/);
});
