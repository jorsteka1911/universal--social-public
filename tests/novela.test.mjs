import test from "node:test";import assert from "node:assert/strict";import {readFileSync,existsSync} from "node:fs";
import * as N from "../gyste-novela-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8"),src=readFileSync(new URL("../gyste-novela-v01.mjs",import.meta.url),"utf8");
const row=(f,c="x")=>({id:f,content:c,media_url:N.BASE+f+".mp4"});
test("capítulos en orden y sin repetir; después los demás",()=>{const v=N.toVideos([row("kraken","🐙 El kraken existió"),row("capitulo-10"),row("capitulo-3"),row("capitulo-2"),row("capitulo-2")]);assert.deepEqual(v.map(x=>x.title),["Capítulo 2","Capítulo 3","Capítulo 10","🐙 El kraken existió"]);});
test("no acepta vídeos de otros sitios",()=>{assert.equal(N.toVideos([{media_url:"https://otro.com/videos-gyste/a.mp4"},{media_url:N.BASE+"../x.mp4"},{media_url:null},null]).length,0);});
test("solo lee, solo lo público",()=>{assert.doesNotMatch(src,/\.(insert|update|upsert|delete|rpc)\(/);assert.match(src,/eq\("audience","public"\)/);});
test("aparece en la entrada, en Inicio y sin cuenta",()=>{assert.equal((html.match(/id="gyste-novela-slot"/g)||[]).length,2);assert.match(html,/novela:host=>import/);assert.match(html,/gysteMountNovela\(valid\)/);});
test("cada vídeo tiene su portada",()=>{for(const f of ["capitulo-2","capitulo-3","capitulo-4","kraken"])for(const e of ["mp4","jpg"])assert.ok(existsSync(new URL(`../videos-gyste/${f}.${e}`,import.meta.url)),f+e);});
