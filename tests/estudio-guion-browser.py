# r217 · App real (sin red): pegar guion y descripción → «Crear vídeo con mi guion» → vídeo que se reproduce y botón de publicar activo.
import os,threading,http.server,functools
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));exe=os.environ.get("GYSTE_CHROMIUM_EXE");shots=os.environ.get("GYSTE_SHOTS")
class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,".mjs":"text/javascript",".webmanifest":"application/manifest+json"}
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=root));threading.Thread(target=srv.serve_forever,daemon=True).start()
G=["Hay abrazos que esperan al otro lado del mar.","Emigrar no es olvidar.","Es llevar a los tuyos en el pecho cada día.","Si estás lejos, no estás solo.","Escribe el nombre de quien más extrañas."]
with sync_playwright() as p:
    b=p.chromium.launch(**({"executable_path":exe} if exe else {}));pg=b.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True);er=[];pg.on("pageerror",lambda e:er.append(str(e)))
    pg.route("**/*",lambda r:r.continue_() if "127.0.0.1" in r.request.url or r.request.url.startswith(("blob:","data:")) else r.abort())
    pg.goto(f"http://127.0.0.1:{srv.server_port}/index.html",wait_until="domcontentloaded");pg.wait_for_timeout(1500)
    print("tipos",pg.evaluate("[typeof creatorStudioView,typeof db]"))
    pg.evaluate("()=>{me={id:'11111111-1111-4111-8111-111111111111',display_name:'Prueba'};session={user:{id:me.id}};tab='studio';if(typeof db==='undefined'||!db)window.db=null;try{db=new Proxy({},{get:()=>()=>{const q=new Proxy({},{get:(_,k)=>k==='then'?r=>r({data:null}):()=>q});return q}})}catch{};creatorStudioView()}")
    pg.evaluate("document.getElementById('creator-result').hidden=false")
    pg.fill("#creator-script","\n".join(G));pg.fill("#creator-caption","Descripción de prueba #GYSTE");pg.click("#creator-render-script")
    pg.wait_for_function("!document.getElementById('reel-transfer').disabled",timeout=60000)
    r=pg.evaluate("async()=>{const v=document.getElementById('reel-generated');v.muted=true;await v.play();await new Promise(r=>setTimeout(r,1500));return [v.currentTime,v.videoWidth,v.videoHeight,v.webkitAudioDecodedByteCount,document.getElementById('reel-create-status').textContent]}")
    print(r);assert r[0]>1 and r[1]>=360 and r[3]>0
    assert pg.evaluate("!!window.gysteCine"),"nuevo aspecto cargado"
    if os.environ.get("GYSTE_SAVE"):
        import base64;open(os.environ["GYSTE_SAVE"],"wb").write(base64.b64decode(pg.evaluate("async()=>{const a=new Uint8Array(await (await fetch(document.getElementById('reel-generated').src)).arrayBuffer());let s='';for(const x of a)s+=String.fromCharCode(x);return btoa(s)}")))
    if shots:pg.locator("#reel-generated").scroll_into_view_if_needed();pg.screenshot(path=shots+"/estudio-guion.png")
    assert not er,er;b.close()
print("OK estudio-guion-browser")
