# r243 · Panel de protección, aviso a la persona y diálogo de motivo, a 390 px y con textos hostiles.
import http.server,threading,functools,os,glob,sys
from playwright.sync_api import sync_playwright
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
H.extensions_map={**H.extensions_map,'.mjs':'text/javascript'}
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=root));threading.Thread(target=s.serve_forever,daemon=True).start()
B=f'http://127.0.0.1:{s.server_port}'
with sync_playwright() as p:
    exe=(glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome') or [None])[0]
    b=p.chromium.launch(executable_path=exe);pg=b.new_page(viewport={'width':390,'height':844});err=[];pg.on('pageerror',lambda e:err.append(str(e)))
    pg.route('**/prueba-vacia',lambda r:r.fulfill(body='<!doctype html><meta name=viewport content="width=device-width"><style>body{margin:0;background:#091827;color:#fff;font:16px system-ui;padding:12px}.panel{background:#122d49;border-radius:14px;padding:14px;margin-bottom:12px}button{border:0;border-radius:12px;padding:10px 14px}.primary{background:#5de1c3}.secondary{background:#2b4a6b;color:#fff}.muted{opacity:.75}</style><div id=a></div><div id=h></div>',content_type='text/html'))
    pg.goto(B+'/prueba-vacia')
    pg.evaluate('''async()=>{const m=await import('/gyste-moderacion-v01.mjs');window.calls=[];window.said=[];
    let held=[{kind:'comment',id:'c1',user_id:'u5',name:'Persona nueva',content:'Usted es un pobre ignorante <img src=x onerror=alert(1)>',cause:'posible_injuria',member:'nuevo',created_at:new Date().toISOString()},{kind:'post',id:'p1',user_id:'u5',name:'Persona nueva',content:'Hola a todos, acabo de llegar',cause:'cuenta_nueva',member:'nuevo',created_at:new Date().toISOString()}];
    const db={rpc:async(n,a)=>{calls.push([n,a]);if(n==='gyste_mod_panel_v1')return{data:{version:1,held,reports:[],appeals:[],members:[{user_id:'u5',name:'Persona nueva',state:'nuevo'},{user_id:'u1',name:'Jorge',state:'aprobado',moderator:true},{user_id:'u2',name:'Ana',state:'aprobado'}]}};if(n==='gyste_mod_decide_v1'){held=held.filter(h=>h.id!==a.p_id);return{data:'ok'};}if(n==='gyste_my_moderation_v1')return{data:{version:1,state:'nuevo',items:[{kind:'post',content:'Hola',status:'pendiente'}]}};return{data:'ok'};}};
    window.db=db;await m.mountBanner(document.getElementById('a'),{db});await m.mountPanel(document.getElementById('h'),{db,say:x=>said.push(x)});window.m=m;}''')
    assert pg.locator('#gmod-panel img').count()==0 and 'en revisión' in pg.inner_text('#a')
    pg.screenshot(path=sys.argv[1] if len(sys.argv)>1 else '/tmp/panel.png',full_page=True)
    pg.click('[data-gmod=no][data-id=c1]');pg.fill('dialog textarea','Ofende a una persona');pg.click('dialog button[value=ok]');pg.wait_for_function("said.length===1")
    assert pg.evaluate("calls.find(c=>c[0]==='gyste_mod_decide_v1')[1]")=={'p_kind':'comment','p_id':'c1','p_approve':False,'p_note':'Ofende a una persona'}
    assert pg.locator('[data-id=c1]').count()==0
    pg.click('[data-gmod=ban][data-user=u5] >> nth=0');pg.click('dialog button[value=no]');assert not pg.evaluate("calls.some(c=>c[0]==='gyste_mod_member_v1')")
    pg.evaluate("void m.noticeFromResponse(new Response(JSON.stringify({message:'gyste_mod: No se publica porque incumple las normas (insultos u ofensas a personas). Cámbialo y vuelve a intentarlo.'})))");pg.wait_for_selector('dialog');assert 'incumple las normas' in pg.inner_text('dialog');pg.click('dialog button')
    assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth') and not err,err
    pg.goto(B+'/index.html');pg.wait_for_timeout(2500);assert not [e for e in err if 'gysteMod' in e],err;print('navegador ok',err[:2]);b.close()
