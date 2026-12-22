# r212 · Navegador real: la app de verdad, «Mirar sin cuenta» contra la base de datos real (solo lectura pública),
# cuadrícula de 3 columnas, visor y vuelta al registro. 320/390/1280 px.
import os,threading,http.server,functools
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,".mjs":"text/javascript",".webmanifest":"application/manifest+json"}
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{srv.server_port}";shots=os.environ.get("GYSTE_SHOTS");exe=os.environ.get("GYSTE_CHROMIUM_EXE")
with sync_playwright() as p:
    b=p.chromium.launch(**({"executable_path":exe} if exe else {}))
    for w in (320,390,1280):
        ctx=b.new_context(viewport={"width":w,"height":860},service_workers="block");pg=ctx.new_page();errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
        writes=[];pg.on("request",lambda r:writes.append(r.method+" "+r.url) if "supabase.co/rest" in r.url and r.method not in("GET","HEAD","OPTIONS") else None)
        pg.goto(base+"/");pg.wait_for_selector("#guest-look",timeout=20000);pg.click("#guest-look")
        pg.wait_for_selector("[data-gyste-guest]",timeout=20000)
        pg.wait_for_function("document.querySelector('#gyste-guest-grid .gyste-notes-grid')||document.querySelector('#gyste-guest-grid .panel')",timeout=20000)
        n=pg.locator("#gyste-guest-grid .gyste-note").count();print(w,"publicaciones públicas en cuadrícula:",n)
        if n>=3:
            boxes=[pg.locator("#gyste-guest-grid .gyste-note").nth(i).bounding_box() for i in range(3)]
            assert boxes[0]["y"]==boxes[2]["y"] and boxes[0]["x"]<boxes[1]["x"]<boxes[2]["x"],"3 columnas"
            assert abs(boxes[0]["width"]-boxes[0]["height"])<2,"cuadrados"
            pg.locator("#gyste-guest-grid .gyste-note").first.click();pg.wait_for_selector(".gyste-guest-dialog[open]")
            assert "Crear mi cuenta" in pg.inner_text(".gyste-guest-dialog");pg.click(".gyste-guest-dialog >> text=Cerrar")
        pg.wait_for_selector("[data-gyste-biblioteca]",timeout=10000)
        assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),"sin desborde"
        if shots and w==390:pg.screenshot(path=shots+"/invitado-390.png")
        pg.click("text=Crear mi cuenta gratis");pg.wait_for_selector("#signup-details[open]");assert pg.locator("#guest-look").count()==1
        assert not writes,writes;assert not errs,errs;ctx.close()
    b.close()
print("OK invitado-browser")
