"""r177: solicitudes de amistad sobre los seguimientos (sin cambios en la base de datos), Chromium 360/390 px.
Solo datos sintéticos: no contacta con Supabase ni con usuarios reales."""
from pathlib import Path
from os import environ
from playwright.sync_api import sync_playwright
html=Path(environ.get("GYSTE_INDEX", Path(__file__).resolve().parents[1] / "index.html"))
stub=r'''
const uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",friend="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",asker="cccccccc-cccc-4ccc-8ccc-cccccccccccc",stranger="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const user={id:uid,email:"fixture@example.invalid"};
const people=[{user_id:uid,display_name:"Yo",username:"yo"},{user_id:friend,display_name:"Hija amiga",username:"hija"},{user_id:asker,display_name:"Prima que pide",username:"prima"},{user_id:stranger,display_name:"Persona nueva",username:"nueva"}];
window.qa={follows:[{follower_id:uid,followed_id:friend},{follower_id:friend,followed_id:uid},{follower_id:asker,followed_id:uid}],writes:[]};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:{user,access_token:"fixture"}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 from(table){const q={filters:{}};
  for(const name of ["neq","ilike","gt","lt","filter","contains","is","range","order","limit","abortSignal","not","textSearch"])q[name]=()=>q;
  q.select=()=>q;q.or=(expr)=>{q.orExpr=expr;return q};q.in=(k,rows)=>{q.infilter=[k,rows];return q};q.eq=(k,v)=>{q.filters[k]=v;return q;};
  q.insert=(d)=>{q.wrote=d;return q;};q.delete=()=>{q.del=true;return q;};q.maybeSingle=q.single=()=>{q.one=true;return q;};
  q.then=async(resolve)=>{let data=[];
   if(table==="gyste_follows"){
    if(q.wrote){qa.follows.push(q.wrote);qa.writes.push(["insert",q.wrote.followed_id]);return resolve({data:null,error:null});}
    if(q.del){qa.follows=qa.follows.filter(x=>!(x.follower_id===q.filters.follower_id&&x.followed_id===q.filters.followed_id));qa.writes.push(["delete",q.filters.followed_id]);return resolve({data:null,error:null});}
    data=qa.follows.filter(x=>(!q.filters.follower_id||q.filters.follower_id===x.follower_id)&&(!q.filters.followed_id||q.filters.followed_id===x.followed_id)&&(!q.infilter||q.infilter[1].includes(x[q.infilter[0]])));
    if(q.orExpr){const ids=[...q.orExpr.matchAll(/[0-9a-f-]{36}/g)].map(m=>m[0]);data=qa.follows.filter(x=>ids.includes(x.follower_id)&&ids.includes(x.followed_id)&&x.follower_id!==x.followed_id);}
   }
   else if(table==="gyste_profiles")data=people.filter(x=>(!q.filters.user_id||q.filters.user_id===x.user_id)&&(!q.infilter||q.infilter[1].includes(x[q.infilter[0]])));
   return resolve({data:q.one?data[0]??null:data,error:null,count:0});
  };
  return q;
 },
 storage:{from:()=>({createSignedUrl:async()=>({data:null,error:null}),createSignedUrls:async()=>({data:[],error:null})})},
 channel:()=>({on(){return this},subscribe(){return this},unsubscribe(){},send:async()=>{}}),
 removeChannel:async()=>{},rpc:async()=>({data:[],error:null})
})};
'''
def inside(page,loc,w):
 b=loc.bounding_box();assert b and b['x']>=0 and b['x']+b['width']<=w+0.5,(b,w)
