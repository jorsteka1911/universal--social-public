// r167 · Inicio más sencillo: nada se borra, todo queda en carpetas usables.
import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
test("post tools (Traducir, Escuchar, Revisar estafa) live in one «⋯ Herramientas» folder and still work",()=>{
 assert.match(html,/<details class="assist-more"><summary aria-label="Herramientas: traducir, escuchar y revisar estafa">⋯ Herramientas<\/summary><div class="assist-actions"><button type="button" class="secondary" data-assist="translate">Traducir<\/button><button type="button" class="secondary" data-assist="read">Escuchar<\/button><button type="button" class="secondary" data-assist="scan">Revisar estafa<\/button><\/div><\/details>/);
 assert.match(html,/document\.addEventListener\("click",e=>\{const b=e\.target\.closest\?\.\("\[data-assist\]"\)/,"delegated handler keeps the buttons working inside the folder");
 assert.match(html,/assist-alert/,"the scam warning stays visible outside the folder");
});
test("discovery blocks are grouped in «✨ Descubre más», remembered per session",()=>{
 assert.match(html,/function homeDiscoverFolderHTML\(inner\)\{if\(!inner\)return "";/);
 for(const id of ["gyste-retos-slot","gyste-worlds-inicio","gyste-creations-showcase","gyste-starter-gallery","gyste-starter-editorial"])assert.ok(html.includes(id),id);
 const f=html.indexOf("homeDiscoverFolderHTML(`"),end=html.indexOf("`)}",f);
 assert.ok(f>0&&end>f);
 const inner=html.slice(f,end);
 for(const id of ["gyste-retos-slot","gyste-worlds-inicio","gyste-creations-showcase","homePageDiscoveryHTML()","gyste-starter-gallery"])assert.ok(inner.includes(id),"inside folder: "+id);
 assert.ok(!inner.includes("homeSuggestionsHTML()"),"r178: «Personas que quizá conozcas» stays visible, like a social network");
 assert.ok(!inner.includes("gyste-shorts-slot"),"GYSTE shorts stay visible");
 assert.match(html,/sessionStorage\.setItem\("gyste-home-discover",e\.target\.open\?"1":"0"\)/);
});
test("no duplicates: inbox only in the bottom bar; Reels link kept inside «Más herramientas»",()=>{
 assert.ok(!html.includes('class="home-action-messages"'));
 assert.match(html,/\$\{navButton\("messages","Mensajes","✉"\)\}/);
 assert.match(html,/<summary>Más herramientas y espacios<\/summary><div class="home-links" aria-label="Tu comunidad"><button class="secondary" data-tab="reels">▶ Reels de la comunidad<\/button>/);
 for(const t of ["pages","spaces","stories","explore","feedback","studio","business","commercial","learn","history","series","challenges","saved","searchposts"])assert.ok(html.includes(`data-tab="${t}"`),"still reachable: "+t);
});
test("universal home: regional bulletins and page articles only for followers",()=>{
 assert.match(html,/pageFollows\(\)\.has\("cuba"\)\?cubaBriefHTML\(\):""/);
 assert.ok(!html.includes('(homeFilter==="all"||pageFollows().has("cuba"))?cubaBriefHTML()'));
 assert.match(html,/editorialFeed\(homeFilter==="all"\?"following":homeFilter,null,1\)/);
 assert.match(html,/function cubaBriefHTML|cubaBriefHTML=/,"the Cuba brief still exists for followers and in Páginas");
});
