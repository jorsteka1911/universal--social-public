"""r190 · Guía GYSTE en Chromium real (360 y 390 px): consejo de primera vez en Mi Círculo, «Entendido» lo cierra
para siempre, la guía completa en «Cómo usar Gyste» con «Llévame ahí», y apagar los consejos. 2 pruebas para romperlo."""
from pathlib import Path
from datetime import datetime
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve()
g={"__file__":str(here.with_name('domingo-browser.py'))};exec(here.with_name('domingo-browser.py').read_text().split("\ndef check(",1)[0],g)
open_page=g['open_page'];fails=0
def ok(c,m):
 global fails;print(("OK  " if c else "FALLO ")+m)
 if not c:fails+=1
WED=datetime(2026,12,16,10,0)
def check(b,w):
 ctx,page,errs,tabs=open_page(b,w,WED)
 tabs.locator('[data-filter="circle"]').click();page.wait_for_timeout(600)
 tip=page.locator('#gyste-tip-slot .gyste-tip')
 ok(tip.count()==1 and 'Mi Círculo' in tip.inner_text(),f"{w}px: consejo de primera vez en Mi Círculo")
 box=tip.bounding_box();ok(box and box["width"]<=w and box["y"]<600,f"{w}px: el consejo cabe");ok(page.locator(".home-tabs [data-filter=\"circle\"]").bounding_box()["y"]<200,f"{w}px: las pestañas siguen arriba")
 tip.get_by_role("button",name="Entendido").click();ok(tip.count()==0,f"{w}px: «Entendido» lo cierra")
 tabs.locator('[data-filter="all"]').click();page.wait_for_timeout(300);page.locator('.home-tabs [data-filter="circle"]').click();page.wait_for_timeout(600)
 ok(page.locator('#gyste-tip-slot .gyste-tip').count()==0,f"{w}px: [romper] volver a Mi Círculo no repite el consejo cerrado")
 page.evaluate('goTab("help")');page.locator('#gyste-guide-slot .gyste-guide').wait_for(timeout=5000)
 cards=page.locator('.gyste-guide-card');ok(cards.count()>=8,f"{w}px: guía completa con {cards.count()} funciones")
 page.locator("#gyste-guide-ahorro").locator('summary').click()
 ok('Para qué sirve' in page.locator("#gyste-guide-ahorro").inner_text(),f"{w}px: la tarjeta explica qué es, para qué y dónde")
 sw=page.evaluate('document.documentElement.scrollWidth');ok(sw<=w,f"{w}px: sin desplazamiento horizontal ({sw})")
 page.locator('#gyste-guide-tips').uncheck();ok(page.evaluate('JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith("gyste-guia-v1:")))).off')==True,f"{w}px: apagar todos los consejos")
 page.locator("#gyste-guide-ahorro").get_by_role("button",name="Llévame ahí").click();page.wait_for_timeout(600)
 ok(page.evaluate('tab')=="appearance",f"{w}px: «Llévame ahí» abre Apariencia y ahorro de datos")
 ok(page.locator('#gyste-tip-slot .gyste-tip').count()==0,f"{w}px: [romper] con los consejos apagados no sale ninguno")
 ok(not errs,f"{w}px: sin errores de JavaScript {errs[:2]}")
 ctx.close()
with sync_playwright() as p:
 from os import environ
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 for w in (360,390):check(b,w)
 b.close()
print("FALLOS:",fails);raise SystemExit(1 if fails else 0)
