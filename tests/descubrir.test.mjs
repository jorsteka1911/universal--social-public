import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {noteTitle,splitColumns,noteWeight} from "../gyste-descubrir-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const mod=readFileSync(new URL("../gyste-descubrir-v01.mjs",import.meta.url),"utf8");
test("Descubrir is a fourth Inicio tab and the choice is remembered",()=>{
 assert.match(html,/data-filter="discover" aria-pressed="\$\{homeFilter==="discover"&&!selectedSpaceId\}"/);
 assert.match(html,/\["all","following","mine","discover"(,"circle")?\]\.includes\(requested\)/);
 assert.match(html,/return v==="following"\|\|v==="discover"(\|\|v==="circle")?\?v:"all";/);
 assert.match(html,/if\(homeFilter==="discover"&&!sharedPostId&&!selectedSpaceId\)return discoverView\(epoch,viewKey\);/);
});
test("only reads existing posts: no writes, no new tables",()=>{
 const block=html.slice(html.indexOf("// r155 · Descubrir"),html.indexOf("async function feedView("));
 assert.ok(block.length>1000);
 assert.doesNotMatch(block,/\.insert\(|\.update\(|\.delete\(|\.upsert\(|\.rpc\(/);
 assert.match(block,/\.or\("media_type\.like\.image\/\*,media_type\.like\.video\/\*"\)/);
 assert.doesNotMatch(mod,/innerHTML|fetch\(|supabase/);
});
test("two columns are balanced by note height",()=>{
 const items=[{isVideo:true},{cover:"a"},{cover:"b"},{kind:"short"},{cover:"c"},{isVideo:true}];
 const [l,r]=splitColumns(items);
 assert.equal(l.length+r.length,6);
 const h=c=>c.reduce((s,x)=>s+noteWeight(x),0);
 assert.ok(Math.abs(h(l)-h(r))<=1.8);
});
test("note titles are short and clean",()=>{
 assert.equal(noteTitle("  Hola\n\nmundo  "),"Hola mundo");
 assert.equal(noteTitle("x".repeat(100)).length,70);
 assert.equal(noteTitle(null),"");
});
test("the immersive layer sits under the chat view so Comentar works inside it",()=>{
 const z=s=>Number((html.match(new RegExp(s+"\\{[^}]*z-index:(\\d+)"))||[])[1]);
 assert.ok(z("\\.gyste-immersive")<z("\\.gyste-watch-dock"));
});
