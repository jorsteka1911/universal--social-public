import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {GAP_MS,SHOW_MS,storageKey,cleanState,visit,dismiss,touch,pickHighlights,ago,summaryText,snippet} from "../gyste-ausente-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const src=readFileSync(new URL("../gyste-ausente-v01.mjs",import.meta.url),"utf8");
const H=3600e3,T=Date.parse("2026-12-19T18:00:00Z");

test("primera visita: no hay resumen; vuelve tras más de 3 h: sí",()=>{
 let v=visit(null,T);assert.equal(v.since,0);
 v=visit(v.state,T+2*H);assert.equal(v.since,0,"2 h no es ausencia");
 v=visit(v.state,T+2*H+GAP_MS+1);assert.equal(v.since,T+2*H);
 const again=visit(v.state,T+2*H+GAP_MS+60e3);assert.equal(again.since,T+2*H,"sigue al recargar");
 const late=visit(again.state,T+2*H+GAP_MS+1+SHOW_MS+60e3);assert.equal(late.since,0,"se oculta pasadas 2 h");
});
test("cerrar con ✕ lo oculta hasta la próxima ausencia",()=>{
 let v=visit({last:T-5*H},T);assert.ok(v.since);
 const s=dismiss(v.state,T);assert.equal(visit(s,T+60e3).since,0);
 assert.ok(visit(s,T+4*H).since,"nueva ausencia, nuevo resumen");
});
test("intenta romperlo: datos guardados basura o reloj del teléfono cambiado",()=>{
 for(const bad of ["{roto",42,[],null,{last:"x",since:-5},{last:Infinity}])assert.deepEqual(cleanState(bad).since,0);
 assert.equal(visit({last:T+10*H},T).since,0,"reloj atrasado: no inventa ausencias");
 const store=new Map();const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 touch(storage,"u1",T);assert.equal(JSON.parse(store.get(storageKey("u1"))).last,T);
 touch({getItem(){throw Error("lleno")}},"u1",T);touch(storage,null,T);
});
test("lo más reciente, una por persona primero, nunca lo mío",()=>{
 const p=(id,u,h)=>({id,user_id:u,created_at:new Date(T-h*H).toISOString()});
 const out=pickHighlights([p("1","a",1),p("2","a",0.5),p("3","b",3),p("4","me",0),p("5","c",9),{id:"6",user_id:"d",created_at:"basura"}],"me");
 assert.deepEqual(out.map(x=>x.id),["2","3","5"]);
 assert.equal(pickHighlights([p("1","a",1),p("2","a",2)],"me").length,2);
});
test("textos claros",()=>{
 assert.equal(ago(new Date(T-5*60e3).toISOString(),T),"hace 5 min");
 assert.equal(ago(new Date(T-26*H).toISOString(),T),"ayer");
 assert.equal(summaryText(1,T-4*H,T),"Llevabas 4 h sin entrar · 1 publicación nueva de tu círculo");
 assert.match(summaryText(30,T-4*H,T),/30 o más publicaciones nuevas/);
 assert.equal(snippet("👨‍👩‍👧‍👦".repeat(80),3),"👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦…");
});
test("solo lee: el módulo no usa red ni base de datos y escribe texto como texto",()=>{
 assert.doesNotMatch(src,/\.(insert|upsert|update|delete|rpc)\s*\(|(?<!Array)\.from\s*\(|\bfetch\s*\(|sendBeacon/);
 assert.doesNotMatch(src,/innerHTML\s*=\s*(?!avatar\()/);
});
test("index.html: tarjeta arriba en Inicio, lecturas solo, ahorro de datos y versión",()=>{
 assert.match(html,/<div id="gyste-ausente-slot"><\/div>/);
 assert.match(html,/import\("\/gyste-ausente-v01\.mjs\?v=r161"\)/);
 assert.match(html,/db\.from\("posts"\)\.select\("id,user_id,content,media_type,created_at"\)\.in\("user_id",source\)\.gt\("created_at"/);
 const fn=html.slice(html.indexOf("async function gysteLoadAusente"),html.indexOf("function gysteRachas()"));
 assert.doesNotMatch(fn,/\.(insert|upsert|update|delete|rpc)\(/);
 assert.match(fn,/const lite=gysteMaxSaver\(uid\)/);
 assert.match(html,/name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}/);
});
