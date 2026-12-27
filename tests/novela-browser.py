# r241 · La plantinovela arriba en la entrada, «Mirar sin cuenta» e Inicio; el reproductor abre, pasa al siguiente y cierra.
from os import environ
from pathlib import Path
from datetime import datetime
from playwright.sync_api import sync_playwright
import threading,http.server,functools,json
here=Path(__file__).resolve();repo=here.parent.parent;SH=environ.get("GYSTE_SHOTS");fails=0
g={"__file__":str(here.with_name('domingo-browser.py'))};exec(here.with_name('domingo-browser.py').read_text().split("\ndef check(",1)[0],g)
def ok(c,m):
 global fails;print(("OK  " if c else "FALLO ")+m,flush=True);fails+=0 if c else 1
class Q(http.server.SimpleHTTPRequestHandler):
 extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,".mjs":"text/javascript"}
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=str(repo)));threading.Thread(target=srv.serve_forever,daemon=True).start();base=f"http://127.0.0.1:{srv.server_port}/"
B="https://gyste-app.vercel.app/videos-gyste/";ROWS=[{"id":str(i),"content":c,"media_url":B+f+".mp4","media_type":"video/mp4","created_at":"2026-12-27T00:00:00Z","repost_of":None} for i,(f,c) in enumerate([("kraken","🐙 El kraken existió: hace cien millones de años hubo un pulpo"),("capitulo-4","4"),("capitulo-3","3"),("capitulo-2","2")])]
def player(pg,w,where):
 t=pg.locator('.gyste-novela-fila button');ok(t.count()==4 and [x.split("\n")[-1] for x in t.all_inner_texts()][:3]==["Capítulo 2","Capítulo 3","Capítulo 4"],f"{w}px {where}: 4 vídeos, capítulos en orden")
 bb=pg.locator('.gyste-novela').bounding_box();ok(bb["y"]+pg.evaluate("scrollY")<420,f"{w}px {where}: está arriba ({bb['y']:.0f})")
 pg.wait_for_function("[...document.querySelectorAll('.gyste-novela-fila img')].length===4&&[...document.querySelectorAll('.gyste-novela-fila img')].every(i=>i.naturalWidth>100)",timeout=8000)
 if SH:pg.screenshot(path=f"{SH}/novela-{where}-{w}.png")
 t.first.click();pg.locator('#gyste-novela-ver').wait_for();ok("Capítulo 2" in pg.inner_text('#gyste-novela-ver header'),f"{w}px {where}: abre el capítulo 2")
 if where=="entrada":
  pg.wait_for_function("document.querySelector('#gyste-novela-ver video').readyState>=2",timeout=15000);ok(True,f"{w}px: el vídeo carga de verdad")
  if SH:pg.screenshot(path=f"{SH}/novela-ver-{w}.png")
 pg.click('#gyste-novela-ver >> text=Siguiente');ok("Capítulo 3" in pg.inner_text('#gyste-novela-ver header'),f"{w}px {where}: siguiente → capítulo 3")
 pg.click('[aria-label="Cerrar el vídeo"]');pg.wait_for_timeout(200);ok(pg.locator('#gyste-novela-ver').count()==0,f"{w}px {where}: se cierra")
 ok(pg.evaluate('document.documentElement.scrollWidth')<=w,f"{w}px {where}: sin desplazamiento horizontal")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE"))
 for w in (320,390):
  ctx=b.new_context(viewport={"width":w,"height":800},service_workers="block");pg=ctx.new_page();errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
  cors={"access-control-allow-origin":"*","access-control-allow-headers":"*"}
  pg.route("**/rest/v1/**",lambda r:r.fulfill(status=200,headers=cors,content_type="application/json",body=json.dumps(ROWS if "/posts" in r.request.url else [])))
  pg.goto(base);pg.locator('.gyste-novela').wait_for(timeout=20000);player(pg,w,"entrada")
  pg.click('#guest-look');pg.locator('#gyste-guest-novela .gyste-novela').wait_for(timeout=20000);player(pg,w,"invitado");ok(not errs,f"{w}px: sin errores {errs[:2]}");ctx.close()
  ctx,pg,errs,tabs=g['open_page'](b,w,datetime(2026,12,16,10,0));n=pg.locator('#gyste-novela-slot').count();ok(n==1,f"{w}px Inicio: el hueco está en su sitio")
  pg.evaluate("rows=>import('/gyste-novela-v01.mjs?v=r241').then(m=>{const q={select:()=>q,eq:()=>q,like:()=>q,order:()=>q,limit:async()=>({data:rows})};return m.mountNovela(document.getElementById('gyste-novela-slot'),{db:{from:()=>q}});})",ROWS)
  ok(pg.locator('#gyste-novela-slot .gyste-novela-fila button').count()==4,f"{w}px Inicio: se ven los 4")
  if SH:pg.screenshot(path=f"{SH}/novela-inicio-{w}.png")
  ok(pg.evaluate('document.documentElement.scrollWidth')<=w and not errs,f"{w}px Inicio: sin desborde ni errores {errs[:2]}");ctx.close()
 b.close()
print("fallos:",fails);raise SystemExit(1 if fails else 0)
