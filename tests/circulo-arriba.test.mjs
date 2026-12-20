import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("r188: las pestañas Para ti · Mi Círculo · Siguiendo van arriba del todo en Inicio", ()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/shell\(`\n\$\{!sharedPostId&&!activeSpace\?filtersHTML\(\):""\}\n\$\{contentFirst\?`<section class="panel home-launch"/);
 const feed=html.slice(html.indexOf('${!sharedPostId&&!activeSpace?filtersHTML():""}'),html.indexOf("${!contentFirst?composerHTML"));
 assert.equal((feed.match(/filtersHTML\(\)/g)||[]).length,1,"una sola fila de pestañas, sin duplicar");
});
