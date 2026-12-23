// r208 · GYSTE Eclipse (mensajes como app aparte) + Registro de pruebas de moderación.
import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import * as P from "../gyste-pruebas-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const sql=readFileSync(new URL("../supabase/propuestas/20261222_r208_registro_pruebas.sql",import.meta.url),"utf8");
const man=JSON.parse(readFileSync(new URL("../eclipse.webmanifest",import.meta.url),"utf8"));
test("Eclipse: manifiesto propio que abre los mensajes",()=>{assert.equal(man.short_name,"Eclipse");assert.equal(man.start_url,"/?app=eclipse");assert.equal(man.id,"/?app=eclipse");assert.ok(man.icons.some(i=>i.purpose==="maskable"));for(const i of man.icons)readFileSync(new URL(".."+i.src,import.meta.url));});
test("Eclipse: index cambia de manifiesto y abre Mensajes solo con ?app=eclipse",()=>{assert.match(html,/get\("app"\)==="eclipse"\)\{document\.getElementById\("gyste-manifest"\)\.href="\/eclipse\.webmanifest"/);assert.match(html,/get\("app"\)==="eclipse"&&tab==="feed"\)\{tab="messages";\}/);assert.match(html,/<h2>🌗 GYSTE Eclipse<\/h2>/);assert.match(html,/href="\/eclipse\.html" target="_blank" rel="noopener" data-gyste-eclipse-link/);});
test("Eclipse: el manifiesto normal de GYSTE sigue siendo el de siempre",()=>{const g=JSON.parse(readFileSync(new URL("../gyste.webmanifest",import.meta.url),"utf8"));assert.equal(g.start_url,"/");assert.match(html,/<link rel="manifest" href="\/gyste\.webmanifest" id="gyste-manifest">/);});
test("Pruebas: el panel de moderación carga el registro sin romperse si falla",()=>{assert.match(html,/import\("\/gyste-pruebas-v01\.mjs\?v=r208"\)\.then\(m=>\{const host=app\.querySelector\("main\.wrap"\);if\(valid\(\)&&host\)return m\.mount\(\{db,host,valid\}\);\}\)\.catch\(\(\)=>\{\}\);/);});
test("Pruebas: textos claros y sin HTML inyectado",()=>{assert.equal(P.actionLabel("publicacion_ocultada"),"Publicación ocultada");const h=P.rowsHTML([{seq:1,at:"2026-12-22T10:00:00Z",action:"denuncia_recibida",detail:{motivo:"<b>x</b>"},evidence:{content:"<script>alert(1)</script>"},hash:"abcdef0123456789"}]);assert.ok(!h.includes("<script>"));assert.ok(h.includes("&lt;script&gt;"));assert.ok(h.includes("Huella abcdef0123"));assert.match(P.rowsHTML([]),/Todavía no hay anotaciones/);});
test("Pruebas: verificación",()=>{assert.match(P.verifyText({ok:true,lineas:5}),/5 anotaciones intactas/);assert.match(P.verifyText({ok:false,rota_en:2}),/#2/);assert.match(P.verifyText(null),/No se pudo/);});
test("Pruebas: SQL solo añade, sin borrados de datos",()=>{const s=sql.replace(/--.*$/gm,"");assert.doesNotMatch(s,/\bdrop\s+table\b|\btruncate\s+(table\s+)?public|\bdelete\s+from\b|\bupdate\s+public\./i);assert.match(s,/create table if not exists public\.gyste_moderation_log/);assert.match(s,/revoke all on public\.gyste_moderation_log from anon, authenticated/);assert.match(s,/before update or delete on public\.gyste_moderation_log/);assert.match(s,/before truncate on public\.gyste_moderation_log/);assert.match(s,/if not gyste_private\.is_moderator\(\) then raise exception 'forbidden'/);});
test("Pruebas: mount con base simulada (lista, verificar, descargar)",async()=>{
 const {JSDOM}=await import("jsdom").catch(()=>({}));if(!JSDOM)return;
 const dom=new JSDOM("<!doctype html><head></head><body><main class=wrap></main></body>");const doc=dom.window.document;
 const rows=[{seq:1,at:"2026-12-22T10:00:00Z",action:"denuncia_recibida",detail:{},evidence:{content:"hola"},hash:"aa"}];
 const q={select(){return q},order(){return q},limit(){return Promise.resolve({data:rows,error:null})},range(){return Promise.resolve({data:rows,error:null})}};
 const db={from(){return q},rpc:async()=>({data:{ok:true,lineas:1},error:null})};let saved=null;
 await P.mount({db,host:doc.querySelector("main"),doc,download:(t,n)=>{saved={t,n}}});
 assert.match(doc.querySelector("[data-pruebas-list]").innerHTML,/Denuncia recibida/);
 doc.querySelector("[data-pruebas-verify]").click();await new Promise(r=>setTimeout(r,10));assert.match(doc.querySelector("[data-pruebas-status]").textContent,/1 anotaciones intactas/);
 doc.querySelector("[data-pruebas-download]").click();await new Promise(r=>setTimeout(r,10));assert.ok(saved);assert.equal(JSON.parse(saved.t).anotaciones.length,1);assert.match(saved.n,/^gyste-pruebas-\d{4}-\d{2}-\d{2}\.json$/);});
