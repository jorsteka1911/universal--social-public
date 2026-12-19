import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const src=html.match(/var gysteClockSkew=0[\s\S]*?window\.gysteNoteServerDate=gysteNoteServerDate;/)?.[0];
assert.ok(src,"r176 clock helpers are served");

function load({phoneOffset=0,headerDate,fail=false,rtt=200}={}){
 let real=Date.UTC(2026,11,19,18,0,0,250);const appended=[];
 const DateF=class extends Date{static now(){return real+phoneOffset;}};
 DateF.parse=Date.parse;
 const ctx={Date:DateF,Math,Number,AbortController,setTimeout:()=>0,clearTimeout:()=>{},window:{},
  document:{getElementById:()=>null,createElement:()=>({style:{},setAttribute(){},append(){},remove(){}}),body:{append:x=>appended.push(x)}},
  fetch:async(url,opts)=>{assert.match(url,/^\/version\.json\?clock=/);assert.equal(opts.method,"HEAD");assert.equal(opts.cache,"no-store");
   if(fail)throw new Error("offline");real+=rtt;
   const d=headerDate??new Date(real-rtt/2).toUTCString();return {headers:{get:k=>k==="date"?d:null}};}};
 vm.runInNewContext(src+"\nthis.api={now:gysteServerNow,sync:gysteSyncServerClock,skew:()=>gysteClockSkew};",ctx);
 return {...ctx.api,appended,real:()=>real};
}

test("a phone 2 minutes ahead is corrected to server time and warned once",async()=>{
 const x=load({phoneOffset:120000});await x.sync();
 assert.ok(Math.abs(x.now()-x.real())<1500,String(x.now()-x.real()));assert.equal(x.appended.length,1);
 await x.sync();assert.equal(x.appended.length,1);
});
test("a phone 3 minutes behind is corrected too",async()=>{
 const x=load({phoneOffset:-180000});await x.sync();assert.ok(Math.abs(x.now()-x.real())<1500);
});
test("a correct clock (under 3 s off) is left alone and not warned",async()=>{
 const x=load({phoneOffset:1200});await x.sync();assert.equal(x.skew(),0);assert.equal(x.appended.length,0);
});
test("no network or a broken Date header keeps the phone clock and allows a retry",async()=>{
 const a=load({phoneOffset:120000,fail:true});await a.sync();assert.equal(a.skew(),0);
 const b=load({phoneOffset:120000,headerDate:"basura"});await b.sync();assert.equal(b.skew(),0);
});
test("the existing version check measures the clock passively: no extra request",async()=>{
 const x=load({phoneOffset:120000});let calls=0;
 const real=Date.UTC(2026,11,19,18,0,0);
 const ctx2={...x};void ctx2;
 // gysteNoteServerDate is what the updater calls with its own response
 const src2=src+"\nthis.api={note:gysteNoteServerDate,now:gysteServerNow,sync:gysteSyncServerClock};";
 const DateF=class extends Date{static now(){return real+120000;}};DateF.parse=Date.parse;
 const c={Date:DateF,Math,Number,AbortController,setTimeout:()=>0,clearTimeout:()=>{},window:{},document:{getElementById:()=>null,createElement:()=>({style:{},setAttribute(){},append(){},remove(){}}),body:{append(){}}},fetch:async()=>{calls++;throw Error("no")}};
 vm.runInNewContext(src2,c);
 assert.equal(c.api.note(new Date(real).toUTCString(),real+120000-100,real+120000+100),true);
 await c.api.sync();assert.equal(calls,0);assert.ok(Math.abs(c.api.now()-real)<1500);
});
