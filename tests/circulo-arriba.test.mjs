import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("r188: las pestañas Para ti · Mi Círculo · Siguiendo van arriba del todo en Inicio", ()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/shell\(`\n\$\{!sharedPostId&&!activeSpace\?filtersHTML\(\):""\}\n\$\{contentFirst&&page===0&&homeFilter==="all"\?'<div id="gyste-novela-slot"><\/div>':""\}\n\$\{contentFirst\?`<section class="panel home-launch"/);
 const feed=html.slice(html.indexOf('${!sharedPostId&&!activeSpace?filtersHTML():""}'),html.indexOf("${!contentFirst?composerHTML"));
 assert.equal((feed.match(/filtersHTML\(\)/g)||[]).length,1,"una sola fila de pestañas, sin duplicar");
});
test("r189: botón de elegir archivo con el estilo de GYSTE en toda la app", ()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/input\[type=file\]::file-selector-button\{[^}]*border:1\.5px solid var\(--mint\)[^}]*min-height:44px/);
 assert.match(html,/>🫂 Mi Círculo</);
});
