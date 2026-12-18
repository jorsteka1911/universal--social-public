"""Real Chromium: the chat offers phone alerts (ring with GYSTE closed) only when this
device lacks a live push subscription. Backend intercepted; nothing is subscribed."""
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
  page.goto('https://ring-fixture.test/?chat='+second)
  page.locator('[data-call-audio]').wait_for(timeout=10000);page.wait_for_timeout(800)
  hint=page.locator('.gyste-ring-hint')
  if sc=='subscribed':
   assert hint.count()==0,"no offer when this device already has a live subscription"
  elif sc=='denied':
   hint.wait_for();assert 'Ajustes' in hint.inner_text() and hint.get_by_role('button',name='Activar avisos').count()==0
  else:
   hint.wait_for();assert hint.count()==1
   box=hint.bounding_box();calls=page.locator('[data-call-audio]').bounding_box()
   assert box['y']>=calls['y']+calls['height']-1,"hint sits right below the call buttons"
   assert box['x']>=0 and box['x']+box['width']<=391,"fits the phone width"
   if sc=='offer':
    hint.get_by_role('button',name='Activar avisos').click()
    page.locator('#push-phone-on').wait_for(timeout=5000)
    assert page.evaluate("typeof Notification.requestPermission")=='function'
   if sc=='snooze':
    hint.get_by_role('button',name='Ahora no').click();assert hint.count()==0
    page.goto('https://ring-fixture.test/?chat='+second);page.locator('[data-call-audio]').wait_for(timeout=10000);page.wait_for_timeout(800)
    assert page.locator('.gyste-ring-hint').count()==0,"snoozed for this account"
    assert page.evaluate(f"Number(localStorage.getItem('gyste-ring-hint-snooze-v1:{uid}'))>Date.now()+6*864e5")
  assert page.locator('.gyste-ring-hint').count()<=1
  assert not errs,errs
  print(sc,"PASS",flush=True);ctx.close()
 b.close()
