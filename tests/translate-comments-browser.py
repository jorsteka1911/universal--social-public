"""r151 · Traducir comentarios in real Chromium. The browser's built-in Translator and
LanguageDetector are SIMULATED here (headless Chromium has no on-device models): this checks
GYSTE's flow (button only when supported, same language, download step, progress, error,
toggle original), not real translation quality. GYSTE_CHROMIUM_EXE optional."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
FAKE=r'''
window.qaTr={lang:"en",conf:0.9,state:"available",fail:false,creates:0,translated:[]};
self.LanguageDetector={create:async()=>({detect:async t=>[{detectedLanguage:qaTr.lang,confidence:qaTr.conf}]})};
self.Translator={availability:async o=>qaTr.state,create:async o=>{qaTr.creates++;if(o.monitor){const ev=new EventTarget();o.monitor(ev);ev.dispatchEvent(Object.assign(new Event("downloadprogress"),{loaded:0.5}));}
 if(qaTr.fail)throw new Error("fixture");qaTr.state="available";return{translate:async t=>{qaTr.translated.push([o.sourceLanguage,o.targetLanguage,t]);return "[ES] "+t;}};}};
'''
def page_for(browser,init):
 ctx=browser.new_context(viewport={"width":390,"height":780},is_mobile=True,has_touch=True,locale="es-ES",service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 page.add_init_script(init)
 def route(r):
  url=r.request.url
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url=='https://translate-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=repo/urlparse(url).path.lstrip('/')
  if url.startswith('https://translate-fixture.test/') and f.suffix=='.mjs' and f.is_file():return r.fulfill(body=f.read_bytes(),content_type='application/javascript')
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://translate-fixture.test/')
 post=page.locator('#feed article.post',has=page.locator('[data-comments="video-dos"]'));post.wait_for(timeout=10000)
 post.locator('[data-comments="video-dos"]').click()
 com=post.locator('#list-video-dos .comment',has_text='Comentario 7').first;com.wait_for(timeout=8000)
 return ctx,page,com,errs
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  # 1. Browser without the built-in translator: no button, nothing breaks.
  ctx,page,com,errs=page_for(b,"delete self.Translator;delete self.LanguageDetector;")
  assert com.locator('[data-translate-comment]').count()==1 and not com.locator('[data-translate-comment]').is_visible()
  assert com.locator('[data-copy-comment]').is_visible() and not errs,errs;ctx.close();print("sin traductor PASS")
  # 2. Available: translates, shows a label, toggles original, second tap does not re-translate.
  ctx,page,com,errs=page_for(b,FAKE);btn=com.locator('[data-translate-comment]')
  assert btn.is_visible();btn.click()
  tr=com.locator('.comment-translation');tr.wait_for()
  assert '[ES] Comentario 7' in tr.inner_text() and 'Traducción automática' in tr.inner_text() and btn.inner_text()=='Ver original'
  assert page.evaluate('qaTr.translated')==[['en','es','Comentario 7']]
  btn.click();assert not tr.is_visible() and btn.inner_text()=='Ver traducción'
  btn.click();assert tr.is_visible() and page.evaluate('qaTr.translated.length')==1
  # translator for the pair is reused for another comment
  other=page.locator('#list-video-dos .comment',has_text='Comentario 8').first
  other.locator('[data-translate-comment]').click();other.locator('.comment-translation').wait_for()
  assert page.evaluate('qaTr.creates')==1
  # copy still copies the original text
  assert com.locator('.comment-text').inner_text()=='Comentario 7'
  # 3. Break it: same language and unknown language.
  page.evaluate('qaTr.lang="es"');c9=page.locator('#list-video-dos .comment',has_text='Comentario 9').first
  c9.locator('[data-translate-comment]').click();page.wait_for_function('[...document.querySelectorAll("[data-translate-comment]")].some(b=>b.textContent==="Ya está en tu idioma")')
  assert c9.locator('.comment-translation').count()==0
  page.evaluate('qaTr.lang="und"');c10=page.locator('#list-video-dos .comment',has_text='Comentario 10').first
  c10.locator('[data-translate-comment]').click();page.wait_for_function('[...document.querySelectorAll("[data-translate-comment]")].some(b=>b.textContent==="No se reconoce el idioma")')
  assert not errs,errs;ctx.close();print("traducir PASS")
  # 4. Model not downloaded: asks first (data use), shows progress, then translates.
  ctx,page,com,errs=page_for(b,FAKE+'qaTr.state="downloadable";qaTr.lang="fr";')
  btn=com.locator('[data-translate-comment]');btn.click()
  page.wait_for_function('document.querySelector("[data-step=download]")')
  assert 'usa datos' in btn.inner_text() and page.evaluate('qaTr.creates')==0,"no download without a second tap"
  btn.click();com.locator('.comment-translation').wait_for()
  assert page.evaluate('qaTr.creates')==1 and page.evaluate('qaTr.translated[0].slice(0,2)')==['fr','es']
  assert not errs,errs;ctx.close();print("descarga PASS")
  # 5. Break it: unavailable pair and a failing download, then retry works.
  ctx,page,com,errs=page_for(b,FAKE+'qaTr.state="unavailable";')
  btn=com.locator('[data-translate-comment]');btn.click()
  page.wait_for_function('[...document.querySelectorAll("[data-translate-comment]")].some(b=>b.textContent.includes("no se puede traducir"))')
  page.evaluate('qaTr.state="available";qaTr.fail=true');c8=page.locator('#list-video-dos .comment',has_text='Comentario 8').first
  c8.locator('[data-translate-comment]').click();page.wait_for_function('[...document.querySelectorAll("[data-translate-comment]")].some(b=>b.textContent.startsWith("No se pudo traducir"))')
  page.evaluate('qaTr.fail=false');c8.locator('[data-translate-comment]').click();c8.locator('.comment-translation').wait_for()
  assert not errs,errs;ctx.close();print("errores PASS")
 finally:b.close()
