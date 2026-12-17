// Manual offline fixture: CHROMIUM_BIN=/path/to/chromium node tests/browser/jordaykat-integration.cjs
// Install Playwright in a test environment, not as a GYSTE production dependency.
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const {readFileSync}=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const { chromium }=require("playwright");

const root=path.resolve(__dirname,"../..");
const assistant="https://jordaykat-memory-lab.vercel.app";
const marker="gyste-only-synthetic-token";
const files=new Map([["/proyectos.html","proyectos.html"],["/jordaykat.html","jordaykat.html"],["/jordaykat-en-gyste.mjs","jordaykat-en-gyste.mjs"],["/jordaykat-studio.html","jordaykat-studio.html"]]);
let mode="disabled";
let healthChecks=[];
const statusSource=readFileSync(path.join(root,"api/creative-status.js"));
const statusHandler=import("data:text/javascript;base64,"+statusSource.toString("base64")).then(m=>m.default);
const server=http.createServer(async(req,res)=>{
  try{
    if(req.url==="/api/creative-status"){
      healthChecks.push({cookie:req.headers.cookie,referrer:req.headers.referer});
      if(mode==="timeout")return;
      res.setHeader("Content-Type","application/json");
      if(mode==="broken"){
        res.writeHead(503);return res.end("{}");
      }
      if(mode==="unrecognized")return res.end(JSON.stringify({schemaVersion:1,billingEnabled:false,
        assistantEmbed:{available:true,reason:"not_released",href:"https://wrong-origin.invalid/"}}));
      const handler=await statusHandler;
      if(mode==="unscoped")delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV=mode==="production"?"production":"preview";
      process.env.GYSTE_JORDAYKAT_EMBED=mode==="disabled"?"0":"1";
      return handler(req,{
        setHeader:(key,value)=>res.setHeader(key,value),
        status(code){res.statusCode=code;return this;},
        json(value){return res.end(JSON.stringify(value));}
      });
    }
    const file=files.get(req.url);
    if(!file){res.writeHead(404);return res.end();}
    res.setHeader("Content-Type",file.endsWith(".mjs")?"text/javascript":"text/html");
    if(req.url==="/proyectos.html")res.setHeader("Set-Cookie",`fixture=${marker}; Path=/; SameSite=Strict`);
    return res.end(await fs.readFile(path.join(root,file)));
  }catch{res.writeHead(500).end();}
});

(async()=>{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const local=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
  try {
    for(const width of [320,390]){
      const context=await browser.newContext({viewport:{width,height:780}});
      const page=await context.newPage();
      const outbound=[], errors=[];
      page.on("pageerror",error=>errors.push(String(error)));
      await context.route("**/*",async route=>{
        const request=route.request(), url=new URL(request.url());
        if(url.origin===local)return route.continue();
        outbound.push({url:request.url(),headers:await request.allHeaders()});
        assert.equal(url.origin,assistant);
        return route.fulfill({status:outbound.length===1?200:503,contentType:"text/html",body:
          outbound.length===1?"<h1>Cuenta de prueba de JORDAYKAT</h1>":"<h1>Asistente fuera de servicio</h1>"});
      });
      mode="disabled"; healthChecks=[];
      await page.goto(local+"/proyectos.html");
      await page.getByRole("link",{name:"Abrir opciones de JORDAYKAT"}).click();
      await page.waitForURL(local+"/jordaykat.html");
      await page.getByRole("status").getByText("El panel integrado no está habilitado",{exact:false}).waitFor();
      const start=page.getByRole("button",{name:"Abrir panel integrado"});
      const direct=page.getByRole("link",{name:"Abrir JORDAYKAT AI en otra pestaña"});
      assert.equal(await start.isDisabled(),true);
      assert.equal(await direct.getAttribute("href"),assistant+"/");
      assert.equal(await direct.getAttribute("rel"),"noopener noreferrer");
      assert.deepEqual(outbound,[]);
      assert.deepEqual(healthChecks,[{cookie:undefined,referrer:undefined}]);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.getByRole("link",{name:"Abrir el Estudio local de guiones y subtítulos"}).click();
      await page.getByRole("button",{name:"Crear escenas y subtítulos"}).click();
      await page.locator("#out").getByText("-->",{exact:false}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Guardar subtítulos"}).isEnabled(),true);
      assert.deepEqual(outbound,[]);
      for(const scenario of ["broken","timeout","unrecognized","production","unscoped"]){
        mode=scenario;
        await page.goto(local+"/jordaykat.html");
        await page.getByRole("status").getByText(["broken","timeout"].includes(scenario)?"No se pudo consultar la disponibilidad":"El panel integrado no está habilitado",{exact:false}).waitFor({timeout:4000});
        assert.equal(await start.isDisabled(),true);
        assert.equal(await direct.isVisible(),true);
        assert.equal(await page.getByRole("link",{name:"Volver a la red social"}).getAttribute("href"),"/");
        assert.deepEqual(outbound,[]);
      }
      mode="enabled";
      await page.goto(local+"/jordaykat.html");
      await page.getByRole("status").getByText("El panel está habilitado",{exact:false}).waitFor();
      assert.deepEqual(outbound,[]);
      await page.evaluate(marker=>localStorage.setItem("gyste-test-access-token",marker),marker);
      await start.click();
      const frame=page.locator("iframe");
      await page.frameLocator("iframe").getByRole("heading",{name:"Cuenta de prueba de JORDAYKAT"}).waitFor();
      assert.equal(await frame.getAttribute("sandbox"),"allow-forms allow-scripts allow-same-origin");
      assert.equal(await frame.getAttribute("referrerpolicy"),"no-referrer");
      assert.equal(outbound.length,1);
      assert.equal(outbound[0].url,assistant+"/");
      assert.equal(outbound[0].headers.referer,undefined);
      assert.equal(outbound[0].headers.authorization,undefined);
      assert.ok(!JSON.stringify(outbound).includes(marker));
      await page.getByRole("button",{name:"Cerrar panel"}).click();
      assert.equal(await frame.count(),0);
      assert.equal(await start.isEnabled(),true);
      assert.equal(await direct.isVisible(),true);
      await start.click();
      await page.frameLocator("iframe").getByRole("heading",{name:"Asistente fuera de servicio"}).waitFor();
      assert.equal(await direct.isVisible(),true);
      assert.equal(await page.getByRole("link",{name:"Volver a la red social"}).isVisible(),true);
      await page.getByRole("button",{name:"Cerrar panel"}).click();
      assert.equal(await frame.count(),0);
      assert.equal(outbound.length,2);
      assert.deepEqual(errors,[]);
      await context.close();
    }
    console.log("Chromium 320/390 px: catálogo, acceso independiente, Estudio local, deshabilitado, 503, timeout, valor inválido, activación voluntaria sin sesión GYSTE y cierre.");
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{server.closeAllConnections();server.close();});