def run(browser,w):
 page=browser.new_page(viewport={"width":w,"height":760},is_mobile=True,has_touch=True,service_workers='block');errs=[]
 page.on("pageerror",lambda e: errs.append(str(e)))
 def route(r):
  url=r.request.url
  if 'supabase-js' in url:r.fulfill(body=stub,content_type='application/javascript')
  elif url=='https://amistad-fixture.test/':r.fulfill(body=html.read_bytes(),content_type='text/html')
  elif url.endswith('.mjs') or '.mjs?' in url:r.fulfill(body='export {};',content_type='application/javascript')
  else:r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto("https://amistad-fixture.test/")
 page.wait_for_function("typeof goTab==='function' && typeof me!=='undefined' && me && me.id")
 # 0. Inicio avisa de la solicitud pendiente y lleva a ella
 page.evaluate("goTab('feed')")
 hint=page.locator('[data-home-friend-requests]');hint.wait_for(timeout=10000)
 assert hint.inner_text()=="👋 Tienes 1 solicitud de amistad",hint.inner_text();inside(page,hint,w)
 if environ.get('GYSTE_SHOTS'):page.screenshot(path=f"{environ['GYSTE_SHOTS']}/amistad-inicio-{w}.png")
 hint.click();page.wait_for_function("tab==='explore'")
 page.wait_for_function("(()=>{const r=document.getElementById('friend-requests-panel').getBoundingClientRect();return !document.getElementById('friend-requests-panel').hidden&&r.top>=0&&r.top<innerHeight})()")
 # 1. Explorar: la solicitud recibida aparece arriba con «Aceptar solicitud»
 panel=page.locator('#friend-requests-panel');panel.wait_for(state='visible',timeout=8000)
 assert "Prima que pide" in panel.inner_text() and "1 persona quiere ser tu amiga" in panel.inner_text(),panel.inner_text()
 acc=panel.get_by_role('button',name='✅ Aceptar solicitud');inside(page,acc,w)
 if environ.get('GYSTE_SHOTS'):panel.scroll_into_view_if_needed();page.screenshot(path=f"{environ['GYSTE_SHOTS']}/amistad-solicitud-{w}.png")
 # la lista general muestra los cuatro estados
 people=page.locator('#people-results, #explore-people, .explore-person')
 txt=page.locator('body').inner_text()
 assert "🤝 Amigos" in txt and "👋 Solicitud de amistad" in txt,txt[:400]
 acc.click()
 page.wait_for_function("qa.writes.some(x=>x[0]==='insert'&&x[1]==='cccccccc-cccc-4ccc-8ccc-cccccccccccc')")
 page.wait_for_function("document.getElementById('friend-requests-panel').hidden")
 # 2. Enviar y cancelar una solicitud a una persona nueva
 card=page.locator('.explore-person',has_text='Persona nueva').first
 send=card.get_by_role('button',name='👋 Solicitud de amistad');inside(page,send,w);send.click()
 card.get_by_role('button',name='⏳ Solicitud enviada').wait_for()
 page.once('dialog',lambda d:d.accept());card.get_by_role('button',name='⏳ Solicitud enviada').click()
 card.get_by_role('button',name='👋 Solicitud de amistad').wait_for()
 assert page.evaluate("qa.writes.filter(x=>x[1]==='dddddddd-dddd-4ddd-8ddd-dddddddddddd').map(x=>x[0]).join()")=="insert,delete"
 # 3. Romperlo: pulsar «Amigos» y decir «Cancelar» no borra la amistad
 fc=page.locator('.explore-person',has_text='Hija amiga').first
 page.once('dialog',lambda d:d.dismiss());fc.get_by_role('button',name='🤝 Amigos').click();page.wait_for_timeout(400)
 assert not page.evaluate("qa.writes.some(x=>x[0]==='delete'&&x[1]==='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')")
 fc.get_by_role('button',name='🤝 Amigos').wait_for()
 # 4. Perfil de la amiga muestra «Amigos»
 page.evaluate("openMemberProfile('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')")
 page.locator('.profile-section [data-follow]').wait_for(timeout=8000)
 assert page.locator('.profile-section [data-follow]').inner_text()=="🤝 Amigos"
 assert not errs,errs
 page.close()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'),args=['--no-sandbox','--disable-dev-shm-usage'])
 for w in (360,390):run(browser,w);print(f"amistad {w}px: OK",flush=True)
 browser.close()
print("Alcance: Chromium con datos sintéticos; no sustituye una prueba en un Android real.")
