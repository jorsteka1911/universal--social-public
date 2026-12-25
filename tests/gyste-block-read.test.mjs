import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import vm from "node:vm";
const source=readFileSync(new URL("../gyste-calls-v02.mjs",import.meta.url),"utf8").match(/ function invalidateBlockRead\(\)[\s\S]*?(?= const isBlocked=)/)?.[0];
assert.ok(source);
function setup(){
 let alive=true,reads=[],aborts=0;
 const ctx={blockedAt:0,blockEpoch:0,blockRead:null,blocked:new Set(),uid:"a",alive:()=>alive,uuid:()=>true,AbortController,Date,
  setTimeout:(f,ms)=>setTimeout(f,ms===10000?25:ms),clearTimeout,
  db:{from(table){assert.equal(table,"gyste_blocks");let signal;
    const q={select(){return q},eq(k,v){assert.equal(k,"blocker_id");assert.equal(v,"a");return q},abortSignal(s){signal=s;return q;},then(resolve){reads.push(resolve);signal.addEventListener("abort",()=>aborts++,{once:true});}};return q;
  }}};
 const {refresh,invalidate}=vm.runInNewContext(source+"\n({refresh:refreshBlocked,invalidate:invalidateBlockRead})",ctx);
 return {ctx,refresh,invalidate,reads,aborts:()=>aborts,signOut:()=>{alive=false;invalidate();}};
}
const tick=()=>new Promise(r=>setImmediate(r));
test("single block read times out; retry succeeds; late stale result cannot alter cache",async()=>{
 const x=setup(),p=x.refresh(true),q=x.refresh();await tick();assert.equal(x.reads.length,1);
 assert.equal(await p,false);assert.equal(await q,false);assert.equal(x.aborts(),1);assert.equal(x.ctx.blockedAt,0);
 const retry=x.refresh();await tick();assert.equal(x.reads.length,2);
 x.reads[1]({data:[{blocked_id:"b"}],error:null});assert.equal(await retry,true);assert.deepEqual([...x.ctx.blocked],["b"]);
 x.reads[0]({data:[],error:null});await tick();assert.deepEqual([...x.ctx.blocked],["b"]);
 assert.equal(await x.refresh(),true);assert.equal(x.reads.length,2);
});
test("block changes invalidate old pending reads and require a new confirmed response",async()=>{
 const x=setup(),old=x.refresh(true);await tick();x.invalidate();const fresh=x.refresh(true);await tick();
 assert.equal(await old,false);assert.equal(x.reads.length,2);
 x.reads[0]({data:[],error:null});x.reads[1]({data:[{blocked_id:"b"}],error:null});
 assert.equal(await fresh,true);assert.deepEqual([...x.ctx.blocked],["b"]);
 x.invalidate();const last=x.refresh(true);await tick();x.signOut();x.reads[2]({data:[],error:null});assert.equal(await last,false);assert.deepEqual([...x.ctx.blocked],["b"]);
});
