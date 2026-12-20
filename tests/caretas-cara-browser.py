"""r195 · Caretas GYSTE paso 2 en Chromium (360 y 390 px) con el detector REAL alojado en /vendor/caretas.
- Foto sin cara: descarga el detector, avisa «No encontramos ninguna cara» y se puede seguir a mano.
- [romper] sin conexión al pedir el detector: aviso amable, nada se rompe.
- Con GYSTE_FACE_PHOTO=<ruta de un retrato> (opcional, no se guarda en el repositorio): cara encontrada, gafas sobre los
  ojos, efectos que cambian la foto."""
import struct, zlib
from os import environ
from pathlib import Path
from datetime import datetime
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve();repo=here.parent.parent
g={"__file__":str(here.with_name('domingo-browser.py'))};exec(here.with_name('domingo-browser.py').read_text().split("\ndef check(",1)[0],g)
open_page=g['open_page'];fails=0
def ok(c,m):
 global fails;print(("OK  " if c else "FALLO ")+m)
 if not c:fails+=1
def png(w,h):
 raw=b"".join(b"\x00"+b"".join(bytes([(x*255)//w,(y*255)//h,170]) for x in range(w)) for y in range(h))
 ch=lambda t,d:struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d)&0xffffffff)
 return b"\x89PNG\r\n\x1a\n"+ch(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+ch(b"IDAT",zlib.compress(raw))+ch(b"IEND",b"")
CT={".mjs":"text/javascript",".js":"text/javascript",".wasm":"application/wasm",".tflite":"application/octet-stream"}
FACE=environ.get("GYSTE_FACE_PHOTO")
def setup(b,w,offline=False):
 ctx,page,errs,tabs=open_page(b,w,datetime(2026,12,16,10,0))
 def vend(r):
  if offline:return r.abort()
  f=repo/("vendor/caretas/"+r.request.url.split("/vendor/caretas/")[1].split("?")[0]);r.fulfill(body=f.read_bytes(),content_type=CT[f.suffix])
 page.route("**/vendor/caretas/**",vend)
 page.evaluate('gysteOpenCaretas()');page.locator('#gyste-caretas').wait_for()
 return ctx,page,errs
def done(page):
 page.wait_for_function('document.querySelector("#gyste-caretas-detect").textContent.includes("✅")||/No encontramos|No se pudo preparar/.test(document.querySelector("#gyste-caretas [role=status]").textContent)',timeout=90000)
 return page.inner_text('#gyste-caretas [role=status]')
def check(b,w):
 ctx,page,errs=setup(b,w)
 page.set_input_files('#gyste-caretas-file',files=[{"name":"f.png","mimeType":"image/png","buffer":png(320,240)}])
 btn=page.locator('#gyste-caretas-detect');btn.wait_for(state="visible")
 ok("4 MB" in btn.inner_text(),f"{w}px: avisa del tamaño antes de descargar")
 ok(page.evaluate('performance.getEntriesByType("resource").every(e=>!e.name.includes("/vendor/caretas/"))'),f"{w}px: no descarga nada hasta que se pide")
 btn.click();st=done(page)
 ok("No encontramos ninguna cara" in st,f"{w}px: detector real cargado; foto sin cara → aviso claro")
 page.click('[data-careta="gafas"]');ok(page.locator('.gyste-caretas-tools').is_visible(),f"{w}px: se sigue pudiendo poner a mano")
 sw=page.evaluate('document.documentElement.scrollWidth');ok(sw<=w,f"{w}px: sin desplazamiento horizontal")
 ok(not errs,f"{w}px: sin errores de JavaScript {errs[:2]}");ctx.close()
 ctx,page,errs=setup(b,w,offline=True)
 page.set_input_files('#gyste-caretas-file',files=[{"name":"f.png","mimeType":"image/png","buffer":png(200,200)}])
 page.click('#gyste-caretas-detect');st=done(page)
 ok("No se pudo preparar el detector" in st and not page.locator('#gyste-caretas-detect').is_disabled(),f"{w}px: [romper] sin conexión → aviso y se puede reintentar")
 ok(not errs,f"{w}px: [romper] sin errores de JavaScript {errs[:2]}");ctx.close()
 if FACE:
  ctx,page,errs=setup(b,w)
  page.set_input_files('#gyste-caretas-file',files=[{"name":"r.jpg","mimeType":"image/jpeg","buffer":Path(FACE).read_bytes()}])
  page.click('[data-careta="gafas"]');page.click('#gyste-caretas-detect');done(page)
  ok("✅" in page.inner_text('#gyste-caretas-detect'),f"{w}px: cara encontrada en el retrato")
  before=page.evaluate('document.querySelector(".gyste-caretas-canvas").toDataURL().length')
  page.click('[data-efecto="eyes"]');page.wait_for_timeout(500)
  ok(page.get_attribute('[data-efecto="eyes"]','aria-pressed')=="true" and page.evaluate('document.querySelector(".gyste-caretas-canvas").toDataURL().length')!=before,f"{w}px: «Ojos grandes» cambia la foto")
  ok(not errs,f"{w}px: retrato sin errores de JavaScript {errs[:2]}");ctx.close()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 for w in (360,390):check(b,w)
 b.close()
print("FALLOS:",fails);raise SystemExit(1 if fails else 0)
