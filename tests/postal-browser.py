"""r186 · Postal de la semana en Chromium real (360 y 390 px), sobre el resumen del domingo:
se crea al pulsar, usa solo fotos públicas propias, se comparte o se guarda, y se cierra liberando memoria.
Incluye una prueba para romperlo (ahorro máximo: sin fotos); la foto que no deja exportar se prueba en postal.test.mjs. GYSTE_CHROMIUM_EXE opcional."""
import struct,zlib
from os import environ
from pathlib import Path
here=Path(__file__).resolve()
src=here.with_name('domingo-browser.py').read_text()
g={"__file__":str(here.with_name('domingo-browser.py'))};exec(src.split("\ndef check(",1)[0],g)
from datetime import datetime
def png(w=40,h=30,rgb=(54,199,178)):
 raw=b"".join(b"\x00"+bytes(rgb)*w for _ in range(h))
 ch=lambda t,d:struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d)&0xffffffff)
 return b"\x89PNG\r\n\x1a\n"+ch(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+ch(b"IDAT",zlib.compress(raw))+ch(b"IEND",b"")
UID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
# una foto pública propia de esta semana
add='''entries.push({id:"foto-mia",user_id:uid,content:"Mi foto",likes:3,audience:"public",media_url:"https://img-fixture.test/mia.png",media_type:"image/png",created_at:new Date(Date.now()-3600e3).toISOString()});'''
g['stub']=g['stub'].replace('window.qa=',add+'window.qa=',1)
def check(b,width,extra='',expect_photo=True):
 ctx,page,errs,tabs=g['open_page'](b,width,datetime(2026,12,20,10,0),extra+'navigator.share=async d=>{window.qaShared=(d.files||[]).map(f=>f.name+":"+f.type+":"+f.size);};navigator.canShare=()=>true;')
 def img(r):
  r.fulfill(body=png(),content_type='image/png',headers={'Access-Control-Allow-Origin':'*'})
 page.route('https://img-fixture.test/**',img)
 tabs.first.locator('[data-filter=circle]').click()
 card=page.locator('#gyste-domingo-slot:not([hidden])');card.wait_for(timeout=10000)
 card.locator('button:has-text("Crear mi postal")').click()
 d=page.locator('#gyste-postal-dialog[open]');d.wait_for(timeout=15000)
 page.wait_for_function('document.querySelector(".gyste-postal-img")?.naturalWidth===1080',timeout=10000)
 note=d.inner_text()
 assert ('Con tus fotos' in note)==expect_photo,note
 assert 'nunca nombres ni fotos de otras personas' in note
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"sin desplazamiento lateral"
 hs=page.evaluate('[...document.querySelectorAll("#gyste-postal-dialog button")].map(b=>b.getBoundingClientRect().height)');assert hs and all(h>=44 for h in hs),hs
 if environ.get("GYSTE_SHOTS"):page.screenshot(path=environ["GYSTE_SHOTS"]+f"/postal-{width}{'-sinfoto' if not expect_photo else ''}.png")
 d.locator('button:has-text("Compartir")').click()
 page.wait_for_function('window.qaShared&&window.qaShared.length===1',timeout=5000)
 assert page.evaluate('window.qaShared[0].startsWith("gyste-postal-2026-12-20.png:image/png:")')
 with page.expect_download() as dl:d.locator('button:has-text("Guardar en el teléfono")').click()
 assert dl.value.suggested_filename=="gyste-postal-2026-12-20.png"
 d.locator('button:has-text("Cerrar")').click()
 page.wait_for_function('!document.getElementById("gyste-postal-dialog")',timeout=5000)
 assert page.evaluate('qa.postWrites||0')==0,"no publica nada"
 assert not errs,errs
 ctx.close()
def run(b,width):
 check(b,width)
 # [romper] ahorro máximo de datos: postal sin fotos (no se descargan)
 check(b,width,f'localStorage.setItem("gyste-data-saver:{UID}","max");',expect_photo=False)
 print(f"{width}px PASS")
with g['sync_playwright']() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (360,390):run(b,w)
 finally:b.close()
