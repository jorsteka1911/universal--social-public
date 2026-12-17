import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const source=await readFile(new URL("../api/creative-status.js",import.meta.url),"utf8");
const {default:handler}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
function request(method){const r={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};handler({method},r);return r;}
test("unavailable engines and billing disabled",()=>{const r=request("GET");assert.equal(r.code,200);assert.equal(r.body.billingEnabled,false);for(const k of ["sceneGeneration","imageAnimation","automaticNarration"])assert.equal(r.body[k].available,false);assert.equal(r.headers["Cache-Control"],"no-store");});
test("reject writes",()=>{const r=request("POST");assert.equal(r.code,405);assert.equal(r.headers.Allow,"GET");});

test("all unavailable engines explain why",()=>{const r=request("GET");for(const k of ["sceneGeneration","imageAnimation","automaticNarration"])assert.equal(r.body[k].reason,"provider_not_connected");assert.equal(r.headers["X-Content-Type-Options"],"nosniff");});
test("reject other modifying methods",()=>{for(const method of ["PUT","PATCH","DELETE"])assert.equal(request(method).code,405);});

test("security headers apply to success and errors",()=>{for(const method of ["GET","POST"]){const r=request(method);assert.equal(r.headers["X-Frame-Options"],"DENY");assert.equal(r.headers["Referrer-Policy"],"no-referrer");assert.match(r.headers["Content-Security-Policy"],/frame-ancestors 'none'/);}});

test("creative status restricts cross-origin embedding",()=>{for(const method of ["GET","POST"])assert.equal(request(method).headers["Cross-Origin-Resource-Policy"],"same-origin");});

test("the optional assistant requires preview and the explicit environment flag",()=>{
  const keys=["VERCEL_ENV","GYSTE_JORDAYKAT_EMBED"];
  const before=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  try {
    delete process.env.VERCEL_ENV;
    delete process.env.GYSTE_JORDAYKAT_EMBED;
    assert.deepEqual(request("GET").body.assistantEmbed,{available:false,reason:"not_released"});
    process.env.GYSTE_JORDAYKAT_EMBED="1";
    assert.equal(request("GET").body.assistantEmbed.available,false);
    for(const env of ["production","development","unknown"]){
      process.env.VERCEL_ENV=env;
      assert.deepEqual(request("GET").body.assistantEmbed,{available:false,reason:"not_released"});
    }
    process.env.VERCEL_ENV="preview";
    delete process.env.GYSTE_JORDAYKAT_EMBED;
    assert.equal(request("GET").body.assistantEmbed.available,false);
    process.env.GYSTE_JORDAYKAT_EMBED="true";
    assert.equal(request("GET").body.assistantEmbed.available,false);
    process.env.GYSTE_JORDAYKAT_EMBED="1";
    const {body}=request("GET");
    assert.deepEqual(body.assistantEmbed,{available:true,reason:"enabled"});
    assert.equal(body.billingEnabled,false);
    assert.equal(body.sceneGeneration.available,false);
    assert.deepEqual(Object.keys(body.assistantEmbed).sort(),["available","reason"]);
  } finally {
    for(const key of keys){
      if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];
    }
  }
});
