import test from "node:test";
import assert from "node:assert/strict";
import {nativeCallLinkId,resolveNativeCallLink} from "../gyste-native-call-link.mjs";

const call="8d27cdca-fd81-4d96-bb13-123123123121";
const uid="8610a45f-942e-4748-803c-123123123122";
const caller="8aee84de-aa10-41e4-8c29-123123123123";
const hash="#gyste-llamada="+call;
const time=Date.parse("2026-12-17T17:00:00Z");
const valid={call_id:call,recipient_id:uid,caller_id:caller,status:"pending",
 video:true,expires_at:new Date(time+45000).toISOString()};
const connection=(result,seen=[])=>({from(table){seen.push(["table",table]);return{
 select(fields){seen.push(["fields",fields]);return this;},
 eq(key,value){seen.push([key,value]);return this;},
 abortSignal(signal){seen.push(["signal",signal]);return this;},
 maybeSingle(){return Promise.resolve(result);}
};}});
const defaults={hash,uid,active:()=>true,now:()=>time};

test("only the exact opaque fragment is accepted; no credentials or routes",()=>{
 assert.equal(nativeCallLinkId(hash),call);
 for(const wrong of ["#access_token=secret","#gyste-llamada=../../x",hash+"&aceptar=1",hash+"/other",hash+"%20"])
  assert.equal(nativeCallLinkId(wrong),null);
});
test("queries both exact invitation and recipient, never auto-accepts",async()=>{
 const seen=[];
 const open=await resolveNativeCallLink({...defaults,db:connection({data:valid},seen)});
 assert.deepEqual(seen.filter(x=>["call_id","recipient_id"].includes(x[0])),[["call_id",call],["recipient_id",uid]]);
 assert.deepEqual(open,{uid,id:call,from:caller,video:true,status:"pending",expiresAt:time+45000,autoAccept:false,autoReject:false});
});
test("closed, foreign, ambiguous, expired and invalid responses never open",async()=>{
 for(const data of [null,{...valid,recipient_id:caller},{...valid,caller_id:uid},{...valid,call_id:caller},
      {...valid,status:"accepted"},{...valid,status:"rejected"},{...valid,status:"cancelled"},{...valid,video:"true"},
      {...valid,expires_at:new Date(time).toISOString()},{...valid,expires_at:new Date(time+65000).toISOString()}])
  assert.equal(await resolveNativeCallLink({...defaults,db:connection({data})}),null);
 assert.equal(await resolveNativeCallLink({...defaults,db:connection({error:{code:"many"}})}),null);
});
test("account change mid-read discards the old result",async()=>{
 let alive=true,done;
 const promise=new Promise(resolve=>{done=resolve;});
 const result=resolveNativeCallLink({...defaults,active:()=>alive,db:connection(promise)});
 alive=false;done({data:valid});assert.equal(await result,null);
});
test("lookup times out and aborts even if the SDK promise does not settle",async()=>{
 const seen=[];
 const result=await resolveNativeCallLink({...defaults,waitMs:5,db:connection(new Promise(()=>{}),seen)});
 assert.equal(result,null);
 assert.equal(seen.find(x=>x[0]==="signal")[1].aborted,true);
});
