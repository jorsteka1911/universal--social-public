"""r179: avisos de red social (Ver publicación, preferencias, menciones @), Chromium 360/390 px.
Solo datos sintéticos: no contacta con Supabase ni con usuarios reales."""
from pathlib import Path
from os import environ
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=Path(environ.get("GYSTE_INDEX", root / "index.html"))
menciones=(root/"gyste-menciones-v01.mjs").read_bytes()
stub=r'''
const uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",friend="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",asker="cccccccc-cccc-4ccc-8ccc-cccccccccccc",post="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const user={id:uid,email:"fixture@example.invalid"};
const people=[{user_id:uid,display_name:"Yo",username:"yo_mismo"},{user_id:friend,display_name:"Katherine Hija",username:"kathy_cuba"},{user_id:asker,display_name:"Prima Ana",username:"prima_ana"}];
const now=new Date().toISOString();
window.qa={prefs:null,upserts:[],failNextUpsert:false,postReads:[],
 notices:[{id:"f0000000-0000-4000-8000-000000000001",user_id:uid,actor_id:friend,kind:"mention",post_id:post,message:"te mencionó en una publicación",is_read:false,created_at:now,message_id:null},
  {id:"f0000000-0000-4000-8000-000000000002",user_id:uid,actor_id:asker,kind:"follow",post_id:null,message:"te envió una solicitud de amistad",is_read:false,created_at:now,message_id:null},
  {id:"f0000000-0000-4000-8000-000000000003",user_id:uid,actor_id:friend,kind:"post",post_id:"no-es-uuid",message:"publicó algo nuevo",is_read:true,created_at:now,message_id:null}]};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:{user,access_token:"fixture"}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 from(table){const q={filters:{}};
  for(const name of ["neq","ilike","gt","lt","filter","contains","is","range","order","limit","abortSignal","not","textSearch","or"])q[name]=()=>q;
  q.select=()=>q;q.in=(k,rows)=>{q.infilter=[k,rows];return q};q.eq=(k,v)=>{q.filters[k]=v;return q;};
  q.update=(d)=>{q.upd=d;return q;};q.upsert=(d)=>{q.ups=d;return q;};q.insert=(d)=>{q.wrote=d;return q;};q.maybeSingle=q.single=()=>{q.one=true;return q;};
  q.then=async(resolve)=>{let data=[];
   if(table==="gyste_follows")data=[{follower_id:uid,followed_id:friend},{follower_id:friend,followed_id:uid},{follower_id:asker,followed_id:uid}].filter(x=>(!q.filters.follower_id||q.filters.follower_id===x.follower_id)&&(!q.filters.followed_id||q.filters.followed_id===x.followed_id));
   else if(table==="gyste_profiles")data=people.filter(x=>(!q.filters.user_id||q.filters.user_id===x.user_id)&&(!q.infilter||q.infilter[1].includes(x[q.infilter[0]])));
   else if(table==="gyste_notifications"){if(q.upd){const ids=q.infilter?q.infilter[1]:[];qa.notices.forEach(n=>{if(ids.includes(n.id))n.is_read=true});return resolve({data:ids.map(id=>({id})),error:null});}data=qa.notices.filter(n=>(!q.filters.id||n.id===q.filters.id)&&(!q.filters.user_id||n.user_id===q.filters.user_id));}
   else if(table==="gyste_notice_prefs"){
    if(q.ups){if(qa.failNextUpsert){qa.failNextUpsert=false;return resolve({data:null,error:{message:"offline"}});}qa.upserts.push(q.ups);qa.prefs=q.ups;return resolve({data:null,error:null});}
    return resolve({data:qa.prefs,error:null});}
   else if(table==="posts"){if(q.filters.id){qa.postReads.push(q.filters.id);data=q.filters.id===post?[{id:post,content:"Foto de la playa con @yo_mismo",user_id:friend,likes:0,created_at:now,media_url:null,media_type:null,media_path:null,repost_of:null,audience:"friends"}]:[];}}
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
  elif url=='https://avisos-fixture.test/':r.fulfill(body=html.read_bytes(),content_type='text/html')
  elif 'gyste-menciones-v01.mjs' in url:r.fulfill(body=menciones,content_type='application/javascript')
  elif url.endswith('.mjs') or '.mjs?' in url:r.fulfill(body='export {};',content_type='application/javascript')
  else:r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto("https://avisos-fixture.test/")
 page.wait_for_function("typeof goTab==='function' && typeof me!=='undefined' && me && me.id")
 page.evaluate("goTab('notifications')")
 page.locator('#notice-list .notice-item').first.wait_for(timeout=10000)
 # 1. Lista: icono por tipo, «Ver publicación» solo con publicación válida, «Ver perfil y responder» en solicitudes
 items=page.locator('#notice-list .notice-item')
 assert items.count()==3
 assert items.nth(0).locator('[data-notice-post]').count()==1
 assert items.nth(1).get_by_role('button',name='Ver perfil y responder').count()==1
 assert items.nth(2).locator('[data-notice-post]').count()==0, "un post_id inválido no debe dar botón"
 vp=items.nth(0).get_by_role('button',name='Ver publicación');inside(page,vp,w)
 assert vp.bounding_box()['height']>=40
 # 2. Preferencias: carga, guarda, y si falla vuelve atrás
 prefs=page.locator('#notice-prefs');prefs.wait_for()
 page.wait_for_function("!document.querySelector('[data-notice-pref=post]').disabled")
 box=prefs.locator('[data-notice-pref=post]');assert box.is_checked()
 row=prefs.locator('.gyste-pref-row').nth(2);inside(page,row,w);assert row.bounding_box()['height']>=44
 if environ.get('GYSTE_SHOTS'):prefs.scroll_into_view_if_needed();page.screenshot(path=f"{environ['GYSTE_SHOTS']}/avisos-preferencias-{w}.png")
 box.click();page.wait_for_function("qa.upserts.length===1")
 assert page.evaluate("qa.upserts[0].post===false && qa.upserts[0].friend===true && qa.upserts[0].user_id==='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'")
 page.wait_for_function("document.getElementById('notice-prefs-status').textContent.startsWith('Guardado')")
 # Romper 1: sin Internet al guardar → la casilla vuelve a su estado y se avisa
 page.evaluate("qa.failNextUpsert=true");mbox=prefs.locator('[data-notice-pref=mention]');mbox.click()
 page.wait_for_function("document.getElementById('notice-prefs-status').textContent.startsWith('No se pudo guardar')")
 assert mbox.is_checked() and page.evaluate("qa.upserts.length")==1
 # 3. Ver publicación abre esa publicación y marca el aviso leído
 vp.click();page.wait_for_function("tab==='feed' && sharedPostId==='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'")
 page.wait_for_function("qa.notices[0].is_read===true")
 page.locator('text=Foto de la playa').first.wait_for(timeout=10000)
 # 4. Menciones: @kat sugiere a Katherine y escribe @kathy_cuba
 page.evaluate("sharedPostId=null;goTab('feed')")
 ta=page.locator('#posttext')
 if not ta.is_visible():
  page.evaluate("typeof revealPostComposer==='function'&&revealPostComposer()")
 ta.wait_for(state='visible',timeout=10000)
 ta.click();ta.type("Hola @kat")
 pick=page.locator('.gyste-mention-box [data-mention-pick="kathy_cuba"]');pick.wait_for(timeout=8000)
 inside(page,page.locator('.gyste-mention-box'),w);assert pick.bounding_box()['height']>=44
 if environ.get('GYSTE_SHOTS'):page.screenshot(path=f"{environ['GYSTE_SHOTS']}/avisos-mencion-{w}.png")
 pick.click()
 assert ta.input_value()=="Hola @kathy_cuba ",ta.input_value()
 assert page.locator('.gyste-mention-box').count()==0
 # Romper 2: un correo no abre sugerencias y alguien que no conoces no aparece
 ta.fill("");ta.type("escribe a jorge@kat");page.wait_for_timeout(400)
 assert page.locator('.gyste-mention-box').count()==0
 ta.type(" @zzz");page.wait_for_timeout(400)
 assert page.locator('.gyste-mention-box').count()==0
 assert not errs,errs
 page.close()
def cold(browser,w,query,expect):
 page=browser.new_page(viewport={"width":w,"height":760},is_mobile=True,has_touch=True,service_workers='block');errs=[]
 page.on("pageerror",lambda e: errs.append(str(e)))
 def route(r):
  url=r.request.url
  if 'supabase-js' in url:r.fulfill(body=stub,content_type='application/javascript')
  elif url.startswith('https://avisos-fixture.test/?') or url=='https://avisos-fixture.test/':r.fulfill(body=html.read_bytes(),content_type='text/html')
  elif 'gyste-menciones-v01.mjs' in url:r.fulfill(body=menciones,content_type='application/javascript')
  elif url.endswith('.mjs') or '.mjs?' in url:r.fulfill(body='export {};',content_type='application/javascript')
  else:r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto("https://avisos-fixture.test/"+query)
 page.wait_for_function("typeof goTab==='function' && typeof me!=='undefined' && me && me.id")
 page.wait_for_function(expect,timeout=10000)
 assert "abrir=" not in page.url, page.url
 page.wait_for_timeout(300);assert not errs,errs
 return page
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'),args=['--no-sandbox','--disable-dev-shm-usage'])
 for w in (360,390):run(browser,w);print(f"avisos r179 {w}px: OK",flush=True)
 # r180: tocar el aviso del teléfono con GYSTE cerrada abre directamente la publicación
 pg=cold(browser,360,"?abrir=f0000000-0000-4000-8000-000000000001","tab==='feed' && sharedPostId==='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' && qa.notices[0].is_read===true");pg.close()
 # solicitud de amistad → perfil de quien la envía
 pg=cold(browser,390,"?abrir=f0000000-0000-4000-8000-000000000002","document.querySelector('.profile-section')!==null");pg.close()
 # Romper 3: un aviso que no es tuyo / no existe → lista de avisos, nunca otra cosa
 pg=cold(browser,360,"?abrir=99999999-9999-4999-8999-999999999999","tab==='notifications' && sharedPostId===null");pg.close()
 # Romper 4: basura en el enlace → se ignora y se borra del enlace
 pg=cold(browser,360,"?abrir=%27%3E%3Cscript%3Ealert(1)%3C/script%3E","tab!=='notifications' || true");pg.close()
 # con GYSTE abierta: el service worker manda el id y la app abre la publicación
 pg=cold(browser,390,"","tab==='feed'")
 pg.evaluate("navigator.serviceWorker||null")
 pg.evaluate("gysteOpenNoticeById(me.id,'f0000000-0000-4000-8000-000000000001')")
 pg.wait_for_function("sharedPostId==='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'");pg.close()
 print("avisos r180 abrir desde el teléfono: OK",flush=True)
 browser.close()
print("Alcance: Chromium con datos sintéticos; no sustituye una prueba en un Android real.")
