# r208: módulo Registro de pruebas en navegador real (360/1280 px) + manifiesto de GYSTE Eclipse.
import os,json,threading,http.server,functools
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,".mjs":"text/javascript",".webmanifest":"application/manifest+json"}
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{srv.server_port}"
shots=os.environ.get("GYSTE_SHOTS")
with sync_playwright() as p:
    exe=os.environ.get("GYSTE_CHROMIUM_EXE");b=p.chromium.launch(**({"executable_path":exe} if exe else {}))
    for w in (360,1280):
        pg=b.new_page(viewport={"width":w,"height":900});errs=[]
        pg.on("pageerror",lambda e:errs.append(str(e)))
        pg.goto(base+"/privacidad.html")
        pg.evaluate("""async()=>{const m=await import('/gyste-pruebas-v01.mjs?v=r208');document.body.innerHTML='<main class=wrap style="max-width:760px;margin:auto;padding:12px"></main>';
         const rows=[{seq:2,at:'2026-12-22T10:05:00Z',action:'publicacion_ocultada',detail:{},evidence:{content:'x'.repeat(400)},hash:'f'.repeat(64)},{seq:1,at:'2026-12-22T10:00:00Z',action:'denuncia_recibida',detail:{motivo:'sexual'},evidence:{content:'<img src=x onerror=window.pwned=1>'},hash:'a'.repeat(64)}];
         const q={select(){return q},order(){return q},limit(){return Promise.resolve({data:rows,error:null})},range(){return Promise.resolve({data:rows,error:null})}};
         window.saved=null;await m.mount({db:{from(){return q},rpc:async()=>({data:{ok:true,lineas:2},error:null})},host:document.querySelector('main'),download:(t,n)=>{window.saved=n}});}""")
        assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),f"overflow {w}"
        assert pg.evaluate("window.pwned") is None and pg.locator("main img").count()==0
        pg.click("[data-pruebas-verify]");pg.wait_for_function("document.querySelector('[data-pruebas-status]').textContent.includes('intactas')")
        pg.click("[data-pruebas-download]");pg.wait_for_function("window.saved")
        if shots:pg.screenshot(path=f"{shots}/pruebas-{w}.png",full_page=True)
        assert not errs,errs
    pg=b.new_page();r=pg.goto(base+"/eclipse.webmanifest");m=json.loads(r.text());assert m["start_url"]=="/?app=eclipse"
    for i in m["icons"]:assert pg.goto(base+i["src"]).ok,i["src"]
    b.close()
print("OK eclipse-browser")
