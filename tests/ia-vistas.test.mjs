// r210 · Etiqueta «Contenido de IA» y visualizaciones.
import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import * as IA from "../gyste-ia-vistas-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const sql=readFileSync(new URL("../supabase/propuestas/20261222_r210_ia_y_visualizaciones.sql",import.meta.url),"utf8");
test("la etiqueta solo cuenta si la puso el autor",()=>{const a=new Map([["p1","autor"],["p2","autor2"]]);const s=IA.aiPostsFrom([{post_id:"p1",owner_id:"autor",ai:true},{post_id:"p2",owner_id:"intruso",ai:true}],a);assert.ok(s.has("p1"));assert.ok(!s.has("p2"));});
test("texto de visualizaciones",()=>{assert.equal(IA.viewsLabel(0),"👁 0 visualizaciones");assert.equal(IA.viewsLabel(1),"👁 1 visualización");assert.equal(IA.viewsLabel(71700),"👁 72 mil visualizaciones");});
test("casilla Hecho con IA en el editor y guardado de la etiqueta con el id de la publicación",()=>{assert.match(html,/<input type="checkbox" id="post-ai"> 🤖 Hecho con IA/);assert.match(html,/if\(document\.getElementById\("post-ai"\)\?\.checked\)db\.from\("gyste_post_labels"\)\.insert\(\{post_id:postId,owner_id:uid\}\)/);});
test("Reels y tarjetas cargan el módulo sin romperse si falla",()=>{assert.match(html,/import\("\/gyste-ia-vistas-v01\.mjs\?v=r210"\)\.then\(ia=>\{if\(active\(\)\)return ia\.reel\(stage,/);assert.match(html,/import\("\/gyste-ia-vistas-v01\.mjs\?v=r210"\)\.then\(ia=>ia\.watch\(app,db\)\)\.catch\(\(\)=>\{\}\);/);});
test("SQL solo añade y protege la privacidad",()=>{const s=sql.replace(/--.*$/gm,"");assert.doesNotMatch(s,/\bdrop\b|\btruncate\b|\bdelete\s+from\b|\bupdate\s+public\./i);assert.match(s,/revoke all on public\.gyste_post_views from anon, authenticated/);assert.match(s,/p\.user_id <> v_uid/);assert.match(s,/security invoker/);});
test("decorate pone la etiqueta en la tarjeta correcta",async()=>{
 const mk=(id,au)=>{const head={insertAdjacentHTML(pos,h){this.after=h}};return {dataset:{postCard:id},querySelector:s=>s==="[data-author-id]"?{dataset:{authorId:au}}:s===".posthead"?head:s===".gyste-ia-badge"?(head.after?{}:null):null,head};};
 const a=mk("p1","autor"),b=mk("p2","otro");const root={querySelectorAll:()=>[a,b]};
 const q={select(){return q},in(){return Promise.resolve({data:[{post_id:"p1",owner_id:"autor",ai:true}],error:null})}};
 const n=await IA.decorate(root,{from:()=>q},null);assert.equal(n,1);assert.match(a.head.after,/Contenido de IA/);assert.equal(b.head.after,undefined);});
