import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as m from "../gyste-domingo-v01.mjs";

const ME="me",A="ana",B="beto",C="carla",X="extrano";
const now=new Date(2026,11,20,10,0); // domingo 20/12/2026 10:00
const ago=(d,h=0)=>new Date(now.getTime()-d*864e5-h*36e5).toISOString();

test("ventana del domingo: domingo todo el día y lunes hasta las 12", ()=>{
 assert.equal(m.isSundayWindow(new Date(2026,11,20,0,5)),true);
 assert.equal(m.isSundayWindow(new Date(2026,11,20,23,59)),true);
 assert.equal(m.isSundayWindow(new Date(2026,11,21,11,59)),true);
 assert.equal(m.isSundayWindow(new Date(2026,11,21,12,0)),false);
 assert.equal(m.isSundayWindow(new Date(2026,11,19,20,0)),false);
 assert.equal(m.weekKey(new Date(2026,11,21,9)),"2026-12-20","el lunes pertenece al domingo anterior");
 assert.equal(m.weekKey(new Date(2026,11,20,22)),"2026-12-20");
 assert.equal(m.dismissed("2026-12-20",new Date(2026,11,21,9)),true);
 assert.equal(m.dismissed("2026-12-13",now),false,"lo visto la semana pasada no oculta esta semana");
});

test("resumen: cuenta momentos, ordena personas, elige el más querido y tu semana", ()=>{
 const posts=[
  {id:"a1",user_id:A,content:"Congrí en familia",created_at:ago(1)},
  {id:"a2",user_id:A,content:"Paseo",created_at:ago(2)},
  {id:"b1",user_id:B,content:"Foto del mar",media_type:"image/jpeg",created_at:ago(3)},
  {id:"m1",user_id:ME,content:"Hola",created_at:ago(1)},
  {id:"viejo",user_id:B,content:"Hace 9 días",created_at:ago(9)},
 ];
 const hearts=new Map([["a2",4],["b1",2],["m1",3],["viejo",50]]);
 const s=m.summarize(posts,hearts,ME,[A,B,C],now);
 assert.equal(s.count,3);assert.equal(s.people,2);
 assert.deepEqual(s.sharers.map(x=>[x.id,x.n]),[[A,2],[B,1]]);
 assert.equal(s.favorite.post.id,"a2");assert.equal(s.favorite.hearts,4);
 assert.deepEqual(s.mine,{posts:1,hearts:3});
 assert.deepEqual(s.quiet,[C]);
});

test("intento de romperlo: publicaciones de extraños, futuras, sin fecha o repetidas no cuentan", ()=>{
 const posts=[
  {id:"x1",user_id:X,content:"No soy de tu círculo",created_at:ago(1)},
  {id:"f1",user_id:A,content:"Del futuro",created_at:new Date(now.getTime()+864e5).toISOString()},
  {id:"n1",user_id:A,content:"Sin fecha",created_at:"no es una fecha"},
  null,{user_id:A,created_at:ago(1)},
 ];
 const s=m.summarize(posts,new Map([["x1",99]]),ME,[A,ME,"",null],now);
 assert.equal(s.count,0);assert.equal(s.favorite,null);assert.equal(s.circleSize,1);
 assert.deepEqual(s.quiet,[A]);
 assert.deepEqual(m.summarize(null,null,ME,null,now).mine,{posts:0,hearts:0});
});

test("intento de romperlo: reacciones negativas o texto raro no rompen la cuenta", ()=>{
 const s=m.summarize([{id:"a1",user_id:A,content:"x",created_at:ago(1)}],new Map([["a1",-5]]),ME,[A],now);
 assert.equal(s.favorite,null,"sin reacciones reales no hay «más querido»");
 assert.equal(m.snippet("  muchas \n\n líneas  "),"muchas líneas");
 assert.equal(m.snippet("a".repeat(200)).length,90);
});

