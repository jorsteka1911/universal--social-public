import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createForegroundRing} from '../gyste-foreground-ring.mjs';
function setup(){
 const ctx={state:"running"};let valid=true,timer,resolve,hold=false;const log=[];
 const node={stop(){log.push("stop")}};
 const ring=createForegroundRing({context:()=>ctx,prepare:()=>hold?new Promise(r=>resolve=r):Promise.resolve(),play:(_ctx,nodes,incoming)=>{assert.equal(incoming,true);nodes.add(node);log.push("play");},
 vibrate:x=>{log.push(x);return true;},valid:()=>valid,setTimer:fn=>(timer=fn,1),clearTimer:()=>{timer=null;}});
 return {ring,ctx,log,tick:()=>timer?.(),hold:()=>{hold=true},release:()=>resolve?.(),invalidate:()=>{valid=false}};
}
const flush=()=>new Promise(r=>setImmediate(r));
test('one foreground bell, no overlap, stopped on handoff',async()=>{
 const x=setup(),invite={from:"a"};x.ring.set(invite);await flush();
 x.ring.set(invite);x.tick();await flush();
 assert.deepEqual(x.log,[[440,120,440],"play"]);
 x.ring.stop();x.tick();await flush();assert.deepEqual(x.log,[[440,120,440],"play","stop",0]);
});
test('late decode cannot play after handoff or expiry',async()=>{
 const x=setup();x.hold();x.ring.set({});await flush();x.ring.stop();x.release();await flush();assert.ok(!x.log.includes("play"));
 const y=setup();y.hold();y.ring.set({});await flush();y.invalidate();y.release();await flush();assert.ok(!y.log.includes("play"));
});
test('gesture-unlocked shared context begins audio on next pulse',async()=>{
 const x=setup();x.ctx.state="suspended";x.ring.set({});await flush();assert.ok(!x.log.includes("play"));
 x.ctx.state="running";x.tick();await flush();assert.ok(x.log.includes("play"));
});
