import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {W,H,MAX_CHARS,MIN_SEC,MAX_SEC,TEMPLATES,graphemes,cleanText,cleanBadge,splitCaptions,coverRect,dragFocus,activeCaption,pickMime,fileForBlob} from "../gyste-editor-reel-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const src=readFileSync(new URL("../gyste-editor-reel-v01.mjs",import.meta.url),"utf8");

test("vídeo vertical 9:16 y 4 plantillas con colores propios de GYSTE",()=>{
 assert.equal(W/H,9/16);
 assert.deepEqual(Object.keys(TEMPLATES),["calistenia","negocio","frase","viaje"]);
 assert.doesNotMatch(src,/#1877F2/i);
});
test("los subtítulos salen del texto, cortos y en orden",()=>{
 const p=splitCaptions("Hoy completé 20 dominadas. Constancia cada día, sin excusas y con mucha energía para seguir.");
 assert.ok(p.chunks.length>=2);
 assert.ok(p.chunks.every(c=>graphemes(c.text).length<=42&&c.end>c.start));
 for(let i=1;i<p.chunks.length;i++)assert.ok(p.chunks[i].start>=p.chunks[i-1].end-1e-9);
 assert.ok(p.duration>=MIN_SEC&&p.duration<=MAX_SEC);
 assert.equal(activeCaption(p.chunks,p.chunks[0].start+0.01),p.chunks[0]);
 assert.equal(activeCaption(p.chunks,0),null);
});
test("texto de 2000 letras: se corta con aviso y no pasa de 30 s",()=>{
 const p=splitCaptions("palabra ".repeat(250));
 assert.equal(p.truncated,true);assert.ok(graphemes(p.text).length<=MAX_CHARS);
 assert.ok(p.duration<=MAX_SEC);assert.ok(p.chunks.at(-1).end<=MAX_SEC);
});
test("emojis y palabras gigantes nunca se parten mal",()=>{
 const fam="👨‍👩‍👧‍👦",thumb="👍🏽";
 assert.equal(graphemes(fam+thumb).length,2);
 const p=splitCaptions((fam+thumb).repeat(40));
 assert.ok(p.chunks.length>=2);
 assert.ok(p.chunks.every(c=>!/\uFFFD/.test(c.text)&&graphemes(c.text).every(g=>g===fam||g===thumb)));
 assert.equal(cleanText("a\u202Eb\u0000c").text,"abc");
});
test("texto vacío: sin subtítulos, duración mínima",()=>{
 const p=splitCaptions("   ");assert.deepEqual(p.chunks,[]);assert.equal(p.duration,MIN_SEC);
});
test("el encuadre nunca se sale de la foto (foto apaisada con la cara en el borde)",()=>{
 for(const focus of [{x:0,y:.5},{x:1,y:.5},{x:-5,y:9},{x:NaN,y:NaN,zoom:99}]){
  const r=coverRect(4000,1000,focus);
  assert.ok(r.sx>=0&&r.sy>=0&&r.sx+r.sw<=4000+1e-6&&r.sy+r.sh<=1000+1e-6,JSON.stringify(r));
  assert.ok(Math.abs(r.sw/r.sh-9/16)<1e-9);
 }
 assert.ok(coverRect(4000,1000,{x:0}).sx===0&&coverRect(4000,1000,{x:1}).sx>3000);
 const moved=dragFocus({x:.5,y:.5,zoom:1},100,0,4000,1000,360,640);
 assert.ok(moved.x<.5,"arrastrar a la derecha mueve la foto a la derecha");
 const edge=dragFocus({x:.5,y:.5,zoom:1},-99999,0,4000,1000,360,640),r=coverRect(4000,1000,edge);
 assert.ok(Math.abs(r.sx+r.sw-4000)<1e-6);
});
test("formato de vídeo: el archivo siempre es video/webm o video/mp4 limpio",()=>{
 class Rec{static isTypeSupported(t){return t.startsWith("video/webm");}}
 assert.equal(pickMime(Rec,true),"video/webm;codecs=vp8,opus");
 assert.equal(pickMime(undefined),"");
 const f=fileForBlob(new Blob(["x"],{type:"video/webm;codecs=vp8,opus"}),5);
 assert.equal(f.type,"video/webm");assert.equal(f.name,"gyste-reel-5.webm");
 assert.equal(fileForBlob(new Blob(["x"],{type:"video/mp4;codecs=avc1"})).type,"video/mp4");
});
test("todo ocurre en el teléfono: sin red, sin base de datos, sin servicios de pago",()=>{
 assert.doesNotMatch(src,/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|supabase|\.from\(\s*["']|\.insert\(|https?:\/\//);
});
test("index.html: botones en Inicio y Estudio, y publica con el flujo de reels existente",()=>{
 assert.match(html,/id="quick-reel-editor"/);
 assert.match(html,/id="studio-reel-editor"/);
 assert.match(html,/import\("\/gyste-editor-reel-v01\.mjs\?v=r[1-9][0-9]{2}"\)/);
 assert.match(html,/preset,onDone:async\(file,caption\)=>\{if\(me\?\.id!==uid\)return;await goReelCompose\(file,caption\);\}/);
 assert.match(html,/name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}/);
});
test("r160 · tarjeta del reto: datos extraños se limpian",()=>{
 assert.equal(cleanBadge(null),null);assert.equal(cleanBadge({title:"  "}),null);
 assert.deepEqual(cleanBadge({title:"Core\u0000 y equilibrio",day:"99",completed:true}),{title:"Core y equilibrio",day:7,total:7,completed:true});
 assert.deepEqual(cleanBadge({title:"X".repeat(90),day:-4,completed:true}),{title:"X".repeat(40),day:0,total:7,completed:false});
 assert.equal(cleanBadge({title:"A",day:NaN}).day,0);
});
