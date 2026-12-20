import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as m from "../gyste-postal-v01.mjs";

const ME="me",OTRO="otro",now=new Date(2026,11,20,10);
const ago=d=>new Date(now.getTime()-d*864e5).toISOString();
const foto=(o)=>({user_id:ME,audience:"public",media_type:"image/jpeg",media_url:"https://x.supabase.co/a.jpg",created_at:ago(1),likes:0,...o});

test("fechas de la postal en español", ()=>{
 assert.equal(m.weekLabel(now),"14 al 20 de diciembre");
 assert.equal(m.weekLabel(new Date(2026,11,3)),"27 de noviembre al 3 de diciembre");
 assert.equal(m.fileName(now),"gyste-postal-2026-12-20.png");
});

test("solo fotos PROPIAS, públicas, de esta semana; las más queridas primero y sin repetir", ()=>{
 const urls=m.pickPhotos([
  foto({media_url:"https://x/1.jpg",likes:1}),foto({media_url:"https://x/2.jpg",likes:9}),foto({media_url:"https://x/2.jpg",likes:9}),
  foto({media_url:"https://x/3.jpg"}),foto({media_url:"https://x/4.jpg"}),foto({media_url:"https://x/5.jpg"}),
 ],ME,now);
 assert.equal(urls.length,4);assert.equal(urls[0],"https://x/2.jpg");assert.equal(new Set(urls).size,4);
});

test("intento de romperlo: fotos de otros, privadas, vídeos, viejas, futuras o con enlaces raros no entran", ()=>{
 const urls=m.pickPhotos([
  foto({user_id:OTRO}),foto({audience:"selected"}),foto({audience:"friends"}),foto({media_type:"video/mp4"}),
  foto({created_at:ago(8)}),foto({created_at:new Date(now.getTime()+864e5).toISOString()}),
  foto({media_url:"javascript:alert(1)"}),foto({media_url:"http://inseguro/a.jpg"}),foto({media_url:null}),null,{},
 ],ME,now);
 assert.deepEqual(urls,[]);
 assert.deepEqual(m.pickPhotos(null,ME,now),[]);
});

test("intento de romperlo: el dibujo aguanta nombres raros, cifras extrañas y fotos que no cargan", ()=>{
 const calls=[];const ctx=new Proxy({},{get:(t,k)=>k==="measureText"?(s=>({width:String(s).length*30})):k==="createLinearGradient"?(()=>({addColorStop(){}})):typeof k==="string"&&/^(fillText|drawImage)$/.test(k)?((...a)=>calls.push([k,a[0]])):(t[k]??(()=>{})),set:(t,k,v)=>{t[k]=v;return true;}});
 const canvas={getContext:()=>ctx};
 m.drawPostal(canvas,{name:"\u0000<script>Ana</script>".repeat(5),stats:{posts:-3,hearts:"x",people:2.7},images:[null,undefined],now});
 assert.equal(canvas.width,1080);assert.equal(canvas.height,1350);
 const texts=calls.filter(c=>c[0]==="fillText").map(c=>c[1]);
 assert.ok(texts.includes("0")&&texts.includes("2"),"cifras saneadas: "+texts.join("|"));
 assert.ok(texts.every(t=>!/\u0000/.test(t)));assert.ok(texts.some(t=>t.length<=40&&t.startsWith("<script>")),"el nombre se recorta y se dibuja como texto, no como HTML");
 assert.equal(calls.filter(c=>c[0]==="drawImage").length,0,"sin fotos → tarjeta de texto");
 assert.equal(m.phrase({posts:0,hearts:0}),"Una semana tranquila, con mi gente cerca.");
});

test("index.html: postal solo al pulsar, sin fotos en ahorro máximo, solo lectura", ()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const fn=html.slice(html.indexOf("async function gysteMakePostal"),html.indexOf("let gysteReelEditorBusy"));
 assert.match(fn,/import\("\/gyste-postal-v01\.mjs\?v=r186"\)/);
 assert.match(fn,/if\(!lite&&summary\.mine\.posts\)/,"ahorro máximo: sin descargar fotos");
 assert.match(fn,/\.eq\("user_id",uid\)\.eq\("audience","public"\)/,"solo fotos propias y públicas");
 assert.doesNotMatch(fn,/\.(insert|update|upsert|delete|rpc)\(/,"no escribe en la base de datos");
 assert.match(html,/onPostal:\(\)=>gysteMakePostal\(summary,ok,lite\)/);
 const mod=readFileSync(new URL("../gyste-postal-v01.mjs",import.meta.url),"utf8");
 assert.doesNotMatch(mod,/innerHTML/);assert.doesNotMatch(mod,/#1877F2/i);
 assert.match(mod,/URL\.revokeObjectURL/,"libera la memoria al cerrar");
});

test("intento de romperlo: si una foto impide exportar la imagen, la postal se rehace sin fotos", async ()=>{
 const prev=globalThis.Image;
 globalThis.Image=class{set src(v){this.width=this.naturalWidth=100;this.height=100;queueMicrotask(()=>this.onload());}};
 try{
  let made=0;const ctx2d=()=>new Proxy({},{get:(t,k)=>k==="measureText"?(()=>({width:10})):k==="createLinearGradient"?(()=>({addColorStop(){}})):(()=>{}),set:()=>true});
  const doc={createElement:()=>{const c={drawn:0,getContext:()=>{const x=ctx2d();return new Proxy(x,{get:(t,k)=>k==="drawImage"?(()=>{c.drawn++;}):t[k]});},toBlob(cb){if(c.drawn)throw new DOMException("tainted","SecurityError");cb({size:1});}};made++;return c;}};
  const r=await m.makePostal({name:"Ana",stats:{posts:2,hearts:1,people:3},urls:["https://x/a.jpg","https://x/b.jpg"],now,doc});
  assert.equal(r.photos,0);assert.ok(r.blob);assert.equal(made,2,"se dibujó una segunda vez, sin fotos");
 }finally{globalThis.Image=prev;}
});
