"""r181 · Chat: los mensajes que enviaste a una cuenta ya eliminada se conservan como «Usuario eliminado»
(solo lectura). Chromium real a 360/390 px con datos ficticios; no contacta con Supabase."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]+r'''
(()=>{const cc=window.supabase.createClient;window.supabase.createClient=(...a)=>{const c=cc(...a);const rpc=c.rpc;const from=c.from.bind(c);
 qa.deletedQuery=null;
 c.rpc=async(n,args)=>n==="gyste_chat_inbox_v1"?{data:[
  {peer_id:second,content:"Hola, ¿quedamos?",created_at:new Date().toISOString(),unread_count:1},
  {peer_id:null,content:"Te dejo mi último mensaje <b>no html</b>",created_at:new Date().toISOString(),unread_count:0}],error:null}:rpc(n,args);
 c.from=(t)=>{const q=from(t);if(t!=="gyste_messages")return q;const f={};
  q.is=(k,v)=>{f[k]=v;return q;};
  q.eq=(k,v)=>{f[k]=v;return q;};
  q.then=async(res)=>{if("recipient_id" in f&&f.recipient_id===null)qa.deletedQuery={...f};return res({data:f.recipient_id===null&&!("read_at" in f)?[{id:"m1",content:"Mensaje 1 <img src=x onerror=alert(1)>",created_at:new Date().toISOString()},{id:"m2",content:"Mensaje 2 muy largo "+"palabra".repeat(40),created_at:new Date().toISOString()}]:[],error:null,count:0});};
  return q;};
 return c;};})();'''
types={'.mjs':'application/javascript'}
def run(browser,width):
 ctx=browser.new_context(viewport={"width":width,"height":800},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)));dialogs=[];page.on("dialog",lambda d:(dialogs.append(d.message),d.dismiss()))
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url=='https://chat-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and f.parent==repo:return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://chat-fixture.test/')
 page.locator('.mobile-nav [data-tab=messages]').first.wait_for(timeout=15000)
 page.locator('.mobile-nav [data-tab=messages]').first.click()
 page.get_by_role('heading',name='Gyste Chat',exact=True).wait_for(timeout=10000)
 row=page.locator('[data-chat-deleted-peer]');row.wait_for(timeout=5000)
 assert 'Usuario eliminado' in row.inner_text()
 assert '<b>' in row.inner_text(),"el texto se muestra como texto, no como HTML"
 assert page.locator('.chat-contact').count()==2,"la conversación normal sigue ahí"
 btn=row.locator('[data-openchat-deleted]');bb=btn.bounding_box();assert bb["x"]+bb["width"]<=width+.5 and bb["height"]>=24,bb
 btn.click();view=page.locator('[data-chat-deleted-view]');view.wait_for(timeout=5000)
 assert 'no se pueden enviar respuestas' in view.inner_text()
 assert view.locator('textarea,input[type=text],[contenteditable=true]').count()==0,"solo lectura"
 assert page.evaluate("qa.deletedQuery")=={"sender_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","recipient_id":None},page.evaluate("qa.deletedQuery")
 assert view.locator('img').count()==0 and not dialogs,"sin inyección de HTML"
 assert page.evaluate("document.documentElement.scrollWidth")<=width,"desborda"
 if environ.get("GYSTE_SHOTS"):page.screenshot(path=f"{environ['GYSTE_SHOTS']}/chat-eliminado-{width}.png")
 page.click('#chat-deleted-back');page.get_by_role('heading',name='Gyste Chat',exact=True).wait_for(timeout=5000)
 assert not errs,errs;ctx.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE"),args=["--no-sandbox"])
 for w in (360,390):run(b,w);print(f"chat usuario eliminado {w}px: OK",flush=True)
 b.close()
print("Alcance: Chromium con datos ficticios; no sustituye la prueba real.")
