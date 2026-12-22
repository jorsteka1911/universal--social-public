# r211: biblioteca en navegador real a 320/390/1280 px: pestañas, Ver más, sin desbordes, texto seguro.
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
        pg=b.new_page(viewport={"width":w,"height":900});errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
        pg.goto(base+"/privacidad.html")
        pg.evaluate("async()=>{const m=await import('/gyste-biblioteca-v01.mjs?v=r214');document.body.innerHTML='<main style=\"max-width:760px;margin:auto;padding:12px\"><div id=bib></div></main>';m.mount(document.getElementById('bib'),{day:0});}")
        assert pg.locator("[data-gyste-biblioteca]").count()==3
        assert pg.locator(".gyste-bib-label").first.inner_text().startswith("📝 Escrito con IA")
        pg.click("text=Ver más");assert pg.locator("[data-gyste-biblioteca]").count()==6
        pg.click("[data-bib=calma]");assert pg.locator("[data-gyste-biblioteca]").count()==3
        assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),w
        if shots and w==390:pg.screenshot(path=shots+"/biblioteca-390.png",full_page=True)
        assert not errs,errs
    b.close()
print("OK biblioteca-browser")
