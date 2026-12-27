"""r194 · Caretas GYSTE en Chromium (360 y 390 px): elegir foto, poner caretas, mover con el dedo, herramientas,
guardar y «Publicar en GYSTE» (la foto llega al creador). 2 pruebas para romperlo."""
import struct, zlib
from os import environ
from pathlib import Path
from datetime import datetime
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve()
g={"__file__":str(here.with_name('domingo-browser.py'))};exec(here.with_name('domingo-browser.py').read_text().split("\ndef check(",1)[0],g)
open_page=g['open_page'];fails=0
def ok(c,m):
 global fails;print(("OK  " if c else "FALLO ")+m)
 if not c:fails+=1
def png(w,h):
 raw=b"".join(b"\x00"+b"".join(bytes([(x*255)//w,(y*255)//h,170]) for x in range(w)) for y in range(h))
 ch=lambda t,d:struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d)&0xffffffff)
 return b"\x89PNG\r\n\x1a\n"+ch(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+ch(b"IDAT",zlib.compress(raw))+ch(b"IEND",b"")
PHOTO=png(400,300)
def check(b,w):
 ctx,page,errs,tabs=open_page(b,w,datetime(2026,12,16,10,0))
 page.click('#quick-menu-open');page.click('#quick-menu-dialog [data-gyste-caretas]')
 page.locator('#gyste-caretas').wait_for(timeout=5000);ok(True,f"{w}px: Caretas se abre desde el menú")
 page.click('[data-careta="gafas"]');ok("Primero elige una foto" in page.inner_text('#gyste-caretas [role=status]'),f"{w}px: [romper] careta sin foto avisa")
 page.set_input_files('#gyste-caretas-file',files=[{"name":"no.txt","mimeType":"text/plain","buffer":b"hola"}])
 ok("JPG, PNG o WEBP" in page.inner_text('#gyste-caretas [role=status]'),f"{w}px: [romper] archivo que no es foto rechazado")
 page.set_input_files('#gyste-caretas-file',files=[{"name":"f.png","mimeType":"image/png","buffer":PHOTO}])
 cv=page.locator('.gyste-caretas-canvas');cv.wait_for(state="visible",timeout=5000)
 ok(page.evaluate('[document.querySelector(".gyste-caretas-canvas").width,document.querySelector(".gyste-caretas-canvas").height]')==[400,300],f"{w}px: foto abierta a su tamaño")
 ok(not page.locator('.gyste-caretas-tools').is_visible(),f"{w}px: [r239] sin careta no salen botones que no hacen nada")
 vis=page.evaluate('(()=>{const r=document.querySelector("[data-careta=gafas]").getBoundingClientRect();return r.bottom<=innerHeight&&r.top>0})()');ok(vis,f"{w}px: [r239] las caretas se ven sin bajar")
 page.click('[data-careta="gafas"]');page.wait_for_timeout(200)
 bb=cv.bounding_box();cx,cy=bb["x"]+bb["width"]/2,bb["y"]+bb["height"]/2
 before=page.evaluate('document.querySelector(".gyste-caretas-canvas").toDataURL().length')
 page.mouse.move(cx,cy);page.mouse.down();page.mouse.move(cx+40,cy+20,steps=5);page.mouse.up();page.wait_for_timeout(200)
 after=page.evaluate('document.querySelector(".gyste-caretas-canvas").toDataURL().length')
 ok(before!=after,f"{w}px: la careta se mueve con el dedo")
 ok(page.locator('.gyste-caretas-tools').is_visible(),f"{w}px: herramientas visibles para la careta elegida")
 page.click('[aria-label="Agrandar"]');page.click('[aria-label="Girar a la derecha"]')
 page.click('.gyste-caretas-jokes summary');ok(page.locator('[data-careta="arana"]').is_visible(),f"{w}px: Bromas aparte, al abrirlas")
 with page.expect_download() as d:page.click('#gyste-caretas >> text=Guardar')
 ok(d.value.suggested_filename.startswith("gyste-caretas-") and d.value.suggested_filename.endswith(".jpg"),f"{w}px: guardar descarga JPG")
 sw=page.evaluate('document.documentElement.scrollWidth');ok(sw<=w,f"{w}px: sin desplazamiento horizontal")
 page.click('#gyste-caretas >> text=Publicar en GYSTE');page.wait_for_timeout(1500)
 n=page.evaluate('(document.getElementById("media")?.files||[]).length')
 ok(page.locator('#gyste-caretas').count()==0 and n==1,f"{w}px: «Publicar en GYSTE» lleva la foto al creador ({n})")
 ok(not errs,f"{w}px: sin errores de JavaScript {errs[:2]}")
 ctx.close()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 for w in (360,390):check(b,w)
 b.close()
print("FALLOS:",fails);raise SystemExit(1 if fails else 0)
