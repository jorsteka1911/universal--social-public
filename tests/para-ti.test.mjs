import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {words,storageKey,cleanDwell,addDwell,mutualIds,scorePage} from "../gyste-para-ti-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const src=readFileSync(new URL("../gyste-para-ti-v01.mjs",import.meta.url),"utf8");
const A="aaaaaaaa-0000-0000-0000-000000000001",B="bbbbbbbb-0000-0000-0000-000000000002",C="cccccccc-0000-0000-0000-000000000003";
const now=Date.parse("2026-12-19T12:00:00Z");
const post=(id,user_id,extra={})=>({id,user_id,content:"",created_at:"2026-12-18T12:00:00Z",likes:0,...extra});

test("words ignora acentos, palabras cortas, repetidas y comunes",()=>{
 assert.deepEqual(words("Calistenia CALISTÉNIA para hoy flexiones 2026"),["calistenia","flexiones"]);
 assert.deepEqual(words(null),[]);
 assert.equal(storageKey("u1"),"gyste-para-ti-v1:u1");
});
test("cleanDwell resiste datos rotos u hostiles",()=>{
 for(const bad of ["{roto",null,42,[],"null",{authors:"x",words:7}])assert.deepEqual(cleanDwell(bad),{authors:{},words:{}});
 const c=cleanDwell({authors:{[A]:5000,"<script>":9,[B]:-3,[C]:Infinity,__proto__x:1},words:{"calistenia":1e12,"a b":4}});
 assert.deepEqual(Object.keys(c.authors),[A]);
 assert.equal(c.words.calistenia,600000);
 assert.equal(c.words["a b"],undefined);
});
test("addDwell limita a 60 s por vista y a 200 personas",()=>{
 let s=addDwell(null,post("p",A,{content:"flexiones barra"}),999999);
 assert.equal(s.authors[A],60000);assert.ok(s.words.flexiones>0);
 assert.deepEqual(addDwell(s,post("p",A),0),cleanDwell(s));
 const many={authors:{}};for(let i=0;i<500;i++)many.authors[`dddddddd-0000-0000-0000-${String(i).padStart(12,"0")}`]=1000+i;
 assert.equal(Object.keys(addDwell(many,post("p",A),2000).authors).length,200);
});
test("mutualIds devuelve solo amigos mutuos",()=>{
 assert.deepEqual(mutualIds(new Set([A,B]),[B,C]),[B]);
 assert.deepEqual(mutualIds(null,undefined),[]);
});
test("scorePage sube a la persona en la que te detienes y explica por qué",()=>{
 const ranked=[post("1",B),post("3",A),post("2",C)].map(p=>({post:p,reason:"Reciente."}));
 const out=scorePage(ranked,{dwell:{authors:{[A]:50000}},now,userId:"me"});
 assert.equal(out[0].post.id,"3");
 assert.equal(out[0].reason,"Sueles detenerte en las publicaciones de esta persona.");
 assert.equal(out.length,3);assert.ok(out.every(x=>!("score" in x)&&!("i" in x)));
});
test("scorePage: comentarios dan razón clara; descubrimiento se queda en su sitio",()=>{
 const D="dddddddd-0000-0000-0000-000000000004";
 const ranked=[{post:post("1",A),reason:"r"},{post:post("2",B),reason:"Descubre",discovery:true},{post:post("3",C),reason:"r"},{post:post("4",D),reason:"r"},{post:post("5",A),reason:"r"}];
 const out=scorePage(ranked,{comments:new Map([["3",20]]),now});
 assert.equal(out[1].post.id,"2");assert.equal(out[1].reason,"Descubre");
 assert.equal(out[0].post.id,"3");assert.equal(out[0].reason,"Muchas personas la están comentando.");
});
test("scorePage evita dos seguidas de la misma persona cuando hay alternativa",()=>{
 const ranked=[post("1",A),post("2",A),post("3",B)].map(p=>({post:p,reason:""}));
 const out=scorePage(ranked,{dwell:{authors:{[A]:60000}},now});
 assert.deepEqual(out.map(x=>x.post.user_id),[A,B,A]);
 assert.deepEqual(scorePage([],{}),[]);
});
test("el módulo no escribe en la base de datos ni envía el tiempo visto",()=>{
 assert.doesNotMatch(src,/\.(insert|upsert|update|rpc|from)\s*\(|\bfetch\s*\(|sendBeacon|XMLHttpRequest|WebSocket/);
});
test("Mi Círculo: pestaña, preferencia y consulta solo de lectura",()=>{
 assert.match(html,/data-filter="circle"[^>]*>(🫂 )?Mi Círculo</);
 assert.match(html,/queryMode==="circle"\)q=q\.in\("user_id",\[\.\.\.new Set\(\[me\.id,\.\.\.gysteCircle\]\)\]\)/);
 assert.match(html,/from\("gyste_follows"\)\.select\("follower_id"\)\.eq\("followed_id",me\.id\)/);
 assert.match(html,/Tu círculo está empezando/);
 assert.match(html,/gyste-para-ti-v01\.mjs\?v=r169/);
 assert.match(html,/name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}/);
});
test("trackFeedDwell nunca guarda los datos codificados dos veces",async()=>{
 const {trackFeedDwell}=await import("../gyste-para-ti-v01.mjs");
 const listeners={};let ioCb;
 globalThis.IntersectionObserver=class{constructor(cb){ioCb=cb;}observe(){}disconnect(){}};
 globalThis.document={visibilityState:"visible",addEventListener(){},removeEventListener(){}};
 globalThis.addEventListener=(n,f)=>{listeners[n]=f;};globalThis.removeEventListener=()=>{};
 const el={querySelector:()=>({dataset:{comments:"p1"}})};
 const root={isConnected:true,querySelectorAll:()=>[el]};
 let saved=JSON.stringify({authors:{[A]:5000},words:{}});
 const stop=trackFeedDwell(root,{posts:[post("p1",A)],load:()=>saved,save:v=>{saved=JSON.stringify(v);},minMs:1200});
 ioCb([{target:el,isIntersecting:true,intersectionRatio:1}]);
 listeners.pagehide();stop();
 const back=JSON.parse(saved);
 assert.equal(typeof back,"object");assert.equal(back.authors[A],5000);
 delete globalThis.IntersectionObserver;delete globalThis.document;
});
