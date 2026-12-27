"""r238 · Cámara con filtros en Chromium (360 y 390 px) con cámara simulada y el detector REAL de /vendor/caretas.
GYSTE_FACE_Y4M=<vídeo .y4m con una cara> (opcional, no se guarda en el repositorio) comprueba que el filtro sigue la cara.
GYSTE_SHOTS=<carpeta> guarda capturas."""
from os import environ
from pathlib import Path
from datetime import datetime
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve();repo=here.parent.parent
g={"__file__":str(here.with_name('domingo-browser.py'))};exec(here.with_name('domingo-browser.py').read_text().split("\ndef check(",1)[0],g)
open_page=g['open_page'];fails=0;SH=environ.get("GYSTE_SHOTS");FACE=environ.get("GYSTE_FACE_Y4M")
def ok(c,m):
 global fails;print(("OK  " if c else "FALLO ")+m,flush=True)
 if not c:fails+=1
CT={".mjs":"text/javascript",".js":"text/javascript",".wasm":"application/wasm",".tflite":"application/octet-stream"}
def setup(b,w,deny=False):
 ctx,page,errs,tabs=open_page(b,w,datetime(2026,12,16,10,0));page.clock.resume() if hasattr(page.clock,'resume') else None
 page.route("**/vendor/caretas/**",lambda r:r.fulfill(body=(repo/("vendor/caretas/"+r.request.url.split("/vendor/caretas/")[1].split("?")[0])).read_bytes(),content_type=CT[Path(r.request.url.split("?")[0]).suffix]))
 if deny:page.evaluate('void(navigator.mediaDevices.getUserMedia=()=>Promise.reject(Object.assign(new Error("x"),{name:"NotAllowedError"})))')
 else:page.evaluate('(()=>{const o=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);window.qaT=[];navigator.mediaDevices.getUserMedia=async c=>{const s=await o(c);window.qaT.push(...s.getTracks());return s;}})()')
 return ctx,page,errs
