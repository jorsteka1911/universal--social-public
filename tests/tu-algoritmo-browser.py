"""r169 · Tu algoritmo in real Chromium with the real modules: «Me interesa / No me interesa» in the
post menu (only on other people's posts), Deshacer, hidden post stays hidden after reload, strong
signals (guardar, ver vídeo) saved only on this phone, the «Tu algoritmo» panel lists and removes
people, «Empezar de cero» wipes it, Mi Círculo says it is ordered by date. 360/390/1280 px.
GYSTE_CHROMIUM_EXE optional; GYSTE_SHOTS=dir saves screenshots."""
from os import environ
from pathlib import Path
src=Path(__file__).with_name('para-ti-browser.py').read_text()
setup=src.split("def check(",1)[0]
exec(setup)  # same fixture/stub as para-ti-browser.py (posts txt-0..3 from second/third, videos from me)
THIRD="cccccccc-cccc-4ccc-8ccc-cccccccccccc"
shots=environ.get("GYSTE_SHOTS")
def check(b,root,width):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 page.on("dialog",lambda d:d.accept())
 sent=[];page.on("request",lambda r:sent.append(r.url) if r.method!="GET" else None)
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.endswith('sample.webm'):return r.fulfill(body=(root/'sample.webm').read_bytes(),content_type='video/webm')
  if url.split('?')[0]=='https://circle-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://circle-fixture.test/')
 tabs=page.locator('.home-tabs');tabs.first.wait_for(timeout=10000)
 key='gyste-tu-algoritmo-v1:'+UID
 taste=lambda:page.evaluate('JSON.parse(localStorage.getItem("%s")||"null")'%key)
 card=lambda i:page.locator('#feed article.post:has([data-comments="%s"])'%i)
 def open_menu(i,item):
  # El feed puede volver a dibujarse justo después de cargar (móvil lento): si el menú se cerró, se reabre.
  for _ in range(4):
   card(i).locator('.post-menu summary').click()
   it=card(i).locator(item)
   try:it.wait_for(state='visible',timeout=4000);return it
   except Exception:pass
  raise AssertionError('menu did not open: '+i)
 tabs.first.locator('[data-filter=all]').click()
 card('txt-1').wait_for(timeout=10000)
 # 1 · own posts have no interest buttons; other people's do
 own=page.locator('#feed article.post:has([data-comments="video-uno"])')
 if own.count():assert own.locator('[data-interest]').count()==0,"no «Me interesa» on my own post"
 assert card('txt-1').locator('[data-interest="0"]').count()==1
 # 2 · No me interesa → hidden + Deshacer
 open_menu('txt-1','[data-interest="0"]')
 if shots and width==390:page.screenshot(path=f"{shots}/r169-menu-{width}.png")
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"menu open: no sideways scroll"
 open_menu('txt-1','[data-interest="0"]').click()
 note=page.locator('.gyste-hidden-note');note.wait_for(timeout=5000)
 assert card('txt-1').is_hidden()
 page.wait_for_function('(JSON.parse(localStorage.getItem("%s")||"{}").no||{}).posts?.["txt-1"]>0'%key,timeout=5000)
 assert taste()['no']['authors'].get(THIRD),"author lowered"
 if shots and width==390:page.screenshot(path=f"{shots}/r169-oculta-{width}.png")
 note.locator('[data-interest-undo]').click()
 page.wait_for_function('!(JSON.parse(localStorage.getItem("%s")||"{}").no||{}).posts?.["txt-1"]'%key,timeout=5000)
 assert card('txt-1').is_visible() and page.locator('.gyste-hidden-note').count()==0
 # hide again and reload: stays hidden in Para ti
 open_menu('txt-1','[data-interest="0"]').click()
 page.wait_for_function('(JSON.parse(localStorage.getItem("%s")||"{}").no||{}).posts?.["txt-1"]>0'%key,timeout=5000)
 page.reload();tabs.first.wait_for(timeout=10000);card('txt-0').wait_for(timeout=10000)
 ids=page.eval_on_selector_all('#feed article.post [data-comments]','els=>els.map(e=>e.dataset.comments)')
 assert 'txt-1' not in ids,("hidden post stays hidden",ids)
 # 3 · Me interesa on the other post of the same person brings them back up, with a clear reason
 card('txt-3').wait_for(timeout=10000);open_menu('txt-3','[data-interest="1"]').click()
 page.wait_for_function('(JSON.parse(localStorage.getItem("%s")||"{}").yes||{}).authors?.["%s"]>0'%(key,THIRD),timeout=5000)
 assert THIRD not in taste()['no']['authors'],"Me interesa cancels No me interesa for that person"
 page.reload();tabs.first.wait_for(timeout=10000);card('txt-3').wait_for(timeout=10000)
 why=card('txt-3').locator('details:has(summary:text("¿Por qué veo esto?"))')
 if why.count():
  why.locator('summary').click();assert 'Me interesa' in why.inner_text(),why.inner_text()
 # 4 · strong signal: guardar
 card('txt-0').locator('[data-quick-save]').click()
 page.wait_for_function('(JSON.parse(localStorage.getItem("%s")||"{}").sig||{}).authors?.["%s"]>=2.5'%(key,SECOND),timeout=5000)
 # 5 · video watch time (real playback ≥ 3 s)
 v=page.locator('#feed article.post video').first
 if v.count():
  v.scroll_into_view_if_needed()
  # my own video never counts
  v.evaluate('el=>{el.muted=true;el.loop=true;return el.play()}');page.wait_for_timeout(3400);v.evaluate('el=>el.pause()')
  page.wait_for_timeout(400);assert UID not in ((taste() or {}).get('sig') or {}).get('authors',{}),"own posts are not signals"
  # someone else's video watched ≥ 3 s counts (same card, author switched in the page for the test)
  v.evaluate('(el,a)=>{el.closest("article.post").querySelector("[data-author-id]").dataset.authorId=a;return el.play()}',THIRD)
  page.wait_for_timeout(3400);v.evaluate('el=>el.pause()')
  page.wait_for_function('(JSON.parse(localStorage.getItem("%s")||"{}").sig||{}).authors?.["%s"]>0'%(key,THIRD),timeout=5000)
 # 6 · Tu algoritmo panel: lists, removes, Empezar de cero
 panel=page.locator('#gyste-taste');panel.locator('summary').click()
 page.locator('#gyste-taste-summary .gyste-taste-list li').first.wait_for(timeout=5000)
 txt=panel.inner_text();assert 'Personas' in txt and 'Temas' in txt,txt
 for i in ("gyste-feed-topic","gyste-feed-weight","gyste-feed-discovery","gyste-feed-apply","gyste-feed-clear"):assert page.locator('#'+i).count()==1,i
 if shots and width in (360,390):panel.scroll_into_view_if_needed();page.screenshot(path=f"{shots}/r169-panel-{width}.png")
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"panel: no sideways scroll"
 before=page.locator('#gyste-taste-summary [data-taste-forget]').count()
 page.locator('#gyste-taste-summary [data-taste-forget]').first.click()
 page.wait_for_function('document.querySelectorAll("#gyste-taste-summary [data-taste-forget]").length<%d'%before,timeout=5000)
 # hostile local data does not break the panel or Para ti
 page.evaluate('localStorage.setItem("%s",JSON.stringify({sig:{authors:{"<img src=x onerror=alert(1)>":9}},yes:"x",no:{posts:[1]}}))'%key)
 page.reload();tabs.first.wait_for(timeout=10000);card('txt-0').wait_for(timeout=10000)
 page.locator('#gyste-taste summary').click();page.locator('#gyste-taste-summary p').first.wait_for(timeout=5000)
 assert page.locator('#gyste-taste-summary img').count()==0
 page.locator('#gyste-taste-reset').click()
 page.wait_for_function('localStorage.getItem("%s")===null&&localStorage.getItem("gyste-para-ti-v1:%s")===null'%(key,UID),timeout=5000)
 # 7 · Mi Círculo: by date, no algorithm
 tabs=page.locator('.home-tabs');tabs.first.wait_for(timeout=10000)
 tabs.first.locator('[data-filter=circle]').click()
 page.wait_for_function('document.querySelector("main").innerText.includes("orden por fecha")',timeout=10000)
 # 8 · nothing about taste went to the network (only the save itself, which is a normal app write)
 assert not any('tu-algoritmo' in u or 'para-ti' in u for u in sent),sent
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with TemporaryDirectory() as d, sync_playwright() as p:
 root=Path(d)
 sh(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=15","-t","4","-c:v","libvpx","-deadline","realtime","-y",str(root/"sample.webm")],check=True)
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (360,390,1280):check(b,root,w)
 finally:b.close()
