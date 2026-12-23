# r219 · App real sin red: carrusel, seguir, ocultar, abrir todas las páginas y volver. 320/390/1280.
import os,json,threading,http.server,functools
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));exe=os.environ.get("GYSTE_CHROMIUM_EXE");shots=os.environ.get("GYSTE_SHOTS")
class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,".mjs":"text/javascript",".webmanifest":"application/manifest+json"}
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
now=datetime.now(timezone.utc).isoformat();N=json.dumps({"updated":now,"items":[dict(title="Titular de ejemplo "+t,url="https://es.globalvoices.org/"+t,date=now,author="",topic=t,source="Ejemplo",license="CC BY") for t in ("mundo","caribe","ciencia","espacio")]})
with sync_playwright() as p:
    b=p.chromium.launch(**({"executable_path":exe} if exe else {}))
    for w in (320,390,1280):
        pg=b.new_page(viewport={"width":w,"height":844});er=[];pg.on("pageerror",lambda e:er.append(str(e)))
        pg.route("**/*",lambda r:r.continue_() if "127.0.0.1" in r.request.url or r.request.url.startswith(("blob:","data:")) else r.abort());pg.route("**/api/noticias",lambda r:r.fulfill(status=200,content_type="application/json",body=N))
        pg.goto(f"http://127.0.0.1:{srv.server_port}/index.html",wait_until="domcontentloaded");pg.wait_for_timeout(1200)
        pg.evaluate("()=>{const q=new Proxy(function(){},{get:(_,k)=>k==='then'?r=>r({data:[],error:null}):q,apply:()=>q});const R=window.__rows=new Set();db={from:t=>t!=='gyste_page_follows'?q:{upsert:async l=>{l.forEach(x=>R.add(x.page_id));return{error:null}},delete:()=>({eq:()=>({in:async(c,l)=>{l.forEach(x=>R.delete(x));return{error:null}}})}),select:()=>({eq:async()=>({data:[...R].map(page_id=>({page_id})),error:null})})}};db=new Proxy(db,{get:(o,k)=>k in o?o[k]:q[k]});me={id:'11111111-1111-4111-8111-111111111111',display_name:'Prueba'};session={user:{id:me.id}};tab='pages';activeEditorialPage=null;pagesView();bindPageFollows();bindPageNavigation()}")
        pg.wait_for_selector(".gyste-page-tile");assert pg.locator(".gyste-page-tile").count()==13
        assert pg.evaluate("[...document.querySelectorAll('.gyste-page-cover canvas')].every(c=>{const d=c.getContext('2d').getImageData(180,180,1,1).data;return d[3]===255&&d[0]+d[1]+d[2]>0})")
        if shots:pg.locator(".gyste-paginas").screenshot(path=f"{shots}/paginas-{w}.png")
        pg.locator("[data-page=p-lejos] .gyste-page-follow").click();assert "Siguiendo" in pg.inner_text("[data-page=p-lejos] .gyste-page-follow") and pg.evaluate("pageFollows().has('p-lejos')")
        pg.wait_for_function("window.__rows.has('p-lejos')&&pageFollows().has('p-lejos')")
        pg.locator("[data-page=p-mundo] .gyste-page-hide").click();assert pg.locator(".gyste-page-tile").count()==12
        assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),w
        for i in [x["id"] for x in pg.evaluate("import('/gyste-paginas-v01.mjs?v=r221').then(m=>m.PAGES.map(p=>({id:p.id})))")]:
            pg.evaluate("id=>{tab='pages';activeEditorialPage=id;pagesView()}",i);pg.wait_for_selector("#gyste-pagina-slot h2");pg.wait_for_timeout(350)
            assert pg.locator("#gyste-pagina-slot .gyste-news-item, #gyste-pagina-slot article, #gyste-pagina-slot figure, #gyste-pagina-slot .gyste-news-links a").count()>=1,i
            assert "No se pudo" not in pg.inner_text("#gyste-pagina-slot"),i;assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(w,i)
            if shots and w==390 and i in("p-luz","p-cuantica"):pg.screenshot(path=f"{shots}/{i}.png")
        pg.evaluate("()=>{localStorage.setItem(pageKey(me.id),JSON.stringify(['p-luz']));const s=document.createElement('div');s.id='gyste-paginas-slot';document.querySelector('#gyste-paginas-slot')?.remove();app.prepend(s);gysteMountPages(s)}");pg.wait_for_selector(".gyste-hoy");assert "Luz interior" in pg.inner_text(".gyste-hoy")
        if shots and w==390:pg.locator(".gyste-hoy").screenshot(path=f"{shots}/hoy.png")
        assert not er,er;pg.close();print(w,"PASS")
    b.close()
print("OK paginas-browser")