SIG='(()=>{const c=document.querySelector("#gyste-camara canvas"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(Math.abs(d[i]-138)<9&&Math.abs(d[i+1]-90)<9&&Math.abs(d[i+2]-51)<9)n++;return n;})()'
def check(b,w):
 ctx,page,errs=setup(b,w)
 page.click('#quick-menu-open');page.click('#quick-menu-dialog [data-gyste-camara]');page.locator('#gyste-camara').wait_for(timeout=5000)
 page.wait_for_function('window.qaT.length>0',timeout=8000);page.wait_for_function('!document.querySelector("#gyste-camara canvas").classList.contains("espera")',timeout=8000);v=page.evaluate('(()=>{const v=document.querySelector("#gyste-camara video"),r=v.getBoundingClientRect();return v.isConnected&&r.width>200&&r.height>200&&v.readyState>=2})()');ok(v,f"{w}px: [r239] la imagen de la cámara está en la página, no suelta");ok(True,f"{w}px: se abre desde el menú y enciende la cámara")
 ok(page.evaluate('window.qaT.every(t=>t.kind==="video")'),f"{w}px: el micrófono no se pide al abrir")
 page.wait_for_function('document.querySelector("#gyste-camara [role=status]").textContent===""',timeout=90000);page.wait_for_timeout(1500)
 if FACE:ok(page.evaluate(SIG)>2500,f"{w}px: las orejas de perrito aparecen sobre la cara ({page.evaluate(SIG)} píxeles)")
 if SH:page.screenshot(path=f"{SH}/cam-{w}-perrito.png")
 hs=page.evaluate('[...document.querySelectorAll("#gyste-camara button")].filter(b=>b.offsetParent).map(b=>Math.min(b.offsetWidth,b.offsetHeight))');ok(min(hs)>=44,f"{w}px: botones de 44 px o más")
 ok(page.evaluate('document.documentElement.scrollWidth')<=w,f"{w}px: sin desplazamiento horizontal")
 for k in ("fin","rey","guajiro","amor","navidad","reno","angel","playa","cine"):
  page.click(f'[data-filtro="{k}"]');page.wait_for_timeout(700)
  if SH and w==360:page.screenshot(path=f"{SH}/cam-{k}.png")
 page.click('[data-filtro="suerte"]');page.click('#gyste-camara canvas');page.wait_for_timeout(3400)
 if SH and w==360:page.screenshot(path=f"{SH}/cam-suerte.png")
 page.click('[data-filtro="eliges"]')
 if SH and w==360:page.wait_for_timeout(500);page.screenshot(path=f"{SH}/cam-eliges.png")
 for i in range(5):
  bb=page.locator('#gyste-camara canvas').bounding_box();page.mouse.click(bb["x"]+bb["width"]*(.25 if i%2 else .75),bb["y"]+bb["height"]*.6);page.wait_for_timeout(1000)
 if SH and w==360:page.screenshot(path=f"{SH}/cam-eliges-fin.png")
 page.click('#gyste-cam-graba');page.wait_for_function('document.querySelector("#gyste-cam-graba").textContent.includes("Parar · 2")',timeout=20000)
 page.click('#gyste-cam-graba');page.locator('.gyste-cam-prev video').wait_for(timeout=10000)
 dur=page.evaluate('new Promise(r=>{const v=document.querySelector(".gyste-cam-prev video");const t=()=>r([v.videoWidth,v.videoHeight,v.error&&v.error.code]);v.readyState>=1?t():v.onloadedmetadata=t;v.onerror=t})');ok(dur[0]==540 and dur[1]==960,f"{w}px: vídeo grabado y se puede ver {dur}")
 ok(page.evaluate('window.qaT.filter(t=>t.kind==="audio").every(t=>t.readyState==="ended")'),f"{w}px: el micrófono se apaga al parar")
 if SH and w==360:page.screenshot(path=f"{SH}/cam-previa.png")
 page.click('#gyste-camara >> text=Repetir');page.wait_for_timeout(400);page.click('#gyste-cam-foto');page.locator('.gyste-cam-prev img').wait_for(timeout=5000)
 page.click('#gyste-camara >> text=Publicar en GYSTE');page.wait_for_timeout(1500)
 f=page.evaluate('[...(document.getElementById("media")?.files||[])].map(f=>[f.name,f.type,f.size])');ok(len(f)==1 and f[0][1]=="image/jpeg" and page.locator('#gyste-camara').count()==0,f"{w}px: la foto llega al creador {f}")
 ok(page.evaluate('window.qaT.every(t=>t.readyState==="ended")'),f"{w}px: al salir la cámara queda apagada")
 page.fill('#posttext','Hola familia');page.click('#composer [data-gyste-camara]');page.locator('#gyste-camara').wait_for();page.wait_for_timeout(1200);page.click('#gyste-cam-foto');page.click('#gyste-camara >> text=Publicar en GYSTE');page.wait_for_timeout(800)
 n=page.evaluate('[document.getElementById("media").files.length,document.getElementById("posttext").value]');ok(n==[2,"Hola familia"],f"{w}px: desde el creador se añade otra sin perder el texto {n}")
 if SH:page.locator('.gyste-attach-bar').scroll_into_view_if_needed();page.screenshot(path=f"{SH}/cam-{w}-creador.png")
 ok(page.evaluate('document.documentElement.scrollWidth')<=w,f"{w}px: el creador sigue sin desplazamiento horizontal")
 ok(not errs,f"{w}px: sin errores de JavaScript {errs[:2]}");ctx.close()
 ctx,page,errs=setup(b,w,deny=True);page.evaluate('gysteOpenCamara()');page.locator('.gyste-cam-err').wait_for(state="visible",timeout=5000)
 ok("permiso" in page.inner_text('.gyste-cam-err') and page.locator('.gyste-cam-err button').first.is_visible(),f"{w}px: [romper] sin permiso → explicación y botón para reintentar")
 page.click('[aria-label="Cerrar la cámara"]');ok(page.locator('#gyste-camara').count()==0 and not errs,f"{w}px: [romper] se cierra sin errores");ctx.close()
def negra(b,w):
 # [r239] Lo que vio Jorge en su teléfono: hay permiso, pero la cámara no entrega ni un fotograma (la tiene otra app).
 ctx,page,errs=setup(b,w);page.evaluate('void(navigator.mediaDevices.getUserMedia=async()=>{window.qaN=(window.qaN||0)+1;const c=document.createElement("canvas");return c.captureStream(0)})')
 page.evaluate('gysteOpenCamara()');page.locator('.gyste-cam-err').wait_for(state="visible",timeout=20000);t=page.inner_text('.gyste-cam-err')
 ok("grabadora de pantalla" in t and "Probar otra vez" in t and "Usar la otra cámara" in t and page.evaluate('window.qaN')==3,f"{w}px: [r239] cámara en negro → lo intenta 3 veces y explica por qué")
 if SH:page.screenshot(path=f"{SH}/cam-negra-{w}.png")
 page.click('text=Poner caretas a una foto');page.locator('#gyste-caretas').wait_for(timeout=5000);ok(page.locator('#gyste-camara').count()==0 and not errs,f"{w}px: [r239] y ofrece seguir con una foto");ctx.close()
with sync_playwright() as p:
 a=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"]+([f"--use-file-for-fake-video-capture={FACE}"] if FACE else [])
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None,args=a)
 for w in (360,390):check(b,w);negra(b,w)
 b.close()
print("FALLOS:",fails);raise SystemExit(1 if fails else 0)
