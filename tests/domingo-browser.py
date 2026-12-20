"""r185 · Resumen del domingo en Chromium real (360 y 390 px), con el servidor falso de Rachas y el reloj fijado:
el domingo aparece arriba de Mi Círculo; «Ya lo vi» lo guarda solo en el teléfono; un miércoles no aparece.
Incluye 2 pruebas para romperlo. GYSTE_CHROMIUM_EXE opcional."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve()
base=(here.with_name('rachas-browser.py')).read_text().split("def check(",1)[0]
g={"__file__":str(here.with_name('rachas-browser.py'))};exec(base,g)
stub,repo,types=g['stub'],g['repo'],g['types']
# Reacciones (contador «likes»), una tercera persona mutua que no ha publicado, y fallo simulado de publicaciones.
assert ',[third,0]].forEach' in stub;stub=stub.replace(',[third,0]].forEach','].forEach',1)
old='content:"Racha "+i,likes:0'
assert old in stub;stub=stub.replace(old,'content:"Racha "+i,likes:i')
old='...(localStorage.getItem("qa-mutual")?[{follower_id:second,followed_id:uid}]:[])'
assert old in stub;stub=stub.replace(old,old+',...(localStorage.getItem("qa-third")?[{follower_id:uid,followed_id:third},{follower_id:third,followed_id:uid}]:[])')
stub=stub.replace('q.select=(fields,opt)=>{q.head=','q.select=(fields,opt)=>{q.cols=fields;q.head=',1)
stub=stub.replace('data=entries.filter(x=>','data=entries.filter(x=>!(localStorage.getItem("qa-no-mine")&&q.cols==="id,user_id,media_type,created_at,likes"&&x.user_id===uid)&&',1)
old='if(table==="posts"){'
assert old in stub;stub=stub.replace(old,'if(table==="posts"&&localStorage.getItem("qa-fail-posts")&&q.filters.id===undefined&&q.infilter&&q.infilter[0]==="user_id"&&q.cols==="id,user_id,media_type,created_at,likes"){qa.domingoFail=(qa.domingoFail||0)+1;return resolve({data:null,error:{message:"falló"}});}'+old)
from datetime import datetime
SECOND="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
def open_page(b,width,when,extra=''):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=True,has_touch=True,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 page.clock.set_system_time(when)
 page.add_init_script('localStorage.setItem("qa-mutual","1");localStorage.setItem("qa-third","1");'+extra)
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.split('?')[0]=='https://rachas-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and f.parent==repo:return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://rachas-fixture.test/')
 tabs=page.locator('.home-tabs');tabs.first.wait_for(timeout=10000)
 page.locator('#feed article.post').first.wait_for(timeout=10000)
 return ctx,page,errs,tabs
def check(b,width):
 ctx,page,errs,tabs=open_page(b,width,datetime(2026,12,20,10,0))
 assert page.locator('#gyste-domingo-slot').count()==0,"no sale en Para ti"
 # r188: «Mi Círculo» se ve nada más abrir Inicio (arriba del todo, sin bajar)
 top=page.evaluate('document.querySelector(".home-tabs [data-filter=circle]").getBoundingClientRect().top')
 assert 0<=top<200,f"Mi Círculo a {top}px"
 tabs.first.locator('[data-filter=circle]').click()
 card=page.locator('#gyste-domingo-slot:not([hidden])');card.wait_for(timeout=10000)
 txt=card.inner_text()
 assert 'Tu domingo en GYSTE' in txt and 'momento' in txt and 'Tu semana' in txt,txt
 assert card.locator(f'[data-person="{SECOND}"]').count()==1,"la persona del círculo que publicó"
 # arriba, antes de las rachas
 assert page.evaluate('(()=>{const d=document.getElementById("gyste-domingo-slot"),r=document.getElementById("gyste-rachas-slot");return !!r&&!!(d.compareDocumentPosition(r)&Node.DOCUMENT_POSITION_FOLLOWING)})()')
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"sin desplazamiento lateral"
 hs=page.evaluate('[...document.querySelectorAll("#gyste-domingo-slot button")].map(b=>b.getBoundingClientRect().height)')
 assert hs and all(h>=44 for h in hs),hs
 if environ.get("GYSTE_SHOTS"):card.scroll_into_view_if_needed();page.screenshot(path=environ["GYSTE_SHOTS"]+f"/domingo-{width}.png",full_page=False)
 THIRD="cccccccc-cccc-4ccc-8ccc-cccccccccccc"
 assert 'El momento más querido' in txt and '5 reacciones' in txt,txt
 assert 'Compartiste 3 momentos y recibiste 6 reacciones' in txt,txt
 assert card.locator(f'[data-quiet="{THIRD}"]').count()==1,"persona mutua sin publicar"
 # botón conversar
 card.locator(f'[data-quiet="{THIRD}"] button').click()
 page.wait_for_function('typeof chatUser!=="undefined"&&chatUser==="%s"'%THIRD,timeout=10000)
 page.evaluate('goTab("feed",null,true)');tabs.first.wait_for(timeout=10000)
 tabs.first.locator('[data-filter=circle]').click();card.wait_for(timeout=10000)
 # botón abrir publicación
 card.locator('button:has-text("Ver el momento")').click()
 page.wait_for_function('typeof sharedPostId!=="undefined"&&sharedPostId==="racha-5"',timeout=10000)
 page.locator('#feed article.post').first.wait_for(timeout=10000)
 page.evaluate('goTab("feed",null,true)');tabs.first.wait_for(timeout=10000)
 page.locator('.home-tabs [data-filter=circle]').first.click();card.wait_for(timeout=10000)
 # [romper] pulsar «Ya lo vi» dos veces: se oculta, se guarda la semana y no vuelve al volver a Mi Círculo
 close=page.locator('.gyste-domingo-close');close.click()
 if close.count():close.click(timeout=1000)
 page.wait_for_function('document.getElementById("gyste-domingo-slot").hidden',timeout=5000)
 assert page.evaluate('Object.keys(localStorage).filter(k=>k.startsWith("gyste-domingo-visto:")).map(k=>localStorage.getItem(k))')==["2026-12-20"]
 tabs.first.locator('[data-filter=all]').click();page.locator('#feed article.post').first.wait_for(timeout=10000)
 tabs.first.locator('[data-filter=circle]').click();page.locator('#gyste-rachas-slot').wait_for(timeout=10000)
 page.wait_for_timeout(800)
 assert page.locator('#gyste-domingo-slot:not([hidden])').count()==0,"ya visto esta semana"
 assert page.evaluate('qa.postWrites||0')==0,"no escribe nada"
 assert not errs,errs
 ctx.close()
 # «No quiero el resumen» lo apaga; Apariencia y datos lo vuelve a encender
 ctx,page,errs,tabs=open_page(b,width,datetime(2026,12,21,9,0))
 tabs.first.locator('[data-filter=circle]').click()
 card=page.locator('#gyste-domingo-slot:not([hidden])');card.wait_for(timeout=10000)
 assert page.locator('.gyste-domingo-close').count()==1
 page.locator('.gyste-domingo-off').click()
 page.wait_for_function('document.getElementById("gyste-domingo-slot").hidden',timeout=5000)
 page.evaluate('goTab("appearance",null,true)')
 t=page.locator('#gyste-domingo-toggle');t.wait_for(timeout=10000)
 assert not t.is_checked();h=page.evaluate('document.querySelector("#gyste-domingo-setting label").getBoundingClientRect().height');assert h>=44,h
 t.check();page.wait_for_function('document.getElementById("gyste-domingo-toggle-status").textContent.includes("Activado")',timeout=5000)
 page.evaluate('goTab("feed",null,true)');tabs.first.wait_for(timeout=10000);tabs.first.locator('[data-filter=circle]').click()
 page.locator('#gyste-domingo-slot:not([hidden])').wait_for(timeout=10000)
 # botón publicar: «Cuéntales cómo estás» solo sale si no publicaste; aquí sí publicaste, así que no está
 assert page.locator('#gyste-domingo-slot button:has-text("Cuéntales")').count()==0
 assert not errs,errs
 ctx.close()
 # botón publicar: si no compartiste nada, «Cuéntales cómo estás» abre el editor
 ctx,page,errs,tabs=open_page(b,width,datetime(2026,12,20,18,0),'localStorage.setItem("qa-no-mine","1");')
 tabs.first.locator('[data-filter=circle]').click()
 card=page.locator('#gyste-domingo-slot:not([hidden])');card.wait_for(timeout=10000)
 assert 'Esta semana no has compartido nada' in card.inner_text()
 card.locator('button:has-text("Cuéntales cómo estás")').click()
 page.wait_for_function('(()=>{const c=document.getElementById("composer");return c&&!c.hidden})()',timeout=5000)
 assert page.evaluate('qa.postWrites||0')==0,"abre el editor, no publica solo"
 assert not errs,errs
 ctx.close()
 # [romper] si falla la consulta de publicaciones no aparecen cifras
 ctx,page,errs,tabs=open_page(b,width,datetime(2026,12,20,10,0),'localStorage.setItem("qa-fail-posts","1");')
 tabs.first.locator('[data-filter=circle]').click();page.locator('#gyste-rachas-slot').wait_for(timeout=10000)
 page.wait_for_function('(qa.domingoFail||0)>0',timeout=10000);page.wait_for_timeout(500)
 assert page.locator('#gyste-domingo-slot:not([hidden])').count()==0,"sin cifras inventadas"
 assert not errs,errs
 ctx.close()
 # [romper] un miércoles no aparece aunque haya publicaciones
 ctx,page,errs,tabs=open_page(b,width,datetime(2026,12,16,10,0))
 tabs.first.locator('[data-filter=circle]').click();page.locator('#gyste-rachas-slot').wait_for(timeout=10000)
 page.wait_for_timeout(800)
 assert page.locator('#gyste-domingo-slot:not([hidden])').count()==0,"miércoles: sin resumen"
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (360,390):check(b,w)
 finally:b.close()
