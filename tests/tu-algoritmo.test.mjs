// r169 · Tu algoritmo: señales fuertes locales, «Me interesa / No me interesa» y Mi Círculo por fecha.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {tasteKey,cleanTaste,addSignal,markInterest,undoNotInterested,isHidden,tasteSummary,forgetEverywhere,scorePage,storageKey,SIGNAL_POINTS} from "../gyste-para-ti-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const A="aaaaaaaa-0000-0000-0000-000000000001",B="bbbbbbbb-0000-0000-0000-000000000002",C="cccccccc-0000-0000-0000-000000000003";
const now=Date.parse("2026-12-19T12:00:00Z");
const post=(id,user_id,content="",extra={})=>({id,user_id,content,created_at:"2026-12-18T12:00:00Z",likes:0,...extra});
const page=ps=>ps.map(p=>({post:p,reason:"Para ti."}));

test("clave propia y datos rotos u hostiles no rompen nada",()=>{
 assert.equal(tasteKey("u1"),"gyste-tu-algoritmo-v1:u1");
 assert.notEqual(tasteKey("u1"),storageKey("u1"));
 const empty={sig:{authors:{},words:{}},yes:{authors:{},words:{}},no:{authors:{},words:{},posts:{}}};
 for(const bad of ["{roto",null,7,[],{sig:"x",no:[1,2]},{sig:{authors:{"<img onerror=1>":5}}}])assert.deepEqual(cleanTaste(bad),empty);
 const c=cleanTaste({sig:{authors:{[A]:1e9,[B]:-1,[C]:NaN}},no:{posts:{"p 1":1,"ok-1":2}}});
 assert.deepEqual(Object.keys(c.sig.authors),[A]);assert.equal(c.sig.authors[A],500);
 assert.deepEqual(Object.keys(c.no.posts),["ok-1"]);
});
test("enviar, republicar, guardar y comentar pesan más que ver poco un vídeo",()=>{
 assert.ok(SIGNAL_POINTS.send>SIGNAL_POINTS.save&&SIGNAL_POINTS.save>SIGNAL_POINTS.comment);
 let s=addSignal(null,post("p1",A,"Rutina de calistenia"),"send");
 assert.equal(s.sig.authors[A],3);assert.equal(s.sig.words.calistenia,1.5);
 s=addSignal(s,post("p2",B),"watch",5);assert.ok(s.sig.authors[B]<s.sig.authors[A]);
 s=addSignal(s,post("p3",C),"watch",999);assert.equal(s.sig.authors[C],3,"vídeo: máx. 3 puntos por vez");
 assert.deepEqual(addSignal(null,post("x","<script>"),"send").sig.authors,{});
 assert.deepEqual(addSignal(null,post("x",A),"inventado").sig.authors,{});
});
test("No me interesa oculta la publicación, baja persona y tema; Deshacer lo revierte",()=>{
 const p=post("p9",B,"Receta de congrí");
 let s=markInterest(null,p,false,now);
 assert.ok(isHidden(s,p));assert.equal(s.no.authors[B],now);assert.ok("receta" in s.no.words);
 s=undoNotInterested(s,p);assert.ok(!isHidden(s,p));assert.deepEqual(s.no.authors,{});assert.deepEqual(s.no.words,{});
 s=markInterest(markInterest(null,p,false,now),p,true,now);
 assert.ok(!isHidden(s,p),"Me interesa anula el No me interesa");assert.equal(s.yes.authors[B],now);assert.deepEqual(s.no.authors,{});
});
test("scorePage: señales y Me interesa suben; No me interesa baja; likes pesan poco",()=>{
 const ps=[post("1",A,"hola mundo"),post("2",B,"algo distinto"),post("3",C,"otra cosa")];
 let out=scorePage(page(ps),{now,taste:addSignal(addSignal(null,ps[2],"send"),ps[2],"save")});
 assert.equal(out[0].post.id,"3");assert.match(out[0].reason,/compartir, guardar o comentar/);
 out=scorePage(page(ps),{now,taste:markInterest(null,ps[1],true,now)});
 assert.equal(out[0].post.id,"2");assert.match(out[0].reason,/Me interesa/);
 out=scorePage(page(ps),{now,taste:markInterest(null,ps[0],false,now)});
 assert.equal(out.at(-1).post.id,"1");
 // muchos likes no ganan a muchos comentarios
 out=scorePage(page([post("x",A),post("b",B)]),{now,comments:new Map([["b",40]])});
 assert.equal(out[0].post.id,"b","40 comentarios suben la publicación");
 out=scorePage(page([post("x",A),post("a",B)]),{now,reactions:new Map([["a",40],["x",0]])});
 assert.equal(out[0].post.id,"x","40 «me gusta» solos no bastan");
 // sin taste: mismo comportamiento que antes (no rompe)
 assert.equal(scorePage(page(ps),{now}).length,3);
});
test("panel Tu algoritmo: resumen y quitar de todo",()=>{
 let t=addSignal(null,post("1",A,"calistenia barra"),"send");t=markInterest(t,post("2",B,"cocina cubana"),true,now);t=markInterest(t,post("3",C,"fútbol"),false,now);
 const dwell={authors:{[C]:9000,[A]:2000},words:{futbol:5000}};
 const sum=tasteSummary(t,dwell);
 assert.deepEqual(sum.people.map(x=>x.key).sort(),[A,B].sort(),"quien marqué No me interesa no aparece arriba");
 assert.deepEqual(sum.notPeople,[C]);assert.equal(sum.hidden,1);
 const r=forgetEverywhere(t,dwell,"authors",A);
 assert.ok(!(A in r.taste.sig.authors)&&!(A in r.dwell.authors));
 assert.ok(!tasteSummary(r.taste,r.dwell).people.some(x=>x.key===A));
});
test("index: menú, panel, Mi Círculo por fecha y nada se envía al servidor",()=>{
 assert.match(html,/data-interest="1">👍 Me interesa<\/button><button data-interest="0">🙈 No me interesa/);
 assert.match(html,/original&&original\.user_id!==me\.id\?`<button data-interest/,"solo en publicaciones de otras personas");
 assert.match(html,/🧭 Tu algoritmo/);assert.match(html,/id="gyste-taste-reset">Empezar de cero/);
 for(const id of ["gyste-feed-topic","gyste-feed-weight","gyste-feed-discovery","gyste-feed-apply","gyste-feed-clear"])assert.ok(html.includes(`id="${id}"`),id);
 assert.match(html,/gyste-circle-order">🕒 Mi Círculo: orden por fecha, lo más nuevo primero, sin algoritmo/);
 // Mi Círculo no pasa por el ranking personal
 assert.match(html,/const personal=general&&homeFilter==="all"&&/);
 assert.match(html,/\{comments,reactions,dwell,taste,userId:me\.id\}/);
 const helpers=html.slice(html.indexOf("let gysteTasteBound"),html.indexOf("function gysteMountTaste"));
 assert.ok(helpers.length>500);
 assert.doesNotMatch(helpers,/db\.from|fetch\(|\.rpc\(/,"señales solo locales");
});
