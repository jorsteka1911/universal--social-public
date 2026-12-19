// r171 · B1 Continuidad de vídeo: memoria de posición al cambiar de pantalla (sin servidor).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {storeKey,cleanStore,remember,recall,forgetKey,lastPlaying,fmt,MAX_ENTRIES,TTL_MS} from "../gyste-continuidad-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const now=Date.parse("2026-12-19T12:00:00Z");
test("clave por cuenta y datos rotos u hostiles",()=>{
 assert.equal(storeKey("u1"),"gyste-video-pos-v1:u1");
 for(const bad of ["{roto",null,7,[],{"post:<img>:0":{t:5,at:now}},{"post:a:0":{t:"x",at:now}},{"otra:a":{t:5,at:now}}])assert.deepEqual(cleanStore(bad,now),{});
});
test("recuerda segundo, sonido y si sonaba; caduca a los 30 min; máx. 50",()=>{
 let s=remember(null,[{key:"post:abc:0",t:42.37,at:now,playing:true,muted:false}],now);
 assert.deepEqual(recall(s,"post:abc:0",now),{t:42.4,at:now,playing:true,muted:false});
 assert.equal(recall(s,"post:abc:0",now+TTL_MS+1),null);
 const many=Array.from({length:70},(_,i)=>({key:"post:p"+i+":0",t:5,at:now-i}));
 s=remember(null,many,now);assert.equal(Object.keys(s).length,MAX_ENTRIES);assert.ok("post:p0:0" in s&&!("post:p69:0" in s),"se quedan los más recientes");
});
test("último que sonaba, olvidar al terminar y formato de tiempo",()=>{
 let s=remember(null,[{key:"post:a:0",t:3,at:now-1000,playing:true},{key:"post:b:1",t:9,at:now,playing:false},{key:"post:c:0",t:7,at:now-10,playing:true}],now);
 assert.equal(lastPlaying(s,now).key,"post:c:0");
 s=forgetKey(s,"post:c:0",now);assert.equal(lastPlaying(s,now).key,"post:a:0");
 assert.equal(fmt(42.9),"0:42");assert.equal(fmt(3725),"1:02:05");assert.equal(fmt(-3),"0:00");
});
test("index: guarda al salir, retoma al volver, respeta la pausa y no usa la red",()=>{
 assert.match(html,/function shell\(content\)\{\n gysteSaveVideoPositions\(\);/);
 assert.match(html,/data-feed-video data-gyste-key="post:\$\{esc\(p\.id\)\}:\$\{i\}"/);
 assert.match(html,/gysteResumeVideos\(app\)/);
 assert.match(html,/v\.dataset\.gysteKey="post:"\+x\.key;\n gysteRestorePosition\(v,resumeAt,active\)/,"Reels");
 assert.match(html,/err\?\.name!=="NotAllowedError"/,"si la persona pausa, no se vuelve a reproducir solo");
 assert.match(html,/sessionStorage\.setItem\(m\.storeKey\(uid\)/);
 const fn=html.slice(html.indexOf("let gysteCont=null"),html.indexOf("// r154 · Solo se prepara"));
 assert.doesNotMatch(fn,/fetch\(|db\.|localStorage/);
 assert.match(html,/setInterval\(\(\)=>\{if\(document\.visibilityState==="visible"\)void gysteCheckForUpdate\(\);\},600000\)/,"aviso de actualización cada 10 min");
});
