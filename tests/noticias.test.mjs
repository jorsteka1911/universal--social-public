import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {createRequire} from "node:module";
import * as N from "../gyste-noticias-v01.mjs";
const api=createRequire(import.meta.url)("../api/noticias.js"),NOW=Date.parse("2026-12-23T08:00:00Z");
const item=(t,l,d="Tue, 22 Dec 2026 13:00:04 +0100",x="")=>`<item><title>${t}</title><link>${l}</link><dc:creator><![CDATA[Ana Ruiz]]></dc:creator><pubDate>${d}</pubDate>${x}</item>`;
const rss=b=>`<?xml version="1.0"?><rss version="2.0"><channel><title>Canal</title>${b}</channel></rss>`;
const stream=(txt,size=997)=>{const u=new TextEncoder().encode(txt);let i=0,cancelled=false;return{ok:true,get cancelled(){return cancelled;},get read(){return i;},body:{getReader:()=>({read:async()=>i>=u.length?{done:true}:{value:u.slice(i,i+=size),done:false},cancel:async()=>{cancelled=true;}})}};};
const res=()=>({h:{},code:0,setHeader(k,v){this.h[k]=v;},status(c){this.code=c;return this;},json(b){this.body=b;return this;}});
const GV=api.SOURCES[1],SINC=api.SOURCES[2];
test("saca titular, autor, fecha y enlace, y nada del texto del artículo",()=>{
 const x=api.parseItem(item("<![CDATA[Ni&ntilde;os &#8216;hoy&#8217; &amp; mañana]]>","https://es.globalvoices.org/a/",undefined,"<description>RESUMEN</description><content:encoded><![CDATA[TEXTO <img src=x>]]></content:encoded>"),GV,NOW);
 assert.equal(x.author,"Ana Ruiz");assert.equal(x.license,"CC BY 3.0");assert.match(x.title,/‘hoy’ & mañana/);assert.doesNotMatch(JSON.stringify(x),/RESUMEN|TEXTO|img/);
});
test("resuelve los enlaces relativos de SINC y rechaza otros sitios",()=>{
 assert.equal(api.parseItem(item("A","Noticias/uno"),SINC,NOW).url,"https://www.agenciasinc.es/Noticias/uno");
 for(const l of ["https://malo.example/a","javascript:alert(1)","https://es.globalvoices.org@malo.example/","https://es.globalvoices.org:8443/a"])assert.equal(api.parseItem(item("A",l),GV,NOW),null,l);
});
test("descarta fechas malas, futuras y muy antiguas",()=>{for(const d of ["nada","Tue, 22 Dec 2027 13:00:04 +0100","Tue, 22 Dec 2020 13:00:04 +0100"])assert.equal(api.parseItem(item("A","https://es.globalvoices.org/a",d),GV,NOW),null);});
test("corta la descarga cuando ya tiene bastantes titulares, con letras partidas entre trozos",async()=>{
 const big="<content:encoded><![CDATA["+"ñ".repeat(60000)+"]]></content:encoded>",s=stream(rss(Array.from({length:40},(_,i)=>item("Ñandú "+i,"https://es.globalvoices.org/"+i,undefined,big)).join("")),1001);
 const r=await api.readFeed(GV,async()=>s,NOW);assert.equal(r.length,12);assert.ok(r.every(x=>/^Ñandú \d+$/.test(x.title)));assert.ok(s.cancelled&&s.read<2_000_000);
});
test("rechaza lo que no es RSS o trae entidades",async()=>{for(const t of ["<html>x</html>",'<!DOCTYPE a [<!ENTITY b "c">]>'+rss(item("A","https://es.globalvoices.org/a"))])await assert.rejects(api.readFeed(GV,async()=>stream(t),NOW));});
test("si una fuente falla siguen las demás; si fallan todas, 503 sin caché",async()=>{
 let r=res();await api({method:"GET"},r,{now:NOW,fetch:async u=>{if(u.includes("nasa"))throw Error("x");return stream(rss(item("Uno "+u.length,new URL(u).origin+"/n"+u.length)));}});
 assert.equal(r.code,200);assert.equal(r.body.items.length,3);assert.equal(r.body.sources.find(s=>s.id==="espacio").ok,false);assert.match(r.h["Cache-Control"],/s-maxage=300/);
 r=res();await api({method:"GET"},r,{now:NOW,fetch:async()=>({ok:false})});assert.equal(r.code,503);assert.equal(r.h["Cache-Control"],"no-store");
 r=res();await api({method:"POST"},r,{});assert.equal(r.code,405);
});
const I=(title,topic="mundo",h=1,url)=>({title,topic,date:new Date(NOW-h*36e5).toISOString(),url:url||"https://es.globalvoices.org/"+encodeURIComponent(title),source:"Global Voices"});
test("OVNI y Deportes se llenan solos por palabras, sin falsos positivos claros",()=>{
 const l=N.clean({items:[I("El Pentágono publica archivos sobre ovnis"),I("La vida extraterrestre, a debate","espacio"),I("Fútbol femenino en Haití"),I("Atletas olímpicas piden igualdad"),I("La Organización Mundial de la Salud avisa"),I("El transporte público de Quito")]},NOW);
 assert.equal(N.pick(l,"ovni").length,2);assert.equal(N.pick(l,"deportes").length,2);assert.equal(N.pick(l,"todo").length,6);
});
test("«Todo» alterna temas",()=>{const l=N.clean({items:[I("a","mundo",1),I("b","mundo",2),I("c","ciencia",3),I("d","espacio",4)]},NOW);assert.deepEqual(N.pick(l,"todo").map(x=>x.topic),["mundo","ciencia","espacio","mundo"]);});
test("la app solo acepta enlaces https de las fuentes fijas",()=>{assert.equal(N.clean({items:[I("x","mundo",1,"https://malo.example/"),I("y","mundo",1,"http://es.globalvoices.org/")]},NOW).length,0);assert.deepEqual([...new Set(api.SOURCES.flatMap(s=>s.hosts))].sort(),[...N.HOSTS].sort());});
test("Inicio e invitado cargan las noticias sin romperse si fallan",()=>{const h=readFileSync(new URL("../index.html",import.meta.url),"utf8"),g=readFileSync(new URL("../gyste-invitado-v01.mjs",import.meta.url),"utf8");
 assert.match(h,/id="gyste-noticias-slot"/);assert.equal((h.match(/gyste-noticias-v01\.mjs\?v=r217"\)/g)||[]).length,2);assert.match(g,/gyste-guest-noticias/);});
test("la petición lleva la sesión del propio sitio: en vistas previas protegidas, sin ella Vercel responde 401",async()=>{N.resetMemory();let o;await assert.rejects(N.load(async(u,x)=>{o=x;return{ok:false,status:401};},NOW),e=>e.code==="N401");assert.equal(o.credentials,"same-origin");});
test("guarda los últimos titulares y no usa los de hace más de 7 días",()=>{const m=new Map(),s={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};assert.equal(N.readSaved(s,NOW),null);N.save(s,{updated:NOW,items:N.clean({items:[I("a")]},NOW)});assert.equal(N.readSaved(s,NOW+1000).items[0].title,"a");assert.equal(N.readSaved(s,NOW+8*864e5),null);});
