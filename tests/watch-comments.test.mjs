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
test("Modo Charla: Comentar on any photo or video post opens the chat view, reels keep their own",()=>{
 assert.match(html,/const target=gysteChatTarget\(box\.closest\("\.post"\)\);if\(target\)\{await gysteOpenWatch\(target\);return;\}/);
 assert.match(html,/if\(!post\|\|post\.closest\("#reelstage"\)\)return null;/);
 assert.match(html,/return gallery\.querySelector\("\.media-frame img"\)\?gallery:null;/);
});
test("feed videos start muted and only the visible and next one are prepared",()=>{
 assert.match(html,/<video class="media" controls playsinline muted preload="none" data-feed-video/);
 assert.match(html,/rootMargin:"0px 0px 100% 0px"/);
 assert.match(html,/if\(gysteDataSaver\(\)\)return;/);
});
test("closing returns to the same point of the feed",()=>{
 assert.match(html,/scrollY=window\.scrollY/);
 assert.match(html,/window\.scrollTo\(\{top:scrollY,left:0,behavior:"instant"\}\)/);
});
