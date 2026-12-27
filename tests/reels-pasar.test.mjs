import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import {posterFor,nearest} from "../gyste-reels-pasar-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("r250: el Reel visible es el más cercano",()=>{assert.equal(nearest(0,700,5),0);assert.equal(nearest(1390,700,5),2);assert.equal(nearest(9999,700,5),4);assert.equal(nearest(-50,700,5),0);});
test("r250: portada solo para los vídeos propios",()=>{assert.equal(posterFor("https://gyste-app.vercel.app/videos-gyste/kraken.mp4"),"/videos-gyste/kraken.jpg");assert.equal(posterFor("https://otro.test/videos-gyste/kraken.mp4"),"");});
test("r250: Reels abre a pantalla completa y se cierra con una llamada",()=>{assert.match(html,/gyste-reels-pasar-v01\.mjs\?v=r250/);assert.match(html,/return reelsView\(gysteReelsAuto\)/);assert.match(html,/alive:\(\)=>valid\(\)&&!document\.getElementById\("gyste-foreground-call"\)&&!gysteInCall\(\)/);});
