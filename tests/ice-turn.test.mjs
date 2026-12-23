import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {cleanIceServers,loadIce,currentIce,hasTurn,resetIce,DEFAULT_ICE} from "../gyste-ice-v01.mjs";
const require=createRequire(import.meta.url);
const handler=require("../api/turn.js");
function res(){const r={h:{},code:0,body:null,setHeader(k,v){r.h[k]=v;},status(c){r.code=c;return r;},json(b){r.body=b;return r;}};return r;}
test("default ICE is free STUN only (Google + Cloudflare), no TURN",()=>{
 resetIce();assert.equal(hasTurn(),false);
 assert.deepEqual(currentIce()[0].urls,["stun:stun.l.google.com:19302","stun:stun.cloudflare.com:3478"]);
 assert.ok(Object.isFrozen(DEFAULT_ICE));
});
test("cleanIceServers rejects bad urls, javascript: and TURN without credentials",()=>{
 assert.equal(cleanIceServers("x"),null);
 assert.equal(cleanIceServers([{urls:"javascript:alert(1)"}]),null);
 assert.equal(cleanIceServers([{urls:"turn:relay.example.com:443"}]),null);
 assert.equal(cleanIceServers([{urls:"turn:relay.example.com:443\nx",username:"a",credential:"b"}]),null);
 const ok=cleanIceServers([{urls:["turns:relay.example.com:443?transport=tcp","https://evil"],username:"u",credential:"c",extra:1}]);
 assert.deepEqual(ok,[{urls:["turns:relay.example.com:443?transport=tcp"],username:"u",credential:"c"}]);
});
test("loadIce: server failure keeps STUN; valid TURN is added and STUN kept",async()=>{
 resetIce();
 assert.equal(hasTurn(await loadIce({fetchImpl:async()=>{throw new Error("offline");}})),false);
 resetIce();
 assert.equal(hasTurn(await loadIce({fetchImpl:async()=>({ok:false})})),false);
 resetIce();
 const list=await loadIce({fetchImpl:async()=>({ok:true,json:async()=>({iceServers:[{urls:"turn:relay.example.com:80",username:"u",credential:"c"}]})})});
 assert.equal(hasTurn(list),true);
 assert.ok(list.some(s=>s.urls.includes("stun:stun.cloudflare.com:3478")));
 resetIce();
});
test("api/turn without configuration returns STUN only, cacheable, no secrets",async()=>{
 const r=res();await handler({method:"GET",headers:{}},r,{env:{},fetch:async()=>{throw new Error("must not fetch");}});
 assert.equal(r.code,200);assert.equal(r.body.turn,false);
 assert.equal(JSON.stringify(r.body).includes("credential"),false);
 assert.match(r.h["Cache-Control"],/public/);
});
test("api/turn with Metered config returns TURN with private no-store cache",async()=>{
 let asked="";
 const r=res();await handler({method:"GET",headers:{origin:"https://gyste-app.vercel.app"}},r,{env:{METERED_TURN_DOMAIN:"gyste.metered.live",METERED_TURN_API_KEY:"abcdefgh1234"},fetch:async(u,o)=>{asked=u;assert.equal(o.redirect,"error");return {ok:true,json:async()=>[{urls:"turns:global.relay.metered.ca:443?transport=tcp",username:"u",credential:"c"}]};}});
 assert.equal(asked,"https://gyste.metered.live/api/v1/turn/credentials?apiKey=abcdefgh1234");
 assert.equal(r.body.turn,true);assert.equal(r.h["Cache-Control"],"private, no-store");
});
test("api/turn rejects foreign origins, other methods and non-Metered domains",async()=>{
 let r=res();await handler({method:"GET",headers:{origin:"https://evil.example"}},r,{env:{}});assert.equal(r.code,403);
 r=res();await handler({method:"POST",headers:{}},r,{env:{}});assert.equal(r.code,405);
 r=res();await handler({method:"GET",headers:{}},r,{env:{METERED_TURN_DOMAIN:"evil.example.com",METERED_TURN_API_KEY:"abcdefgh1234"},fetch:async()=>{throw new Error("must not fetch");}});
 assert.equal(r.body.turn,false);
});
test("calls module uses currentIce and index busts its cache",async()=>{
 const call=await readFile(new URL("../gyste-calls-v02.mjs",import.meta.url),"utf8");
 assert.match(call,/new RTCPeerConnection\(\{iceServers:currentIce\(\)\}\)/);
 assert.doesNotMatch(call,/iceServers:\[\{urls:"stun:stun\.l\.google\.com:19302"\}\]/);
 const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/gyste-calls-v02\.mjs\?v=r215-invite-fallback/);
});
test("api/turn with own coturn returns 1 h HMAC credentials, preferred over Metered",async()=>{
 const crypto=await import("node:crypto");
 const r=res();const now=Date.parse("2026-12-19T12:00:00Z");
 await handler({method:"GET",headers:{}},r,{now,env:{TURN_URLS:"turns:turn.gyste.example:443?transport=tcp, javascript:x",TURN_SHARED_SECRET:"0123456789abcdef0123",METERED_TURN_DOMAIN:"gyste.metered.live",METERED_TURN_API_KEY:"abcdefgh1234"},fetch:async()=>{throw new Error("must not fetch");}});
 const t=r.body.iceServers[1];
 assert.equal(r.body.turn,true);assert.deepEqual(t.urls,["turns:turn.gyste.example:443?transport=tcp"]);
 assert.equal(t.username,String(now/1000+3600)+":gyste");
 assert.equal(t.credential,crypto.createHmac("sha1","0123456789abcdef0123").update(t.username).digest("base64"));
 assert.equal(JSON.stringify(r.body).includes("0123456789abcdef0123"),false,"secret never sent");
 assert.equal(r.h["Cache-Control"],"private, no-store");
});
test("api/turn ignores a short coturn secret",async()=>{
 const r=res();await handler({method:"GET",headers:{}},r,{env:{TURN_URLS:"turn:t.example.org:3478",TURN_SHARED_SECRET:"short"}});
 assert.equal(r.body.turn,false);
});
