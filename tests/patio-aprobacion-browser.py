"""r259 · Aprobación en El Patio, con navegador y base FALSA. Uso: python3 tests/patio-aprobacion-browser.py [carpeta_capturas]"""
import http.server, os, sys, threading, functools
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path == "/":
            b = b'<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><style>:root{--bg:#091827;--panel:#122d49;--line:#244866;--txt:#f3f6f9;--muted:#aab8c5}body{margin:0;font:16px system-ui;background:var(--bg);color:var(--txt)}</style><div id=host></div>'
            self.send_response(200); self.send_header("content-type", "text/html"); self.end_headers(); self.wfile.write(b); return
        super().do_GET()
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
FAKE = r"""
window.ME='m1';window.st={calls:[],fail:false,missing:false,owner:'m1',req:[{group_id:'g',user_id:'x1',status:'pending'},{group_id:'g',user_id:'x2',status:'pending'}],mem:[{group_id:'g',user_id:'m1',role:'owner'}]};
const T=()=>({gyste_family_members:st.mem,gyste_family_groups:[{id:'g',owner_id:st.owner,name:'Prueba',emoji:'🏡',kind:'familia',invite_code:'abcdefgh23',invites_open:true,invite_expires_at:new Date(Date.now()+6e8).toISOString()}],gyste_family_requests:st.req,gyste_profiles:[{user_id:'m1',display_name:'Ana'},{user_id:'x1',display_name:'Tío <b>Raúl</b>',username:'raul'},{user_id:'x2',display_name:'Desconocido'}],posts:[],gyste_family_posts:[]});
window.db={from:t=>{const f=[];const a={select:()=>a,order:()=>a,limit:()=>a,eq:(k,v)=>(f.push(r=>r[k]===v),a),in:(k,v)=>(f.push(r=>v.includes(r[k])),a),then:(o,b)=>Promise.resolve(t==='gyste_family_requests'&&st.missing?{data:null,error:{code:'PGRST205',message:'x'}}:{data:(T()[t]||[]).filter(r=>f.every(g=>g(r))),error:null}).then(o,b)};return a},
rpc:async(n,p)=>{st.calls.push([n,p]);if(n==='gyste_family_decide'){if(st.fail)return{error:{message:'GYSTE_FAMILIA_LLENA'}};st.req=st.req.filter(r=>r.user_id!==p.p_user);if(p.p_accept)st.mem.push({group_id:'g',user_id:p.p_user,role:'member'});return{data:{ok:true}}}
if(n==='gyste_family_preview')return{data:{name:'Prueba',emoji:'🏡',owner:'Ana',members:1,joined:false,approval:!st.old,requested:!!st.requested}};if(n==='gyste_family_join')return{data:st.old?{ok:true,id:'g'}:{ok:true,pending:true}};return{data:{}}}};
window.go=async()=>{window.m=await import('/gyste-patio-v01.mjs');await m.render({db,me:{id:ME},host:document.getElementById('host'),storage:localStorage,origin:'https://gyste2025.vercel.app'})};
"""
bad = 0
def ok(c, m):
    global bad; print(("OK    " if c else "FALLO ") + m); bad += (not c)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    for w in (360, 390):
        pg = b.new_page(viewport={"width": w, "height": 780}); pg.on("dialog", lambda d: d.accept())
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{srv.server_port}/"); pg.evaluate("s=>{(0,eval)(s)}", FAKE); pg.evaluate("go()")
        ok(pg.get_by_text("2 personas piden entrar").is_visible(), f"{w}: la responsable ve dos solicitudes")
        ok(pg.locator("#host b").count() == 0 and pg.get_by_text("Tío <b>Raúl</b>").is_visible(), f"{w}: el nombre no se convierte en HTML")
        ok(pg.evaluate("document.documentElement.scrollWidth") <= w, f"{w}: sin desbordamiento")
        if len(sys.argv) > 1: pg.screenshot(path=f"{sys.argv[1]}/aprobar-{w}.png", full_page=True)
        pg.evaluate("st.fail=true"); pg.click("button[aria-label^='Aprobar a Tío']"); pg.wait_for_selector("text=ya tiene 30 personas")
        ok(pg.locator("button[aria-label^='Aprobar a Tío']").is_enabled(), f"{w}: si falla, se puede reintentar")
        pg.evaluate("st.fail=false"); pg.click("button[aria-label^='Aprobar a Tío']"); pg.wait_for_selector("text=1 persona pide entrar")
        ok(pg.get_by_text("2 personas en el Patio").is_visible(), f"{w}: al aprobar, entra")
        pg.click("button[aria-label^='Rechazar a Desc']"); pg.wait_for_function("st.req.length===0")
        ok(pg.evaluate("st.calls.filter(c=>c[0]==='gyste_family_decide').at(-1)[1].p_accept") is False, f"{w}: rechazar envía un no")
        pg.evaluate("st.owner='x1';st.req=[{group_id:'g',user_id:'x2',status:'pending'}];go()"); pg.wait_for_selector("text=la persona responsable decidirá")
        ok(pg.get_by_text("pide entrar", exact=False).count() == 0, f"{w}: otro miembro no ve solicitudes")
        pg.evaluate("st.owner='m1';st.missing=true;go()"); pg.wait_for_selector("text=tú decidirás")
        ok(pg.locator(".gp-status.err").count() == 0, f"{w}: sin la tabla nueva no se rompe")
        pg.evaluate("window.joined=0;m.offerJoin({db,code:'abcdefgh23',storage:localStorage,onJoined:()=>joined++})"); pg.click("dialog button:has-text('Pedir entrar')"); pg.wait_for_selector("text=Solicitud enviada")
        ok(pg.evaluate("joined") == 0, f"{w}: pedir entrar no da acceso ni celebra")
        if len(sys.argv) > 1: pg.screenshot(path=f"{sys.argv[1]}/pedir-{w}.png")
        pg.click("text=Entendido")
        pg.evaluate("st.old=true;m.offerJoin({db,code:'abcdefgh23',storage:localStorage,onJoined:()=>joined++})"); pg.click("text=Unirme a la familia"); pg.wait_for_function("joined===1")
        ok(True, f"{w}: con la base antigua, el texto es el antiguo")
        pg.evaluate("st.old=false;st.requested=true;m.offerJoin({db,code:'abcdefgh23',storage:localStorage})"); pg.wait_for_timeout(200)
        ok(pg.locator("dialog[open]").count() == 0, f"{w}: si ya lo pidió, no insiste")
        ok(not errs, f"{w}: sin errores {errs}")
    b.close()
print("FALLOS", bad); sys.exit(bad > 0)
