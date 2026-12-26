import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import vm from "node:vm";
const engine=readFileSync(new URL("../gyste-calls-v02.mjs",import.meta.url),"utf8");
const sendSource=engine.match(/ async function send\(c,to,kind,[\s\S]*?(?= const tell=)/)?.[0];
assert.ok(sendSource);
test("a delayed SDP send cannot transmit after its negotiation round changes",async()=>{
 let resume,transmitted=0,current=true;
 const c={id:"call"},st={ready:true,ch:{send:async()=>{transmitted++;return "ok"}}};
 const ctx={alive:()=>true,call:c,uid:"a",waitReady:()=>new Promise(r=>resume=r),crypto:{randomUUID:()=>"sid"}};
 const send=vm.runInNewContext(sendSource+"\n send",ctx);
 const pending=send(c,"b","answer",{round:1,sdp:"synthetic"},()=>current);
 current=false;resume(st);await assert.rejects(pending,/Canal no disponible/);assert.equal(transmitted,0);
 current=true;const fresh=send(c,"b","answer",{round:2,sdp:"synthetic"},()=>current);
 resume(st);await fresh;assert.equal(transmitted,1);
});
