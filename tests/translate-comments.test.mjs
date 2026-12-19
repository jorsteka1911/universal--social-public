import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("Traducir sits next to Copiar in both comment kinds and is hidden unless supported",()=>{
 assert.equal((html.match(/data-copy-comment>Copiar<\/button><button type="button" class="comment-copy comment-translate" data-translate-comment>Traducir<\/button>/g)||[]).length,2);
 assert.match(html,/\.comment-translate\{display:none;margin-left:6px\}\nhtml\.gyste-can-translate \.comment-translate\{display:inline-block\}/);
});
test("only the browser's built-in translator is used: no external translation service",()=>{
 const block=html.slice(html.indexOf("// r151 · Traducir"),html.indexOf("// Copiar el texto de un comentario"));
 assert.ok(block.length>500);
 assert.doesNotMatch(block,/fetch\(|https?:\/\/|functions\.invoke|XMLHttpRequest/);
 assert.match(block,/self\.Translator\.create/);
});
test("a model download needs a second, explicit tap and warns about data",()=>{
 assert.match(html,/Descargar traductor \(usa datos una vez\)/);
 assert.match(html,/state!=="available"&&b\.dataset\.step!=="download"/);
});
test("translated text is inserted as text, never as HTML",()=>{
 assert.match(html,/p2\.textContent=String\(out\|\|""\)/);
});
