# r213 · Tarjeta «Sigue a 10 personas» en navegador real a 320/390/1280: 10 círculos, progreso, ✕ recordado, sin desbordes.
import os,threading,http.server,functools
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,".mjs":"text/javascript"}
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{srv.server_port}";shots=os.environ.get("GYSTE_SHOTS");exe=os.environ.get("GYSTE_CHROMIUM_EXE")
with sync_playwright() as p:
    b=p.chromium.launch(**({"executable_path":exe} if exe else {}))
    for w in (320,390,1280):
        pg=b.new_page(viewport={"width":w,"height":800});errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
        pg.goto(base+"/privacidad.html")
        js="async(c)=>{localStorage.clear();const m=await import('/gyste-sigue-diez-v01.mjs?v=r213');document.body.innerHTML='<main style=\"max-width:760px;margin:auto;padding:12px\"><div id=feed></div></main>';return !!m.mount(document.getElementById('feed'),{uid:'u1',count:c});}"
        assert pg.evaluate(js,4)
        assert pg.locator(".gyste-sigue-dots span").count()==10 and pg.locator(".gyste-sigue-dots span.on").count()==4
        assert "Te faltan 6" in pg.inner_text("#gyste-sigue-diez")
        bx=[pg.locator(".gyste-sigue-dots span").nth(i).bounding_box() for i in (0,9)];assert abs(bx[0]["y"]-bx[1]["y"])<1,"una sola fila"
        assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        if shots and w==390:pg.screenshot(path=shots+"/sigue-diez-390.png")
        pg.click(".gyste-sigue-x");assert pg.locator("#gyste-sigue-diez").count()==0
        assert not pg.evaluate("async()=>{const m=await import('/gyste-sigue-diez-v01.mjs?v=r213');return !!m.mount(document.getElementById('feed'),{uid:'u1',count:4});}"),"✕ recordado"
        pg.evaluate("localStorage.clear()");assert not pg.evaluate(js.replace("localStorage.clear();",""),10),"con 10 no sale"
        assert not errs,errs
    b.close()
print("OK sigue-diez-browser")
