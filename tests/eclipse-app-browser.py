"""r223: Eclipse como mensajero suelto: entrada, barra propia, abrir un chat, sin Inicio ni Reels. GYSTE normal no cambia."""
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
src=Path(__file__).with_name('foreground-calls-browser.py').read_text()
ns={"__file__":str(Path(__file__).with_name('foreground-calls-browser.py'))};exec(src.split("which=sys.argv",1)[0],ns);stub=ns["stub"]
second="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";shots=os.environ.get('GYSTE_SHOTS');T={'.mjs':'application/javascript','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'}
INBOX="()=>{const f=db.rpc?.bind(db);db.rpc=(n,a)=>n==='gyste_chat_inbox_v1'?Promise.resolve({data:[{peer_id:'%s',content:'¿Hablamos luego?',created_at:new Date().toISOString(),unread_count:2}],error:null}):f(n,a);return messagesView();}"%second
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('GYSTE_CHROMIUM_EXE'),args=['--no-sandbox','--disable-dev-shm-usage'])
 for w in (320,390,1280):
  ctx=b.new_context(viewport={"width":w,"height":800},service_workers='block');pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
  def route(r):
   u=urlparse(r.request.url)
   if 'supabase-js' in r.request.url:return r.fulfill(body=stub,content_type='application/javascript')
   f=(root/(u.path.lstrip('/') or 'index.html')).resolve()
   if u.hostname=='eclipse-fixture.test' and f.is_file() and root in f.parents:return r.fulfill(body=f.read_bytes(),content_type=T.get(f.suffix,'application/octet-stream'))
   return r.fulfill(body='',content_type='application/javascript')
  pg.route('**/*',route);B='https://eclipse-fixture.test'
  pg.goto(B+'/?app=eclipse');pg.locator('.chat-inbox').wait_for(timeout=10000);pg.evaluate(INBOX);pg.locator('.chat-contact-text').wait_for()
  nav=pg.locator('.mobile-nav' if w<900 else '.desktop-nav');t=nav.inner_text();assert 'Chats' in t and 'Personas' in t and 'Reels' not in t and 'Inicio' not in t and 'Crear' not in t,t
  assert 'ECLIPSE' in pg.locator('.brand-button').inner_text() and not pg.locator('#quick-menu-open').is_visible()
  assert not pg.locator('.chat-contact > [data-openchat]:not(.chat-contact-text)').is_visible()
  assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),w
  if shots:pg.screenshot(path=f'{shots}/eclipse-{w}.png')
  pg.locator('.chat-contact-text').click();pg.wait_for_function(f"chatUser==='{second}'");pg.locator('[data-call-audio]').wait_for(timeout=8000)
  if shots and w==390:pg.wait_for_timeout(500);pg.screenshot(path=f'{shots}/eclipse-chat.png')
  pg.evaluate("goTab('feed',null,true)");pg.wait_for_function("tab==='messages'")
  pg.evaluate("()=>{session=null;me=null;authView()}");a=pg.locator('.auth');assert 'GYSTE Eclipse' in a.inner_text() and not pg.locator('#guest-look').is_visible() and pg.locator('#login-form').is_visible()
  if shots and w==390:pg.screenshot(path=f'{shots}/eclipse-auth.png')
  pg.goto(B+'/eclipse.html');pg.evaluate("dispatchEvent(new Event('beforeinstallprompt'))");assert pg.locator('#install').is_visible() and pg.locator('#open').get_attribute('href')=='/?app=eclipse'
  assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),w
  if shots and w==390:pg.screenshot(path=f'{shots}/eclipse-land.png')
  pg.goto(B+'/');pg.locator('.mobile-nav').wait_for(state='attached');t=pg.locator('.mobile-nav').text_content();assert 'Reels' in t and 'Crear' in t and pg.locator('#gyste-eclipse-share').count()==0
  assert not errs,errs;print(w,'PASS',flush=True);ctx.close()
 b.close()
print('OK eclipse-app-browser')
