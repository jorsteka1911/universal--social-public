// r163 · Monedas: EUR por defecto, USD alternativo, cambio oficial del BCE sin valores inventados, céntimos enteros.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import * as M from "../gyste-moneda-v01.mjs";
import * as C from "../gyste-comercio-v01.mjs";
const require=createRequire(import.meta.url);
const {parseEcb}=require("../api/fx.js");
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const FX={base:"EUR",date:"2026-12-18",usd:"1.0412",fetchedAt:0,source:"Banco Central Europeo"};
const store=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),m};};

test("EUR es la moneda por defecto; USD alternativa; CUP no existe como moneda de GYSTE",()=>{
 assert.equal(M.DEFAULT_CURRENCY,"EUR");
 assert.deepEqual(Object.keys(M.CURRENCIES),["EUR","USD"]);
 assert.equal(M.isCurrency("CUP"),false);
 const s=store();assert.equal(M.getPreference(s,"u1"),"EUR");
 assert.equal(M.setPreference(s,"u1","USD"),true);assert.equal(M.getPreference(s,"u1"),"USD");
 assert.equal(M.setPreference(s,"u1","CUP"),false);assert.equal(M.getPreference(s,"u2"),"EUR");
});

test("1 € se convierte con el tipo real del BCE, sin coma flotante, ida y vuelta",()=>{
 assert.equal(M.convertMinor(100,"EUR","USD",FX),104);// 1,00 € = 1,0412 $ → 1,04 $
 assert.equal(M.convertMinor(1250,"EUR","USD",FX),1302);// 12,50 € × 1,0412 = 13,015 → 13,02 $
 assert.equal(M.convertMinor(104,"USD","EUR",FX),100);
 assert.equal(M.convertMinor(100,"EUR","EUR",FX),100);
 assert.equal(M.convertMinor(29,"EUR","USD",FX),30);// 0,30194 → 0,30
 assert.equal(M.convertMinor(100000000000,"EUR","USD",FX),104120000000);
 assert.equal(M.convertMinor(100,"EUR","USD",{...FX,usd:"abc"}),null);
 assert.equal(M.convertMinor(100,"EUR","USD",null),null,"sin tipo no se inventa nada");
 assert.equal(M.convertMinor(-1,"EUR","USD",FX),null);
 assert.equal(M.convertMinor(1.5,"EUR","USD",FX),null);
});

test("toMinor y parsePriceText: formato estricto",()=>{
 assert.equal(M.toMinor("12,50"),1250);assert.equal(M.toMinor("12.5"),1250);assert.equal(M.toMinor("7"),700);
 for(const bad of ["-1","1,234","1.250,00","abc","","1e3"])assert.equal(M.toMinor(bad),null,bad);
 assert.deepEqual(M.parsePriceText("12,50 €"),{minor:1250,currency:"EUR"});
 assert.deepEqual(M.parsePriceText("$12.50"),{minor:1250,currency:"USD"});
 assert.deepEqual(M.parsePriceText("4,99 €"),{minor:499,currency:"EUR"});
 assert.deepEqual(M.parsePriceText("10 USD"),{minor:1000,currency:"USD"});
 assert.deepEqual(M.parsePriceText(M.formatMinor(1250,"EUR")),{minor:1250,currency:"EUR"});
 assert.deepEqual(M.parsePriceText(M.formatMinor(1250,"USD")),{minor:1250,currency:"USD"});
 for(const bad of ["500 CUP","12","€ 12 $","precio a consultar","12,50 € al mes"])assert.equal(M.parsePriceText(bad),null,bad);
});

test("priceView muestra original, equivalente, fecha y la moneda preferida primero",()=>{
 const v=M.priceView({minor:100,currency:"EUR"},"EUR",FX);
 assert.equal(v.main,M.formatMinor(100,"EUR"));assert.equal(v.secondary,"≈ "+M.formatMinor(104,"USD"));
 assert.match(v.note,/BCE del 18\/12\/2026: 1 € = 1,0412 \$/);
 const u=M.priceView({minor:100,currency:"EUR"},"USD",FX);
 assert.equal(u.main,"≈ "+M.formatMinor(104,"USD"));assert.match(u.secondary,/precio del negocio/);
 const none=M.priceView({minor:100,currency:"EUR"},"USD",null);
 assert.equal(none.main,M.formatMinor(100,"EUR"));assert.equal(none.equivalent,"");assert.match(none.note,/Sin tipo de cambio/);
});

