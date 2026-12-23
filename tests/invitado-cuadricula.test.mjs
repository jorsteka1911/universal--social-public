// r212 · Mirar sin cuenta y cuadrícula de Descubrir.
import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import * as G from "../gyste-invitado-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8"),dsc=readFileSync(new URL("../gyste-descubrir-v01.mjs",import.meta.url),"utf8");
test("solo acepta medios https de foto o vídeo y nunca muestra el autor real",()=>{
 const it=G.toItems([{id:"1",content:"Hola",media_url:"https://x.test/a.jpg",media_type:"image/jpeg"},{id:"2",media_url:"javascript:alert(1)",media_type:"image/png"},{id:"3",media_url:"https://x.test/v.mp4",media_type:"video/mp4"},{id:"4",media_url:"https://x.test/r.jpg",media_type:"image/jpeg",repost_of:"1"},{id:"5",media_url:"https://x.test/t.txt",media_type:"text/plain"}]);
 assert.deepEqual(it.map(x=>x.id),["3","1"],"vídeos primero");assert.equal(it[0].isVideo,true);assert.deepEqual(it.map(x=>x.index),[0,1]);assert.ok(it.every(x=>x.author==="Miembro de GYSTE"));});
test("la consulta pide solo publicaciones públicas y no escribe nada",()=>{
 const calls=[];const q=new Proxy({},{get:(_,k)=>(...a)=>{calls.push([k,...a]);return q;}});G.query({from:t=>{calls.push(["from",t]);return q;}},1);
 assert.deepEqual(calls.find(c=>c[0]==="eq"),["eq","audience","public"]);assert.ok(!calls.some(c=>/insert|update|upsert|delete|rpc/.test(c[0])));
 assert.deepEqual(calls.find(c=>c[0]==="range"),["range",30,60]);
 assert.doesNotMatch(readFileSync(new URL("../gyste-invitado-v01.mjs",import.meta.url),"utf8"),/\.(insert|update|upsert|delete|rpc)\(/);});
test("la pantalla de entrada ofrece mirar sin cuenta",()=>{assert.match(html,/id="guest-look"[^>]*>👀 Mirar sin cuenta</);assert.match(html,/import\("\/gyste-invitado-v01\.mjs\?v=r219"\)/);assert.match(html,/async function guestLookView\(\)\{\n if\(session\)return;/);});
test("Descubrir usa cuadrícula de 3 columnas por defecto y recuerda la elección",()=>{assert.match(dsc,/layout==="grid"/);assert.match(html,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);assert.match(html,/localStorage\.getItem\("gyste-discover-layout"\)==="cols"\?"cols":"grid"/);assert.match(html,/data-discover-layout="grid">▦ Cuadrícula/);});

const mem=()=>{const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v))};};
test("r214 · el primer día se ve todo; desde el segundo día, solo una muestra",()=>{
 const st=mem();assert.equal(G.guestAccess(st,new Date(2026,11,22,9)).free,true);assert.equal(G.guestAccess(st,new Date(2026,11,22,23)).free,true,"mismo día");
 assert.equal(G.guestAccess(st,new Date(2026,11,23,8)).free,false,"día siguiente");assert.equal(G.guestAccess(st,new Date(2027,0,5)).free,false);
 const broken={getItem(){throw new Error("x");},setItem(){throw new Error("x");}};assert.equal(G.guestAccess(broken).free,true,"si no se puede guardar, no se bloquea");
 assert.equal(G.SAMPLE_GRID,9);assert.equal(G.SAMPLE_OPEN,3);});
