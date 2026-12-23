"""r222: Inicio ofrece activar los avisos solo si este teléfono no los tiene. Backend intercepted; nothing is subscribed."""
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
root=Path(os.environ.get("GYSTE_ROOT",Path(__file__).resolve().parents[1])).resolve()
src=Path(__file__).with_name('foreground-calls-browser.py').read_text()
ns={"__file__":str(Path(__file__).with_name('foreground-calls-browser.py'))}
exec(src.split("which=sys.argv",1)[0],ns)  # builds the same intercepted backend stub
stub=ns["stub"];uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";second="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
def setup(permission,subscribed):
 return '''(()=>{
 Object.defineProperty(Notification,"permission",{configurable:true,get:()=>%r});
 const reg={pushManager:{getSubscription:async()=>(%s?{endpoint:"https://fcm.googleapis.com/x"}:null)},getNotifications:async()=>[]};
 Object.defineProperty(navigator.serviceWorker,"getRegistration",{configurable:true,value:async()=>reg});
 if(%s){const r=indexedDB.open("gyste-push-device-v2",1);r.onupgradeneeded=()=>r.result.createObjectStore("settings");
  r.onsuccess=()=>{const t=r.result.transaction("settings","readwrite");t.objectStore("settings").put({uid:%r,deviceId:"dddddddd-dddd-4ddd-8ddd-dddddddddddd",preview:false},"active");};}
})();'''%(permission,"true" if subscribed else "false","true" if subscribed else "false",uid)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('GYSTE_CHROMIUM_EXE'),args=['--no-sandbox','--disable-dev-shm-usage'])
 for sc,permission,subscribed in [('offer','default',False),('subscribed','granted',True),('granted-no-sub','granted',False),('denied','denied',False),('snooze','default',False)]:
  ctx=b.new_context(viewport={"width":390,"height":780},is_mobile=True,has_touch=True,service_workers='block')
  page=ctx.new_page();errs=[];page.on('pageerror',lambda e: errs.append(str(e)))
  page.add_init_script(setup(permission,subscribed))
  def route(r):
   url=r.request.url
   if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
   if urlparse(url).path=='/' and url.startswith('https://ring-fixture.test/'):return r.fulfill(body=(root/'index.html').read_bytes(),content_type='text/html')
   f=(root/urlparse(url).path.lstrip('/')).resolve()
   if f.parent==root and f.suffix=='.mjs' and f.exists():return r.fulfill(body=f.read_bytes(),content_type='application/javascript')
   return r.fulfill(body='',content_type='application/javascript')
  page.route('**/*',route)
  page.goto('https://ring-fixture.test/')
  page.locator('#gyste-avisos-slot').wait_for(state='attached',timeout=10000);page.wait_for_timeout(900)
  card=page.locator('.gyste-push-card')
  if sc=='subscribed':assert card.count()==0,"con avisos activos no se muestra"
  elif sc=='denied':card.wait_for();assert 'Permitir' in card.inner_text() and page.locator('#push-phone-on').count()==0
  else:
   card.wait_for();assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
   if sc=='offer':
    if os.environ.get('GYSTE_SHOTS'):page.screenshot(path=os.environ['GYSTE_SHOTS']+'/avisos.png')
    page.evaluate("()=>{window.__asked=0;Notification.requestPermission=async()=>{window.__asked++;return 'denied'}}")
    page.locator('#push-phone-on').click();page.wait_for_function("window.__asked===1");page.wait_for_function("document.getElementById('push-phone-status').textContent.includes('No se pudo activar')")
   if sc=='snooze':
    page.locator('#gyste-push-later').click();assert card.count()==0
    page.goto('https://ring-fixture.test/');page.locator('#gyste-avisos-slot').wait_for(state='attached');page.wait_for_timeout(900);assert card.count()==0
  assert not errs,errs
  print(sc,"PASS",flush=True);ctx.close()
 b.close()
