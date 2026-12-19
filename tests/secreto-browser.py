# r164: secreto.html genera un valor local, sin red, sin errores de CSP.
import os,sys,re,threading,http.server,functools
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
H=functools.partial(http.server.SimpleHTTPRequestHandler,directory=root)
class Q(H.func):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{srv.server_port}"
exe=os.environ.get("GYSTE_CHROMIUM_EXE")
with sync_playwright() as p:
    b=p.chromium.launch(**({"executable_path":exe} if exe else {}))
    pg=b.new_page(viewport={"width":390,"height":844})
    reqs=[];errs=[]
    pg.on("request",lambda r:reqs.append(r.url))
    pg.on("console",lambda m:errs.append(m.text) if m.type=="error" else None)
    pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto(base+"/secreto.html")
    a=pg.inner_text("#v");pg.click("#n");c=pg.inner_text("#v")
    assert re.fullmatch(r"[A-Za-z0-9_-]{64}",a),a
    assert a!=c
    assert [u for u in reqs if not u.endswith("/secreto.html")]==[],reqs
    assert not errs,errs
    b.close()
srv.shutdown();print("secreto OK")