test("index.html: carga el módulo solo en Mi Círculo, página 1, sin escribir en la base de datos", ()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/import\("\/gyste-domingo-v01\.mjs\?v=r18[5-9]"\)/);
 assert.match(html,/homeFilter==="circle"&&gysteCircle\.size&&page===0\)void gysteLoadDomingo\(valid\)/);
 const fn=html.slice(html.indexOf("async function gysteLoadDomingo"),html.indexOf("let gysteReelEditorBusy"));
 assert.doesNotMatch(fn,/\.(insert|update|upsert|delete|rpc)\(/,"solo lectura");
 assert.match(fn,/gyste_blocks/,"respeta bloqueos");
 const mod=readFileSync(new URL("../gyste-domingo-v01.mjs",import.meta.url),"utf8");
 assert.doesNotMatch(mod,/innerHTML\s*=\s*[^a]/,"solo el avatar ya escapado va como HTML");
 assert.doesNotMatch(mod,/#1877F2/i);
});

test("corrección 1: cuenta las reacciones de TODAS las publicaciones con el contador «likes» (no solo 200)", ()=>{
 const posts=Array.from({length:999},(_,i)=>({id:"p"+i,user_id:i%2?A:B,created_at:ago(1),likes:i===998?7:1}));
 posts.push({id:"mio",user_id:ME,created_at:ago(1),likes:5});
 const s=m.summarize(posts,null,ME,[A,B],now);
 assert.equal(s.count,999);assert.equal(s.favorite.post.id,"p998");assert.equal(s.favorite.hearts,7);
 assert.deepEqual(s.mine,{posts:1,hearts:5});
 assert.equal("content" in s.favorite.post,false,"el resumen no guarda textos");
});

test("corrección 2: con datos incompletos dice «más de» y no señala a nadie como ausente", ()=>{
 const posts=[{id:"a1",user_id:A,created_at:ago(1),likes:1}];
 const s=m.summarize(posts,null,ME,[A,B,C],now,true);
 assert.equal(s.incomplete,true);assert.deepEqual(s.quiet,[],"podría ser falso");
 assert.equal(m.summarize(posts,null,ME,[A,B,C],now,false).quiet.length,2);
 assert.equal(m.summarize([{id:"x",user_id:A,created_at:ago(1),likes:"abc"}],null,ME,[A],now).favorite,null,"un contador raro no rompe nada");
});

test("corrección 4: la caché dura 3 horas, solo esta semana, y se ignora si está estropeada", ()=>{
 const s=m.summarize([{id:"a1",user_id:A,created_at:ago(1),likes:2}],null,ME,[A],now);
 const raw=m.makeCache(s,"Congrí",now);
 assert.equal(m.readCache(raw,new Date(now.getTime()+2*36e5)).favoriteText,"Congrí");
 assert.equal(m.readCache(raw,new Date(now.getTime()+3*36e5+1)),null,"caducada");
 assert.equal(m.readCache(raw,new Date(now.getTime()-60e3)),null,"reloj hacia atrás");
 assert.equal(m.readCache("{roto",now),null);assert.equal(m.readCache(null,now),null);
 assert.equal(m.readCache(raw,new Date(2026,11,27,10)),null,"otra semana");
});

test("index.html: una sola consulta de publicaciones sin texto, sin cifras si algo falla, y se puede apagar", ()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const fn=html.slice(html.indexOf("async function gysteLoadDomingo"),html.indexOf("let gysteReelEditorBusy"));
 assert.match(fn,/select\("id,user_id,media_type,created_at,likes"\)/,"sin el texto de todas las publicaciones");
 assert.doesNotMatch(fn,/from\("reactions"\)/,"no descarga reacciones una a una");
 assert.match(fn,/if\(!ok\(\)\|\|bl\.error\)return;/,"si fallan los bloqueos, no se muestra");
 assert.match(fn,/if\(!ok\(\)\|\|error\|\|!Array\.isArray\(data\)\)return;/,"si fallan las publicaciones, no se muestra");
 assert.match(fn,/if\(pr\.error\)return;/,"si fallan los perfiles, no se muestra");
 assert.match(fn,/data\.length>=m\.QUERY_LIMIT/,"marca los datos incompletos");
 assert.match(fn,/blocked\.has\(id\)/);
 assert.match(html,/id="gyste-domingo-toggle"/,"interruptor en Apariencia y datos");
 assert.match(html,/!gysteDomingoOn\(uid\)\)return;/);
});
