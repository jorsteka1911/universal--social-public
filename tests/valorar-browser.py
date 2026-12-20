"""r192 · Estrellas en Opiniones (360 y 390 px). 2 pruebas para romperlo."""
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
def check(b,w):
 ctx,page,errs,tabs=open_page(b,w,datetime(2026,12,16,10,0))
 page.evaluate('goTab("feedback")');page.locator('[data-star="4"]').wait_for(timeout=8000)
 bb=page.locator('[data-star="5"]').bounding_box();ok(bb["x"]+bb["width"]<=w and bb["height"]>=48,f"{w}px: 5 estrellas grandes caben")
 page.click('[data-star="4"]');body=page.input_value('#feedback-body')
 ok(body.startswith("Mi valoración: ★★★★☆ (4 de 5)"),f"{w}px: 4 estrellas en el mensaje")
 ok(page.get_attribute('[data-star="4"]','aria-pressed')=="true" and "Gracias" in page.inner_text('#gyste-stars-msg'),f"{w}px: accesible y agradece")
 page.fill('#feedback-body',page.input_value('#feedback-body')+"Me gusta Mi Círculo")
 page.click('[data-star="2"]');body=page.input_value('#feedback-body')
 ok(body=="Mi valoración: ★★☆☆☆ (2 de 5)\nMe gusta Mi Círculo",f"{w}px: [romper] cambiar de estrellas no duplica ni borra el texto")
 ok("mejorar" in page.inner_text('#gyste-stars-msg'),f"{w}px: pocas estrellas pide qué mejorar")
 page.evaluate('document.querySelector("#feedback-body").value="Mi valoración: ★★★★★ (5 de 5)\\nMi valoración: ★☆☆☆☆ (1 de 5)\\n"');page.click('[data-star="3"]')
 ok(page.input_value('#feedback-body').count("Mi valoración:")==2 and page.input_value('#feedback-body').startswith("Mi valoración: ★★★☆☆"),f"{w}px: [romper] texto raro: solo cambia la primera línea")
 sw=page.evaluate('document.documentElement.scrollWidth');ok(sw<=w,f"{w}px: sin desplazamiento horizontal")
 ok(not errs,f"{w}px: sin errores de JavaScript {errs[:2]}")
 ctx.close()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 for w in (360,390):check(b,w)
 b.close()
print("FALLOS:",fails);raise SystemExit(1 if fails else 0)
