// r170 · Primeros pasos: elegir 3 temas o personas, con «Saltar por ahora».
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {GOAL,doneKey,TOPICS,topicWords,applyTopics,rankActiveAuthors,shouldShow,cardHTML} from "../gyste-primeros-pasos-v01.mjs";
import {cleanTaste,scorePage,words} from "../gyste-para-ti-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");

test("temas: 12, ids únicos, palabras normalizadas y válidas para el algoritmo",()=>{
 assert.equal(GOAL,3);assert.equal(doneKey("u"),"gyste-primeros-pasos-v1:u");
 assert.equal(TOPICS.length,12);assert.equal(new Set(TOPICS.map(t=>t.id)).size,12);
 const w=topicWords(["musica","cocina"]);
 assert.ok(w.includes("regueton")&&w.includes("congri"));
 for(const x of w)assert.match(x,/^[\p{L}\p{N}]{4,30}$/u);
 assert.deepEqual(topicWords(["inventado"]),[]);
 // cada palabra clave coincide con la forma en que el algoritmo trocea un texto
 assert.ok(words("Receta de congrí para el domingo").some(x=>topicWords(["cocina"]).includes(x)));
});
test("applyTopics marca «Me interesa» y quita «No me interesa» de esos temas; el ranking los sube",()=>{
 const now=Date.parse("2026-12-19T12:00:00Z");
 const t=applyTopics({no:{words:{receta:1}}},["cocina"],{cleanTaste,now});
 assert.equal(t.yes.words.receta,now);assert.ok(!("receta" in t.no.words));
 const A="aaaaaaaa-0000-0000-0000-000000000001",B="bbbbbbbb-0000-0000-0000-000000000002";
 const C="cccccccc-0000-0000-0000-000000000003",D="dddddddd-0000-0000-0000-000000000004",at="2026-12-18T12:00:00Z";
 const ps=[{id:"1",user_id:A,content:"Partido de fútbol",created_at:at},{id:"2",user_id:B,content:"Receta de congrí",created_at:at},{id:"3",user_id:C,content:"Coche nuevo",created_at:at},{id:"4",user_id:D,content:"Lluvia hoy",created_at:at}];
 const out=scorePage(ps.map(p=>({post:p,reason:"x"})),{now,taste:t});
 assert.equal(out[0].post.id,"2");assert.match(out[0].reason,/Me interesa/);
});
test("personas activas: sin mí, sin seguidos, sin bloqueados; por actividad",()=>{
 const rows=[{user_id:"me"},{user_id:"a"},{user_id:"b"},{user_id:"b"},{user_id:"c"},{user_id:"blk"},{user_id:"blk"},{user_id:"blk"},null,{}];
 const r=rankActiveAuthors(rows,{uid:"me",following:new Set(["c"]),blocked:new Set(["blk"]),limit:6});
 assert.deepEqual(r.map(x=>x.user_id),["b","a"]);
 assert.deepEqual(rankActiveAuthors(null,{uid:"me"}),[]);
});
test("cuándo se muestra",()=>{
 assert.equal(shouldShow({done:false,followingCount:0,newUser:false}),true);
 assert.equal(shouldShow({done:false,followingCount:5,newUser:true}),true);
 assert.equal(shouldShow({done:false,followingCount:5,newUser:false}),false);
 assert.equal(shouldShow({done:true,followingCount:0,newUser:true}),false,"saltado o hecho: nunca más solo");
});
test("tarjeta: contador, botón Listo solo con 3, Saltar siempre, nombres escapados",()=>{
 let h=cardHTML({chosen:["musica"],people:[{user_id:"x",display_name:"<img src=x onerror=1>",username:"u"}]});
 assert.match(h,/1 de 3 elegidos/);assert.match(h,/data-gp-done disabled>Elige 2 más/);assert.match(h,/Saltar por ahora/);
 assert.ok(!h.includes("<img"));assert.match(h,/&lt;img/);
 h=cardHTML({chosen:["musica","cocina"],people:[{user_id:"x"}],followed:new Set(["x"])});
 assert.match(h,/3 de 3 elegidos/);assert.match(h,/data-gp-done >Listo, ver mi Inicio/);
 assert.match(cardHTML({peopleState:"loading"}),/Buscando personas activas/);
 assert.match(cardHTML({}),/Elige temas: es suficiente/);
});
test("index: montaje en Para ti, reabrir desde Tu algoritmo, solo lectura en la base de datos",()=>{
 assert.match(html,/gyste-primeros-pasos-v01\.mjs\?v=r170/);
 assert.match(html,/id="gyste-primeros-open">Elegir mis temas/);
 assert.match(html,/if\(general&&page===0&&homeFilter==="all"&&!sharedPostId\)\{void gysteMountPrimeros\(valid\)/);
 const fn=html.slice(html.indexOf("async function gysteMountPrimeros"),html.indexOf("function gysteMountTaste"));
 assert.ok(fn.length>800);
 assert.doesNotMatch(fn,/\.(insert|update|upsert|rpc)\(|db\.from\([^)]*\)\.delete\(/,"solo lecturas; seguir usa follow()");
 assert.match(fn,/await follow\(id,b\)/);
});
