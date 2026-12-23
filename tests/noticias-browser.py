# r215 · Navegador real con respuesta de muestra de /api/noticias: temas, ver más, errores, texto malicioso y anchos de móvil.
import os,json,threading,http.server,functools
from datetime import datetime,timedelta,timezone
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,".mjs":"text/javascript",".webmanifest":"application/manifest+json"}
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{srv.server_port}";shots=os.environ.get("GYSTE_SHOTS");exe=os.environ.get("GYSTE_CHROMIUM_EXE");now=datetime.now(timezone.utc)
H={"mundo":"https://es.globalvoices.org/","caribe":"https://es.globalvoices.org/c/","ciencia":"https://www.agenciasinc.es/Noticias/","espacio":"https://ciencia.nasa.gov/"}
S={"mundo":"Global Voices","caribe":"Global Voices","ciencia":"Agencia SINC","espacio":"NASA Ciencia"}
items=[dict(title=f"Titular de ejemplo {i} sobre {t} con un texto largo para comprobar que cabe bien",url=H[t]+str(i),date=(now-timedelta(hours=5*i+1)).isoformat(),author="Autora de ejemplo",topic=t,source=S[t],license="CC BY") for t in H for i in range(6)]
items+=[dict(items[0],title="Ejemplo sobre ovnis <img src=x onerror=window.pwn=1>",url=H["mundo"]+"ovni"),dict(items[0],title="malo",url="https://malo.example/")]
with sync_playwright() as p:
    b=p.chromium.launch(**({"executable_path":exe} if exe else {}))
    for w in (320,390,1280):
        pg=b.new_page(viewport={"width":w,"height":860});errs=[];pg.on("pageerror",lambda e:errs.append(str(e)));state={"ok":False}
        pg.route("**/api/noticias",lambda r:r.fulfill(status=200,content_type="application/json",body=json.dumps({"updated":now.isoformat(),"items":items})) if state["ok"] else r.fulfill(status=503,body="{}"))
        pg.route("**/*supabase*/**",lambda r:r.abort())
        pg.goto(base+"/index.html",wait_until="domcontentloaded")
        pg.evaluate("async()=>{const m=await import('/gyste-noticias-v01.mjs?v=r219');document.body.innerHTML='<main style=\"max-width:760px;margin:auto;padding:12px\"><div id=n></div></main>';m.mount(document.getElementById('n'));}")
        pg.wait_for_selector("text=Reintentar");assert "Código: N503" in pg.inner_text(".gyste-noticias") and pg.locator(".gyste-news-links a").count()==3;state["ok"]=True;pg.click("text=Reintentar");pg.wait_for_selector(".gyste-news-item")
        assert pg.locator(".gyste-news-item").count()==3
        if shots and w==390:pg.screenshot(path=shots+"/noticias-390.png")
        state["ok"]=False;pg.evaluate("async()=>{const m=await import('/gyste-noticias-v01.mjs?v=r219');m.resetMemory();m.mount(document.getElementById('n'));}");pg.wait_for_selector("text=titulares guardados");assert pg.locator(".gyste-news-item").count()==3
        pg.click("text=Ver más noticias");assert pg.locator(".gyste-news-item").count()==11
        for t in ("caribe","ciencia","espacio"):
            pg.click(f"[data-news={t}]");assert pg.get_attribute(f"[data-news={t}]","aria-pressed")=="true" and pg.locator(".gyste-news-item").count()==3
        pg.click("[data-news=ovni]");assert pg.locator(".gyste-news-item").count()==1 and pg.locator(".gyste-news-links a").count()==2 and "no es una prueba" in pg.inner_text(".gyste-noticias")
        if shots and w==390:pg.screenshot(path=shots+"/noticias-ovni-390.png")
        pg.click("[data-news=deportes]");assert pg.locator(".gyste-news-links a").count()==4
        assert pg.evaluate("[...document.querySelectorAll('.gyste-noticias a')].every(a=>a.rel.includes('noopener')&&a.protocol==='https:')")
        assert not pg.evaluate("window.pwn");assert "malo.example" not in pg.content()
        assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),w
        assert not errs,errs;pg.close();print(w,"PASS")
    # Vista sin cuenta con una base simulada y vacía: las noticias salen también ahí.
    pg=b.new_page(viewport={"width":390,"height":860});pg.route("**/api/noticias",lambda r:r.fulfill(status=200,content_type="application/json",body=json.dumps({"updated":now.isoformat(),"items":items})))
    pg.route("**/*supabase*/**",lambda r:r.abort());pg.goto(base+"/index.html",wait_until="domcontentloaded")
    pg.evaluate("""async()=>{const [g,news]=await Promise.all([import('/gyste-invitado-v01.mjs?v=r219'),import('/gyste-noticias-v01.mjs?v=r219')]);
      const q=new Proxy({},{get:(_,k)=>k==='then'?r=>r({data:[]}):()=>q});document.body.innerHTML='<div id=x></div>';await g.mountGuest(document.getElementById('x'),{db:{from:()=>q},grid:{mountDiscoverGrid(){}},library:null,news});}""")
    pg.wait_for_selector("#gyste-guest-noticias .gyste-news-item");assert pg.locator(".gyste-guest-menu >> text=📰 Noticias").count()==1;print("sin cuenta PASS")
    b.close()
print("OK noticias-browser")
