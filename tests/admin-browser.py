# r166: panel de administrador v2 a 360/390/1280 px: sin desbordes, búsqueda y escape.
import os,json,threading,http.server,functools
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{srv.server_port}"
data={"version":2,"generated_at":"2026-12-19T10:11:00+00:00","accounts":10,"new_24h":1,"new_7d":1,"new_30d":5,"active_24h":5,"active_7d":6,"active_30d":7,"inactive_30d":3,"open_sessions":47,"pending_deletion":0,"providers":{"email":10},
 "daily":[{"day":f"2026-12-{d:02d}","signups":d%3,"sessions_started":d%5} for d in range(6,20)],
 "people":[{"username":"ana","display_name":"Ana Pérez","joined":"2026-12-01","last_activity":"2026-12-19T09:00:00+00:00","provider":"email","open_sessions":2},
           {"username":"luis_cuba","display_name":"Luis","joined":"2026-11-20","last_activity":"2026-12-14T09:00:00+00:00","provider":"email","open_sessions":1},
           {"username":"x<img src=x onerror=window.pwned=1>","display_name":"<b>Malicioso</b>","joined":"2026-11-02","last_activity":None,"provider":"google","open_sessions":0}]}
shots=os.environ.get("GYSTE_SHOTS")
exe=os.environ.get("GYSTE_CHROMIUM_EXE")
with sync_playwright() as p:
    b=p.chromium.launch(**({"executable_path":exe} if exe else {}))
    for w in (360,390,1280):
        pg=b.new_page(viewport={"width":w,"height":900});errs=[]
        pg.on("pageerror",lambda e:errs.append(str(e)))
        pg.goto(base+"/privacidad.html")
        pg.evaluate("""async d=>{const m=await import('/gyste-admin-v01.mjs?v=r166');document.body.innerHTML='<main id=m style="max-width:760px;margin:auto;padding:12px"></main>';m.injectStyles();document.getElementById('m').innerHTML=m.overviewHTML(d,Date.parse('2026-12-19T12:00:00Z'));m.bindSearch(document);}""",data)
        assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),f"overflow {w}"
        assert pg.evaluate("window.pwned")is None
        assert pg.locator("img").count()==0
        assert pg.locator(".gadm-kpi").count()==10
        assert pg.locator(".gadm-col").count()==14
        assert "Activos mes (30 d)" in pg.inner_text("body")
        pg.fill("[data-gadm-search]","cuba")
        assert pg.locator("tr[data-gadm-row]:visible").count()==1
        pg.fill("[data-gadm-search]","")
        assert pg.locator("tr[data-gadm-row]:visible").count()==3
        if shots:pg.screenshot(path=f"{shots}/admin-{w}.png",full_page=True)
        assert not errs,errs
        pg.close()
    b.close()
srv.shutdown();print("admin OK")
