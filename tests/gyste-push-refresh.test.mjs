import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html=readFileSync(process.env.GYSTE_TEST_HTML||"index.html","utf8");
const start=html.indexOf("async function bindPhonePush(uid)");
const end=html.indexOf("\n}",start)+2;
assert(start>=0&&end>start,"Expected bindPhonePush in the real entry point");
const handler=html.slice(start,end);
const uid="a0000000-0000-4000-8000-000000000001";
const deviceId="a0000000-0000-4000-8000-000000000002";

async function exercise(mode){
 const buttons={on:{},off:{},preview:{},status:{},local:{}};
 for(const node of Object.values(buttons))node.isConnected=true;
 let active={uid,deviceId,preview:false};
 let unsubs=0,localSubs=0,delivered=0;
 const sends=[],me={id:uid},session={user:{id:uid},access_token:"synthetic"};
 const notification={permission:"granted",requestPermission:async()=>"granted"};
 const newSub=id=>({endpoint:id,options:{applicationServerKey:new Uint8Array([5]).buffer},
  toJSON:()=>({endpoint:id,keys:{p256dh:"synthetic",auth:"synthetic"}}),
  unsubscribe:async()=>{unsubs++;if(mode!=="unsubscribe-still-present")browserSub=null;return true;}});
 let browserSub=newSub("stale");
 const registration={update:async()=>{},pushManager:{
  getSubscription:async()=>browserSub,
  subscribe:async()=>{localSubs++;browserSub=newSub("replacement");return browserSub;}
 }};
 const ctx={window:{isSecureContext:true,Notification:{},PushManager:{},indexedDB:{}},Notification:notification,
  navigator:{serviceWorker:{ready:Promise.resolve(registration),getRegistration:async()=>registration,register:async()=>registration}},
  document:{getElementById:id=>buttons[id.replace("push-phone-","")]},setTimeout:()=>0,clearTimeout:()=>{},
  pushDeviceStore:async(write=false,value=null)=>{if(write)active=value;return active;},
  pushAPI:async payload=>{
   if(!payload)return {publicKey:"key"};
   sends.push(payload);
   if(payload.action==="unsubscribe")return {};
   if(mode==="healthy"){delivered++;return {accepted:true};}
   if(mode==="generic")return {accepted:false,code:"test_failed"};
   if(mode==="429")throw Error("HTTP 429");
   if(sends.length===1){
    if(mode==="off")active=null;
    if(mode==="switch"||mode==="switch-accepted"){me.id="different";session.user.id="different";}
    if(mode==="switch-accepted"){delivered++;return {accepted:true};}
    if(mode==="replace"){active={uid,deviceId:"different-device",preview:false};}
    if(mode==="new-endpoint"){browserSub=newSub("other-tab");}
    if(mode==="permission-revoked")notification.permission="denied";
    return {accepted:false,code:"subscription_expired"};
   }
   if(mode==="still-expired")return {accepted:false,code:"subscription_expired"};
   delivered++;return {accepted:true};
  },
  pushKeyBytes:()=>new Uint8Array([5]),
  gysteEnsureDeviceKey:async()=>"synthetic-key",
  me,session,gysteLogoutBusy:false,indexedDB:{},
  crypto:{randomUUID:()=>{throw Error("Unexpected new device identity");}}
 };
 await vm.runInNewContext(handler+"\nbindPhonePush(me.id)",ctx);
 await buttons.on.onclick();
 return {sends,unsubs,localSubs,delivered,text:buttons.status.textContent};
}

test("a 404/410 expired provider result replaces the local endpoint once with the same account preferences and one test notification",async()=>{
 const x=await exercise("expired");
 assert.equal(x.unsubs,1);assert.equal(x.localSubs,1);assert.equal(x.delivered,1);
 assert.deepEqual(x.sends.map(v=>v.endpoint),["stale","replacement"]);
 assert(x.sends.every(v=>v.action==="subscribe"&&v.deviceId===deviceId&&v.preview===false&&v.devicePublicKey==="synthetic-key"));
 assert.match(x.text,/El servidor aceptó/);
});

test("a second expiry is terminal for this click, without another attempt",async()=>{
 const x=await exercise("still-expired");
 assert.equal(x.sends.length,2);assert.equal(x.localSubs,1);assert.equal(x.delivered,0);
 assert.match(x.text,/volvió a rechazar/);
});

test("normal test delivery never replaces the endpoint",async()=>{
 const x=await exercise("healthy");
 assert.equal(x.sends.length,1);assert.equal(x.unsubs,0);assert.equal(x.localSubs,0);assert.equal(x.delivered,1);
});

for(const mode of ["generic","429","off","switch","replace","new-endpoint","permission-revoked"]){
 test(mode+" never rotates the endpoint or repeats the notice",async()=>{
  const x=await exercise(mode);
  assert.equal(x.sends.length,1);assert.equal(x.unsubs,0);assert.equal(x.localSubs,0);assert.equal(x.delivered,0);
 });
}
test("a non-removed subscription never triggers another registration",async()=>{
 const x=await exercise("unsubscribe-still-present");
 assert.equal(x.unsubs,1);assert.equal(x.localSubs,0);assert.equal(x.sends.length,1);assert.equal(x.delivered,0);
});

test("a successful registration that races an account switch cleans up the old device without renewing it",async()=>{
 const x=await exercise("switch-accepted");
 assert.deepEqual(x.sends.map(v=>v.action),["subscribe","unsubscribe"]);
 assert.equal(x.sends[1].deviceId,deviceId);
 assert.equal(x.localSubs,0);
 assert.equal(x.unsubs,0);
});
