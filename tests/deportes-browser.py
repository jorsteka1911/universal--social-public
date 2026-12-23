"""r228 · Deportes en vivo en Chromium real (Supabase y YouTube simulados)."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1];shots=environ.get("GYSTE_SHOTS")
PAGE='''<!doctype html><meta name=viewport content="width=device-width"><style>%s</style><body><main id=app style="padding:12px"><section class=panel id=h></section></main><script type=module>
import {render} from "/gyste-deportes-v01.mjs";window.rows=[];window.fail=false;window.opened=null;
const q=t=>{const o={select:()=>o,ilike:()=>o,order:()=>o,limit:async()=>({data:window.rows}),in:async()=>({data:[{user_id:"u",display_name:"Jorge"}]}),insert:async r=>{if(window.fail)return {error:{}};window.rows.unshift({id:"p1",created_at:new Date().toISOString(),...r});return {error:null};}};return o;};
await render({db:{from:q},uid:"u",host:document.getElementById("h"),active:()=>true,onUpload:()=>{window.up=1},openPost:id=>{window.opened=id}});window.ready=1;</script>'''
css="".join(__import__("re").findall(r"<style[^>]*>(.*?)</style>",(repo/"index.html").read_text(),16))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 for w in (320,390):
  pg=b.new_page(viewport={"width":w,"height":800});errs=[];frames=[];pg.on("pageerror",lambda e:errs.append(str(e)))
  def route(r):
   u=urlparse(r.request.url)
   if "youtube" in u.netloc:frames.append(r.request.url);return r.fulfill(body="<body style='background:#234;color:#fff'>YouTube</body>",content_type="text/html")
   if u.path=="/":return r.fulfill(body=PAGE%css,content_type="text/html; charset=utf-8")
   return r.fulfill(body=(repo/"gyste-deportes-v01.mjs").read_bytes(),content_type="application/javascript")
  pg.route("**/*",route);pg.goto("https://dep.test/");pg.wait_for_function("window.ready===1")
  assert "Pon tú el primero" in pg.inner_text(".gyste-sport-list")
  pg.click("text=Poner un partido");pg.fill("form input >> nth=0","https://evil.test/x");pg.fill("form input >> nth=1","Final de acrobacia");pg.check(".gyste-sport-ok input");pg.click("form button")
  assert "no es de un vídeo" in pg.inner_text("form [role=status]") and pg.evaluate("rows.length")==0
  pg.fill("form input >> nth=0","https://youtube.com/live/abcDEF_-123?si=z")
  if shots:pg.screenshot(path=f"{shots}/r228-form-{w}.png")
  pg.evaluate("fail=true");pg.click("form button");pg.wait_for_function('document.querySelector("form [role=status]").textContent.includes("No se pudo publicar")')
  assert pg.input_value("form input >> nth=1")=="Final de acrobacia"
  pg.evaluate("fail=false");pg.click("form button");pg.locator(".gyste-sport-card").wait_for()
  assert pg.evaluate("rows[0].audience")=="friends" and not frames,"YouTube no se carga hasta tocar Ver"
  pg.click("text=▶ Ver");pg.locator("iframe").wait_for();assert "youtube-nocookie.com/embed/abcDEF_-123" in pg.get_attribute("iframe","src")
  if shots:pg.screenshot(path=f"{shots}/r228-ver-{w}.png")
  assert pg.evaluate("document.documentElement.scrollWidth")<=w
  pg.click("text=■ Cerrar");assert pg.locator("iframe").count()==0;pg.click("text=▶ Ver");pg.click("text=💬 Comentar");assert pg.evaluate("opened")=="p1"
  assert not errs,errs;pg.close();print(w,"PASS")
 b.close()
