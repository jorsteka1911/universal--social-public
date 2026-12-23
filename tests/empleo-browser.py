"""r229 · Empleo en Chromium real (Supabase simulado)."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1];shots=environ.get("GYSTE_SHOTS")
PAGE='''<!doctype html><meta name=viewport content="width=device-width"><style>%s</style><body><main id=app style="padding:12px"><section class=panel id=h></section></main><script type=module>
import {render} from "/gyste-empleo-v01.mjs";window.rows=[];window.fail=false;window.opened=null;
const q=t=>{const o={select:()=>o,ilike:()=>o,gte:()=>o,order:()=>o,limit:async()=>({data:window.rows}),in:async()=>({data:[{user_id:"u",display_name:"Jorge"}]}),insert:async r=>{if(window.fail)return {error:{}};window.rows.unshift({id:"p1",created_at:new Date().toISOString(),...r});return {error:null};}};return o;};
await render({db:{from:q},uid:"u",host:document.getElementById("h"),active:()=>true,openChat:id=>{window.chat=id},openPost:id=>{window.opened=id}});window.ready=1;</script>'''
css="".join(__import__("re").findall(r"<style[^>]*>(.*?)</style>",(repo/"index.html").read_text(),16))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 for w in (320,390):
  pg=b.new_page(viewport={"width":w,"height":800},timezone_id="America/New_York" if w==320 else "Europe/Madrid");errs=[];frames=[];pg.on("pageerror",lambda e:errs.append(str(e)))
  def route(r):
   u=urlparse(r.request.url)
   if "youtube" in u.netloc:frames.append(r.request.url);return r.fulfill(body="<body style='background:#234;color:#fff'>YouTube</body>",content_type="text/html")
   if u.path=="/":return r.fulfill(body=PAGE%css,content_type="text/html; charset=utf-8")
   return r.fulfill(body=(repo/"gyste-empleo-v01.mjs").read_bytes(),content_type="application/javascript")
  pg.route("**/*",route);pg.goto("https://emp.test/");pg.wait_for_function("window.ready===1")
  assert "Nunca pagues" in pg.inner_text("#h")
  assert pg.locator(".gyste-job-official select").input_value()==("us" if w==320 else "es")
  assert ("CareerOneStop" if w==320 else "SEPE") in pg.inner_text(".gyste-job-official")
  pg.click(".gyste-job-official button:has-text('Ayudas')");assert ("USA.gov" if w==320 else "Ingreso Mínimo Vital") in pg.inner_text(".gyste-job-official")
  if shots:pg.screenshot(path=f"{shots}/r229-pais-{w}.png")
  pg.select_option(".gyste-job-official select","pe");assert pg.locator(".gyste-job-official button").count()==3 and "Empleos Perú" in pg.inner_text(".gyste-job-official")
  pg.select_option(".gyste-job-official select","cu");assert "TrabajarEnCuba" in pg.inner_text(".gyste-job-official")
  pg.click("button:has-text('Ofrezco trabajo')");i=pg.locator("form .field");i.nth(0).fill("Camarero");i.nth(1).fill("Huelva, España");i.nth(2).fill("9 € la hora, sábados");i.nth(3).fill("Llama al 612 345 678")
  pg.click("form button");assert "teléfono" in pg.inner_text("form [role=status]") and pg.evaluate("rows.length")==0
  i.nth(3).fill("Con contrato")
  if shots:pg.screenshot(path=f"{shots}/r229-form-{w}.png")
  pg.click("form button");pg.locator("article").wait_for();assert pg.evaluate("rows[0].audience")=="public" and "Ver o borrar" in pg.inner_text("article")
  pg.evaluate("rows.unshift({id:'p2',user_id:'z',created_at:new Date().toISOString(),content:'🙋 Busco trabajo\\nLimpieza\\n📍 Madrid\\nTengo experiencia\\n#EmpleoGYSTE'})")
  pg.click("button:has-text('Busco trabajo')");i.nth(0).fill("Cocina");i.nth(1).fill("Huelva");pg.click("form button");pg.wait_for_function("document.querySelectorAll('article').length===3")
  pg.click("button:has-text('Ofertas')");assert pg.locator("article").count()==1
  pg.click("button:has-text('Personas que buscan')");assert pg.locator("article").count()==2
  pg.locator("article").first.scroll_into_view_if_needed()
  if shots:pg.screenshot(path=f"{shots}/r229-lista-{w}.png")
  pg.click("text=Escribir por privado");assert pg.evaluate("chat")=="z";assert pg.evaluate("document.documentElement.scrollWidth")<=w
  assert not errs,errs;pg.close();print(w,"PASS")
 b.close()
