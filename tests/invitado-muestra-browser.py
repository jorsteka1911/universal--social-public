# r214 · Navegador real, app de verdad y base de datos real en solo lectura:
# día 1 = todo lo público + menú «Lo mejor»; día 2 = muestra de 9, 3 aperturas, biblioteca 2 por tema, candados que llevan al registro.
import os,threading,http.server,functools
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,".mjs":"text/javascript",".webmanifest":"application/manifest+json"}
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{srv.server_port}";shots=os.environ.get("GYSTE_SHOTS");exe=os.environ.get("GYSTE_CHROMIUM_EXE")
def start(pg):
    pg.goto(base+"/");pg.wait_for_selector("#guest-look",timeout=20000);pg.click("#guest-look")
    pg.wait_for_selector("#gyste-guest-grid .gyste-note",timeout=25000)
with sync_playwright() as p:
    b=p.chromium.launch(**({"executable_path":exe} if exe else {}))
    for w in (320,390,1280):
        ctx=b.new_context(viewport={"width":w,"height":860},service_workers="block");pg=ctx.new_page();errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
        writes=[];pg.on("request",lambda r:writes.append(r.method+" "+r.url) if "supabase.co/rest" in r.url and r.method not in("GET","HEAD","OPTIONS") else None)
        # Día 1
        start(pg);assert pg.get_attribute("[data-gyste-guest]","data-guest-mode")=="free"
        assert "entero sin cuenta" in pg.inner_text(".gyste-guest-bar")
        n1=pg.locator("#gyste-guest-grid .gyste-note").count()
        assert pg.locator(".gyste-guest-menu button").count()>=5 and pg.locator("#gyste-guest-dato h3").count()==1
        assert pg.locator("#gyste-guest-cortos").count()==1
        pg.click(".gyste-guest-menu >> text=🌅 Calma");pg.wait_for_timeout(300);assert pg.get_attribute("#gyste-guest-biblioteca [data-bib=calma]","aria-pressed")=="true"
        for _ in range(4):
            if pg.locator("#gyste-guest-biblioteca .gyste-biblioteca > button.full").is_hidden():break
            pg.click("#gyste-guest-biblioteca .gyste-biblioteca > button.full")
        assert pg.locator("#gyste-guest-biblioteca [data-gyste-biblioteca]").count()==12,"día 1: biblioteca completa"
        assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        if shots and w==390:pg.screenshot(path=shots+"/invitado-dia1-390.png")
        # Día 2: se simula que el primer día fue ayer
        pg.evaluate("localStorage.setItem('gyste-invitado-primer-dia-v1','2000-01-01')");start(pg)
        assert pg.get_attribute("[data-gyste-guest]","data-guest-mode")=="sample"
        n2=pg.locator("#gyste-guest-grid .gyste-note").count();print(w,"día1",n1,"día2",n2);assert n2==min(9,n1)
        if n1>9:assert pg.locator(".gyste-guest-lock").is_visible()
        for i in range(3):
            pg.locator("#gyste-guest-grid .gyste-note").nth(i).click();pg.wait_for_selector(".gyste-guest-dialog[open]");pg.click(".gyste-guest-dialog >> text=Cerrar")
        pg.locator("#gyste-guest-grid .gyste-note").nth(3).click();pg.wait_for_timeout(300)
        assert pg.locator(".gyste-guest-dialog[open]").count()==0 and pg.locator(".gyste-guest-lock").is_visible(),"cuarta apertura bloqueada"
        lb=pg.locator("#gyste-guest-biblioteca .gyste-biblioteca > button.full");assert "Crea tu cuenta" in lb.inner_text()
        assert pg.locator("#gyste-guest-biblioteca [data-gyste-biblioteca]").count()==2
        if shots and w==390:pg.screenshot(path=shots+"/invitado-dia2-390.png",full_page=True)
        lb.click();pg.wait_for_selector("#signup-details[open]")
        assert not writes,writes;assert not errs,errs;ctx.close()
    b.close()
print("OK invitado-muestra-browser")