test("loadFx: caché 6 h, red, y si falla el último conocido con su fecha (nunca inventado)",async()=>{
 M.resetMemo();const s=store();let calls=0;
 const ok=async()=>{calls++;return {ok:true,json:async()=>({base:"EUR",date:"2026-12-18",rates:{USD:"1.0412"}})};};
 let r=await M.loadFx({fetchImpl:ok,storage:s,now:1000});assert.equal(r.fx.usd,"1.0412");assert.equal(r.stale,false);assert.equal(calls,1);
 M.resetMemo();r=await M.loadFx({fetchImpl:ok,storage:s,now:2000});assert.equal(calls,1,"desde la caché del teléfono");
 M.resetMemo();const fail=async()=>{throw Error("sin red");};
 r=await M.loadFx({fetchImpl:fail,storage:s,now:1000+7*3600e3});assert.equal(r.stale,true);assert.equal(r.fx.date,"2026-12-18");
 M.resetMemo();r=await M.loadFx({fetchImpl:fail,storage:store(),now:0});assert.equal(r.fx,null);
 M.resetMemo();r=await M.loadFx({fetchImpl:async()=>({ok:true,json:async()=>({base:"EUR",date:"2026-12-18",rates:{USD:"99"}})}),storage:store(),now:0});assert.equal(r.fx,null,"tipo absurdo rechazado");
});

test("api/fx: interpreta el XML oficial del BCE y rechaza datos raros",()=>{
 const xml=`<?xml version="1.0" encoding="UTF-8"?><gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref"><gesmes:subject>Reference rates</gesmes:subject><Cube><Cube time='2026-12-18'><Cube currency='USD' rate='1.0412'/><Cube currency='JPY' rate='160.12'/></Cube></Cube></gesmes:Envelope>`;
 assert.deepEqual(parseEcb(xml).rates,{USD:"1.0412"});assert.equal(parseEcb(xml).date,"2026-12-18");
 assert.equal(parseEcb(xml.replace("1.0412","9.9")),null);
 assert.equal(parseEcb(xml.replace("2026-12-18","2026-02-30")),null);
 assert.equal(parseEcb("<!DOCTYPE x [<!ENTITY a 'b'>]>"+xml),null);
 assert.equal(parseEcb("nada"),null);
 const src=readFileSync(new URL("../api/fx.js",import.meta.url),"utf8");
 assert.match(src,/const ECB_URL="https:\/\/www\.ecb\.europa\.eu\/stats\/eurofxref\/eurofxref-daily\.xml"/);
 assert.doesNotMatch(src,/req\.query|req\.url/,"fuente fija, sin parámetros");
});

test("catálogo: el precio se escribe con importe + moneda y se muestra con equivalente",()=>{
 const v=C.validateProduct({title:"Café",price_amount:"1",price_currency:"EUR"});
 assert.equal(v.ok,true);assert.deepEqual(M.parsePriceText(v.row.price_text),{minor:100,currency:"EUR"});
 assert.equal(C.validateProduct({title:"Café",price_amount:"1",price_currency:"CUP"}).ok,false);
 assert.equal(C.validateProduct({title:"Café",price_amount:"uno",price_currency:"EUR"}).ok,false);
 assert.equal(C.validateProduct({title:"Café",price_amount:"",price_currency:"EUR"}).row.price_text,null);
 C.setFxState({fx:FX,stale:false},"EUR");
 const p=C.cleanProduct({id:"0b1e5700-0000-4000-8000-000000000001",business_id:"0b1e5700-0000-4000-8000-000000000002",title:"Café",price_text:v.row.price_text,active:true});
 const out=C.priceHTML(p,{detail:true});
 assert.ok(out.includes(M.formatMinor(100,"EUR"))&&out.includes("≈ "+M.formatMinor(104,"USD"))&&out.includes("18/12/2026"),out);
 C.setFxState({fx:null,stale:true},"EUR");
 assert.doesNotMatch(C.priceHTML(p),/≈/,"sin tipo no hay equivalencia");
 const src=readFileSync(new URL("../gyste-comercio-v01.mjs",import.meta.url),"utf8");
 assert.doesNotMatch(src,/CUP/);
});

test("index.html: ajuste de moneda, equivalencias de promociones y versión r163",()=>{
 assert.match(html,/id="gyste-moneda-setting"/);
 assert.match(html,/data-moneda="EUR"/);assert.match(html,/data-moneda="USD"/);
 assert.match(html,/void gysteBindMoneda\(uid\);/);
 assert.match(html,/data-offer-price="\$\{esc\(o\.price\)\}"/);
 assert.match(html,/import\("\/gyste-moneda-v01\.mjs\?v=20261219-catalog-price"\)/);
 assert.match(html,/name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}/);
});

test("precio guardado por GYSTE: separador español de miles conserva céntimos y moneda",()=>{
 for(const currency of ["EUR","USD"])for(const amount of ["9999","10000","12345,67","999999999,99"]){
  const v=C.validateProduct({title:"Producto",price_amount:amount,price_currency:currency});
  assert.equal(v.ok,true);
  assert.deepEqual(M.parsePriceText(v.row.price_text),{minor:M.toMinor(amount),currency});
 }
 for(const bad of ["1.234 €","1.234 $","12,345.67 USD","12.34,67 €","1.234,67 CUP","€ 1.234,67 USD"]){
  assert.equal(M.parsePriceText(bad),null,bad);
 }
});
