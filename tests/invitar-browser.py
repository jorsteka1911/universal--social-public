"""r191 · Invitar a GYSTE en Chromium (360 y 390 px): desde Instalar y desde el menú. 2 pruebas para romperlo."""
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
STUB='window.__shared=[];Object.defineProperty(navigator,"share",{configurable:true,value:async d=>{window.__shared.push(d);}});'
def check(b,w):
 ctx,page,errs,tabs=open_page(b,w,datetime(2026,12,16,10,0),STUB)
 page.evaluate('goTab("install")');btn=page.locator('[data-gyste-invite]').first;btn.wait_for(timeout=5000)
 bb=btn.bounding_box();ok(bb["width"]<=w and bb["height"]>=40,f"{w}px: botón grande y dentro de la pantalla ({int(bb["height"])} px)")
 btn.click();page.wait_for_function('window.__shared.length===1',timeout=5000)
 d=page.evaluate('window.__shared[0]');ok(d["url"]=="https://gyste2025.vercel.app/" and "GYSTE" in d["text"],f"{w}px: comparte texto y enlace")
 ok("Gracias" in page.locator('#gyste-invite-status').inner_text(),f"{w}px: confirma la invitación")
 page.click('#quick-menu-open');mb=page.locator('#quick-menu-dialog [data-gyste-invite]');ok(mb.is_visible(),f"{w}px: «Invitar a GYSTE» en el menú")
 mb.click();page.wait_for_function('window.__shared.length===2',timeout=5000);ok(True,f"{w}px: invitar desde el menú")
 # [romper] sin menú de compartir ni portapapeles → abre WhatsApp, sin errores
 page.evaluate('Object.defineProperty(navigator,"share",{configurable:true,value:undefined});Object.defineProperty(navigator,"clipboard",{configurable:true,value:undefined});window.__opened=[];window.open=u=>{window.__opened.push(u);return null;}')
 mb.click();page.wait_for_function('window.__opened.some(u=>String(u).startsWith("https://wa.me/?text="))',timeout=5000)
 ok("WhatsApp" in page.locator('#gyste-menu-update-status').inner_text(),f"{w}px: [romper] sin compartir → abre WhatsApp y lo dice")
 # [romper] doble toque rápido no abre dos veces
 page.evaluate('window.__opened=[]');mb.dblclick();page.wait_for_timeout(500)
 ok(page.evaluate('window.__opened.filter(u=>String(u).startsWith("https://wa.me")).length')<=1,f"{w}px: [romper] doble toque no duplica")
 sw=page.evaluate('document.documentElement.scrollWidth');ok(sw<=w,f"{w}px: sin desplazamiento horizontal")
 ok(not errs,f"{w}px: sin errores de JavaScript {errs[:2]}")
 ctx.close()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 for w in (360,390):check(b,w)
 b.close()
print("FALLOS:",fails);raise SystemExit(1 if fails else 0)
