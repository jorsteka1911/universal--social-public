import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import test from "node:test";

const root=new URL("../",import.meta.url);
const html=readFileSync(new URL("index.html",root),"utf8");
const {shorts,shortTopics}=await import("../gyste-cortos-v01.mjs");

test("r225: Inicio starts with the launch bar, people to call, stories and the feed; «Tu algoritmo» after the feed",()=>{
 assert.doesNotMatch(html,/class="gyste-home-heading"/);
 const launch=html.indexOf('${contentFirst?`<section class="panel home-launch"');
 const stories=html.indexOf("${contentFirst?homeStoriesHTML()");
 const circle=html.indexOf("${contentFirst?homeCircleHTML()");
 const feed=html.indexOf('<div id="feed">',stories),taste=html.indexOf('<details class="panel gyste-taste"');
 assert.ok(launch>0&&launch<circle&&circle<stories&&stories<feed&&feed<taste);
 assert.doesNotMatch(html,/publicaciones de miembros en esta página/);
 assert.match(html,/\$\{navButton\("messages","Eclipse","✉"\)\}/);assert.match(html,/\["messages","notifications"\]\.includes\(dest\)\?unreadBadge\(dest\)/); // r167: inbox with badge in the bottom bar, no duplicate in the launch bar
});
test("shorts rail sits right after the first member post and loads lazily",()=>{
 assert.match(html,/<div id="feed">\$\{communityCards\[0\]\|\|""\}\$\{contentFirst&&page===0\?'<div id="gyste-shorts-slot"><\/div>(?:<div id="gyste-retos-slot"><\/div>)?':""\}/);
 assert.match(html,/import\("\/gyste-cortos-v01\.mjs\?v=r(1(49|5[0-9])|25[0-9])"\)/);
});
test("every short exists in the repository, has a topic, poster and a source credit",()=>{
 assert.ok(shorts.length>=8);
 for(const t of ["Calistenia","OVNI y cielo","Espiritualidad"])assert.ok(shorts.some(s=>s.topic===t),t);
 for(const s of shorts){
  assert.ok(shortTopics.includes(s.topic),s.id);
  for(const path of [s.src,s.poster,s.track].filter(Boolean)){
   const file=new URL(path.slice(1),root);assert.ok(existsSync(file),path);assert.ok(statSync(file).size<600000,path+" stays light for slow connections");
  }
  assert.ok(s.credit.length>10,s.id);
 }
 assert.ok(shorts.filter(s=>/original de GYSTE/.test(s.credit)).every(s=>s.src.startsWith("/shorts-gyste/")));
 assert.match(shorts.find(s=>s.id==="cielo-registrar").credit,/no es una grabación real/);
});
test("viewer starts muted, inline and never offers download",()=>{
 const src=readFileSync(new URL("gyste-cortos-v01.mjs",root),"utf8");
 assert.match(src,/v\.playsInline=true;v\.setAttribute\("playsinline",""\);v\.muted=true/);
 assert.match(src,/controlslist","nodownload noremoteplayback"/);
 assert.match(src,/v\.pause\(\);v\.removeAttribute\("src"\);v\.load\(\)/);
});
test("quick call reuses the profile call intent and only for people you follow",()=>{
 assert.match(html,/call\.setAttribute\("aria-label","Llamar a "\+label\)/);
 assert.match(html,/if\(!active\(\)\|\|!following\.has\(callPeer\)\|\|!confirmNavigationDraft\(\)\)return;try\{sessionStorage\.setItem\("gyste-call-start-v1",JSON\.stringify\(\{peer:callPeer,video:false\}\)\);\}catch\{\}/);
});
test("GYSTE identity: no third-party brand colours in the new Inicio styles",()=>{
 const css=html.slice(html.indexOf("/* r149 · Inicio variado"),html.indexOf("</style>",html.indexOf("/* r149 · Inicio variado")));
 assert.ok(css.length>500);
 assert.doesNotMatch(css,/#1877f2|#0866ff|#e1306c|#833ab4/i);
 assert.match(css,/#4de3be,#25aacf/);
});
