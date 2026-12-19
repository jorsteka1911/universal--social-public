"""r170 · Primeros pasos in real Chromium with the real modules: new member sees «Empieza en 1
minuto», picks topics, «Listo» only after 3, topics saved only on this phone as «Me interesa»,
never shown again; «Saltar por ahora» works; can reopen from «Tu algoritmo»; members who
already follow people and are not new do not see it. 360/390/1280 px. GYSTE_SHOTS=dir optional."""
from os import environ
from pathlib import Path
src=Path(__file__).with_name('para-ti-browser.py').read_text()
exec(src.split("def check(",1)[0])
shots=environ.get("GYSTE_SHOTS")
def check(b,root,width):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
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
 tabs.first.locator('[data-filter=all]').click();page.locator('#feed article.post').first.wait_for(timeout=10000)
 # 1 · not new and already following someone → no card
 page.wait_for_timeout(800);assert page.locator('.gyste-primeros').count()==0,"not shown to existing members who follow people"
 # 2 · new member → card appears
 page.evaluate('localStorage.setItem("gyste-welcome-pending-v1:%s","1")'%UID);page.reload()
 card=page.locator('.gyste-primeros');card.wait_for(timeout=10000)
 page.wait_for_function('!document.querySelector(".gyste-primeros").innerText.includes("Buscando")',timeout=10000)
 done=card.locator('[data-gp-done]');assert done.is_disabled()
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"no sideways scroll"
 if shots and width in (360,390):card.scroll_into_view_if_needed();page.screenshot(path=f"{shots}/r170-card-{width}.png")
 # break it: tap the same topic many times quickly → no double counting
 for _ in range(7):page.locator('[data-gp-topic=cocina]').click()
 assert page.locator('[data-gp-topic=cocina]').get_attribute('aria-pressed')=='true'
 assert '1 de 3' in card.inner_text()
 page.locator('[data-gp-topic=arte]').click();assert done.is_disabled()
 page.locator('[data-gp-topic=deporte]').click()
 assert '3 de 3' in card.inner_text() and not done.is_disabled()
 # chip size good for a finger
 h=page.locator('[data-gp-topic=arte]').bounding_box()['height'];assert h>=44,h
 done.click()
 page.wait_for_function('localStorage.getItem("gyste-primeros-pasos-v1:%s")==="done"'%UID,timeout=5000)
 page.wait_for_function('(JSON.parse(localStorage.getItem("gyste-tu-algoritmo-v1:%s")||"{}").yes||{}).words?.receta>0'%UID,timeout=5000)
 t=page.evaluate('JSON.parse(localStorage.getItem("gyste-tu-algoritmo-v1:%s"))'%UID)
 assert {'calistenia','mosaico','receta'}<=set(t['yes']['words']),t
 page.wait_for_timeout(500);assert page.locator('.gyste-primeros').count()==0
 # 3 · never again by itself, even if still marked as new
 page.reload();tabs.first.wait_for(timeout=10000);page.locator('#feed article.post').first.wait_for(timeout=10000);page.wait_for_timeout(800)
 assert page.locator('.gyste-primeros').count()==0
 # 4 · reopen from Tu algoritmo, then «Saltar por ahora»
 page.locator('#gyste-taste summary').click();page.locator('#gyste-primeros-open').click()
 card.wait_for(timeout=10000);card.locator('[data-gp-skip]').click()
 page.wait_for_function('!document.querySelector(".gyste-primeros")',timeout=5000)
 assert page.evaluate('localStorage.getItem("gyste-primeros-pasos-v1:%s")'%UID)=='skip'
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with TemporaryDirectory() as d, sync_playwright() as p:
 root=Path(d)
 sh(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=15","-t","4","-c:v","libvpx","-deadline","realtime","-y",str(root/"sample.webm")],check=True)
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (360,390,1280):check(b,root,w)
 finally:b.close()
