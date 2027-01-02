import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import * as A from "../gyste-atencion-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8"),src=readFileSync(new URL("../gyste-atencion-v01.mjs",import.meta.url),"utf8");
const S={gancho:.8,comp:.7,loop:0,scroll:.1,mismatch:.1,save:.5,share:.5,sub:.5,comentario:.5};
test("la fricción baja la nota y engañar en el gancho pesa más que el scroll",()=>{
 const p=A.EJES["el-pan"];assert.ok(A.indices(p,{...S,mismatch:.9}).ranking<A.indices(p,S).ranking);
 assert.ok(A.indices(p,{...S,mismatch:1}).friccion>A.indices(p,{...S,scroll:1}).friccion);});
test("la rabia sin reparación resta; con reparación suma",()=>{
 const p={a:.9,r:.9,j:.1,u:.2};const sin=A.indices({...p,ancla:0},S).ranking,con=A.indices({...p,ancla:1},S).ranking,nada=A.indices({...p,r:0,ancla:0},S).ranking;
 assert.ok(sin<nada&&nada<con,[sin,nada,con].join());});
test("comparar con lo normal: la mitad en lo normal, nunca pasa de 1",()=>{assert.equal(A.frenteANormal(.005,.005),.5);assert.ok(A.frenteANormal(1,.005)<1);assert.equal(A.frenteANormal(0,.005),0);});
test("el guion que falla un filtro no se graba aunque tenga un 10",()=>{const n={gancho:10,energia:10,compartir:10,curiosidad:10,humanidad:10},f={verdad:1,logica:1,dignidad:1,promesa:1};
 assert.equal(A.revisarGuion(f,n).nota,100);assert.equal(A.revisarGuion(f,n).decision,"Se graba");assert.match(A.revisarGuion({...f,logica:0},n).decision,/No se graba/);});
const E=Object.keys(A.EJES).map((k,i)=>({key:k+":0",p:{id:k,media_url:"https://gyste-app.vercel.app/videos-gyste/"+k+".mp4",created_at:"2026-12-27T10:00:00Z"}}));
test("ordenar no pierde ni repite vídeos, y lo ya visto entero se va atrás",()=>{
 const a=A.ordenar(E,null);assert.deepEqual(a.map(x=>x.key).sort(),E.map(x=>x.key).sort());
 const first=a[0].p;const s=A.anotar(null,{id:first.id,url:first.media_url},{ms:60000,comp:1,loops:0});
 assert.ok(A.ordenar(E,s).findIndex(x=>x.p.id===first.id)>8);});
test("aprende el estilo que acabas y aun así mete algo distinto",()=>{
 let s=null;for(const k of ["cafe-jueves","plato-de-mas","nino-del-hospital","pendulos","cafe-jueves","plato-de-mas","nino-del-hospital","cafe-jueves","plato-de-mas"])s=A.anotar(s,{id:k,url:"/videos-gyste/"+k+".mp4"},{ms:50000,comp:1,loops:1});
 const e=A.limpiar(s).e;assert.ok(e.calmado>e.directo);assert.match(A.resumen(s),/tranquilos/);
 const top=A.ordenar(E,s).slice(0,8).map(x=>A.principal(A.ejesDe(x.p.media_url)));assert.ok(new Set(top).size>=2,top.join());});
test("lo guardado dañado o enorme no rompe nada",()=>{for(const x of ["{",null,"[]",'{"p":{"x":5},"e":7}',{p:{"<b>":{n:1}}}])assert.deepEqual(A.limpiar(x).p,{});
 let s={p:{}};for(let i=0;i<500;i++)s.p["v"+i]={n:1,c:1,t:i};assert.equal(Object.keys(A.limpiar(s).p).length,300);});
test("un vistazo de menos de 2,5 s cuenta como no enganchó",()=>{const s=A.anotar(null,{id:"x1",url:""},{ms:900,comp:.02,loops:0});assert.equal(s.p.x1.s,1);});
test("solo en el teléfono, se borra con «Empezar de cero» y está en la privacidad",()=>{
 assert.doesNotMatch(src,/fetch\(|supabase|innerHTML|XMLHttp|sendBeacon/);assert.match(html,/removeItem\("gyste-atencion-v1:"\+uid\)/);
 assert.match(readFileSync(new URL("../privacidad.html",import.meta.url),"utf8"),/cuánto viste de cada vídeo/);});
