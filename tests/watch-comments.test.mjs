import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("both comment kinds offer Copiar and selectable text",()=>{
 assert.equal((html.match(/class="comment-copy" data-copy-comment>Copiar<\/button>/g)||[]).length,2);
 assert.match(html,/<div class="comment-text">\$\{esc\(media\?reelMediaCaption\(c\):c\.content\)\}<\/div>/);
 assert.match(html,/\.comment-text,\.reel-comment-text\{-webkit-user-select:text;user-select:text\}/);
});
test("watch view moves the same video and restores it with placeholders",()=>{
 assert.match(html,/top\.append\(frame\);bottom\.append\(box\);/);
 assert.match(html,/framePh\.replaceWith\(frame\)/);
 assert.match(html,/boxPh\.replaceWith\(box\);if\(wasHidden\)box\.classList\.add\("hidden"\)/);
 assert.doesNotMatch(html,/cloneNode\(true\)[^\n]*gyste-watch/);
});
test("feed refresh does not rebuild the page while the watch view is open",()=>{
 assert.match(html,/document\.querySelector\("dialog\[open\],\.media-overlay,\.gyste-watch-dock"\)/);
});
test("copy falls back to selecting the text when the clipboard is refused",()=>{
 assert.match(html,/navigator\.clipboard\?\.writeText/);
 assert.match(html,/Mantén pulsado el texto para copiarlo/);
});
