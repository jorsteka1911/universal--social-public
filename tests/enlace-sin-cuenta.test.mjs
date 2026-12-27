import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sharedId,safeMedia,query} from "../gyste-enlace-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const ID="560c7264-ace7-477d-90f6-03225bdbf94b";
test("solo acepta un identificador válido de publicación",()=>{
 assert.equal(sharedId("?post="+ID),ID);assert.equal(sharedId("?post=<script>"),"");assert.equal(sharedId(""),"");
});
test("solo pide publicaciones públicas y solo lee",()=>{
 const calls=[];const q={select:(...a)=>(calls.push(["select",...a]),q),eq:(...a)=>(calls.push(["eq",...a]),q),maybeSingle:()=>q};
 query({from:t=>(calls.push(["from",t]),q)},ID);
 assert.deepEqual(calls.filter(c=>c[0]==="eq"),[["eq","id",ID],["eq","audience","public"]]);
 assert.doesNotMatch(calls[1][1],/user_id|email/,"no muestra quién la publicó");
});
test("no abre medios que no sean https",()=>{assert.equal(safeMedia("javascript:alert(1)"),"");assert.equal(safeMedia("http://x.y/a"),"");});
test("solo se usa sin sesión y fuera de Eclipse",()=>{
 assert.match(html,/else\{authView\(\);void guestSharedPost\(\);\}/);assert.match(html,/if\(GYSTE_ECLIPSE\|\|session\)return;let m;/);
});
