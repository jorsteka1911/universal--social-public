import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const version=JSON.parse(readFileSync(new URL("../version.json",import.meta.url),"utf8"));
const sw=readFileSync(new URL("../sw.js",import.meta.url),"utf8");
const build=/<meta name="gyste-build" content="([^"]+)">/.exec(html)[1];
// Funciones reales copiadas de index.html para probarlas aquí.
const grab=name=>{const i=html.indexOf("function "+name+"(");assert.ok(i>0,name);let d=0,j=html.indexOf("{",i);for(;j<html.length;j++){if(html[j]==="{")d++;else if(html[j]==="}"&&--d===0)break;}return html.slice(i,j+1);};
const RE=/const GYSTE_BUILD_RE=(\/.*\/);/.exec(html)[1];
const {gysteBuildNumber,gysteBuildLabel,classifyGysteBuild}=new Function(`const GYSTE_BUILD_RE=${RE};${grab("gysteBuildNumber")}${grab("gysteBuildLabel")}${grab("classifyGysteBuild")}return {gysteBuildNumber,gysteBuildLabel,classifyGysteBuild};`)();

test("version.json coincide SIEMPRE con la versión de index.html (si no, no se publica)",()=>{
 assert.deepEqual(Object.keys(version),["build"]);
 assert.equal(version.build,build);
 assert.ok(readFileSync(new URL("../version.json",import.meta.url)).length<1024,"menos de 1 KB");
});
test("números y nombres de versión",()=>{
 assert.equal(gysteBuildNumber("2026-12-19-r159-actualizador"),159);
 assert.equal(gysteBuildNumber("2026-12-19-r160"),160);
 assert.equal(gysteBuildNumber("basura"),-1);
 assert.equal(gysteBuildLabel("2026-12-19-r159-actualizador"),"r159 · 19 dic 2026");
 assert.equal(classifyGysteBuild("2026-12-19-r158-rachas","2026-12-19-r159-actualizador"),"different");
 assert.equal(classifyGysteBuild(build,build),"same");
 assert.equal(classifyGysteBuild(build,"<script>"),"unknown");
});
test("solo avisa cuando la publicada es MÁS nueva (nunca vuelve atrás)",()=>{
 assert.match(html,/if\(gysteBuildNumber\(latest\)>gysteBuildNumber\(GYSTE_BUILD\)\)\{gysteUpdateState\.latest=latest;if\(manual\|\|!await gysteAutoUpdate\(latest\)\)gysteShowUpdateBanner/);
});
test("consulta un archivo diminuto, sin caché, sin cookies, y como mucho cada 5 minutos",()=>{
 assert.match(html,/const t0=Date\.now\(\),r=await fetch\("\/version\.json\?t="\+t0,\{cache:"no-store",credentials:"omit"/);
 assert.match(html,/Date\.now\(\)-gysteUpdateState\.last<300000/);
 assert.doesNotMatch(html,/fetch\("\/index\.html"/,"ya no descarga la página entera");
});
test("actualizar protege borradores, no borra datos y evita bucles",()=>{
 const apply=grab("gysteApplyUpdate");
 assert.match(apply,/if\(!confirmNavigationDraft\(\)\)return false;/);
 assert.match(apply,/sessionStorage\.setItem\("gyste-update-tried"/);
 assert.match(apply,/const url="\/\?gyste-v="/);
 assert.ok(apply.indexOf("gysteDownloadBuild(url)")<apply.indexOf("location.replace(url)"),"r227: primero descarga, luego cambia");
 assert.match(apply,/^function gysteApplyUpdate[^\n]*\n if\(gysteInCall\(\)\)return "call";/);
 assert.doesNotMatch(apply,/localStorage\.clear|caches\.delete|indexedDB\.deleteDatabase|unregister/);
});
test("el service worker no sirve copias viejas de la app: navegación con parámetros va directa a la red",()=>{
 assert.match(sw,/\|\|url\.search\)return;/);
 assert.doesNotMatch(sw,/caches\.open/);
});
test("menú ⋯: versión visible y botón Buscar actualizaciones",()=>{
 assert.match(html,/Versión de GYSTE: <b>\$\{esc\(gysteBuildLabel\(GYSTE_BUILD\)\)\}<\/b>/);
 assert.match(html,/id="gyste-menu-update">🔄 Buscar actualizaciones</);
});
