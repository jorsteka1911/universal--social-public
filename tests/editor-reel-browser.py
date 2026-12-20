"""r157 · Editor de reels in real Chromium with the real modules: opens from Inicio and from the
Estudio, cuts long text with a warning, frames a wide photo by dragging, records a real 720×1280
video, hands it to the existing Reels publisher (nothing is published), survives being closed
mid-recording and refuses an empty reel. GYSTE_CHROMIUM_EXE optional; GYSTE_SHOTS=dir."""
from os import environ
from pathlib import Path
from subprocess import run as sh
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
old='storage:{from:()=>({})},'
assert old in stub
stub=stub.replace(old,'storage:{from:()=>({upload:async()=>{qa.uploads=(qa.uploads||0)+1;return {error:{message:"fixture"}};}})},')
shots=environ.get("GYSTE_SHOTS")
types={'.mjs':'application/javascript','.js':'application/javascript','.mp4':'video/mp4','.webp':'image/webp','.vtt':'text/vtt'}
def check(b,root,width,full=True):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.split('?')[0]=='https://reel-editor-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://reel-editor-fixture.test/')
 cta=page.locator('#quick-reel-editor');cta.wait_for(timeout=10000)
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"no sideways scroll in Inicio"
 cta.click()
 dlg=page.locator('dialog.gyste-reel-editor[open]');dlg.wait_for(timeout=8000)
 assert dlg.locator('canvas').is_visible()
 box=dlg.bounding_box();assert box['x']>=-1 and box['x']+box['width']<=width+1,("editor fits the screen",box)
 text=dlg.locator('[data-gre-text]');status=dlg.locator('.gre-status')
 # break it 1 · empty reel is refused
 dlg.locator('[data-gre-make]').click();assert 'Escribe un texto o elige una foto' in status.inner_text()
 # break it 2 · 2000 letters with emojis: cut with a warning, no freeze
 text.fill(('Hola 💪🏽 GYSTE ')*125)
 assert 'solo se usarán las primeras 600' in status.inner_text()
 assert 'warn' in dlg.locator('[data-gre-count]').get_attribute('class')
 if shots:page.screenshot(path=f"{shots}/editor-reel-{width}.png")
 if not full:
  page.keyboard.press('Escape');page.wait_for_function('!document.querySelector("dialog.gyste-reel-editor")')
  assert not errs,errs;ctx.close();print(f"{width}px layout PASS");return
 # photo: wide picture, drag to frame, zoom
 dlg.locator('[data-gre-template=viaje]').click();assert dlg.locator('[data-gre-template=viaje]').get_attribute('aria-pressed')=='true'
 dlg.locator('[data-gre-file]').set_input_files(str(root/'wide.png'))
 dlg.locator('[data-gre-draghint]').wait_for(state='visible',timeout=8000)
 c=dlg.locator('canvas').bounding_box();cx,cy=c['x']+c['width']/2,c['y']+c['height']/2
 page.mouse.move(cx,cy);page.mouse.down();page.mouse.move(cx+120,cy,steps=5);page.mouse.up()
 dlg.locator('[data-gre-zoom]').fill('1.4')
 text.fill('Atardecer en el Malecón. Gracias por mirar este reel hecho en GYSTE.')
 # break it 3 · close in the middle of recording, then reopen
 dlg.locator('[data-gre-make]').click();page.wait_for_timeout(1500);page.keyboard.press('Escape')
 page.wait_for_function('!document.querySelector("dialog.gyste-reel-editor")')
 cta.click();dlg.wait_for(timeout=8000)
 text=dlg.locator('[data-gre-text]');status=dlg.locator('.gre-status')
 dlg.locator('[data-gre-file]').set_input_files(str(root/'wide.png'));dlg.locator('[data-gre-draghint]').wait_for(state='visible',timeout=8000)
 text.fill('Atardecer en el Malecón. Hecho en GYSTE.')
 dlg.locator('[data-gre-make]').click()
 vid=dlg.locator('video');vid.wait_for(state='visible',timeout=30000)
 page.wait_for_function('(()=>{const v=document.querySelector("dialog.gyste-reel-editor video");return v&&v.videoWidth>0})()',timeout=10000)
 dims=page.evaluate('(()=>{const v=document.querySelector("dialog.gyste-reel-editor video");return [v.videoWidth,v.videoHeight]})()')
 assert dims==[720,1280],dims
 assert '¡Reel creado' in status.inner_text()
 if shots:page.screenshot(path=f"{shots}/editor-reel-result-{width}.png")
 # hand over to the existing Reels publisher: nothing is uploaded yet
 dlg.locator('[data-gre-use]').click()
 page.wait_for_function('!document.querySelector("dialog.gyste-reel-editor")')
 page.wait_for_function('document.getElementById("posttext")?.value.includes("Hecho en GYSTE")',timeout=10000)
 pub=page.locator('#publish');assert pub.is_enabled() and 'Compartir Reel' in pub.inner_text(),pub.inner_text()
 assert '1 vídeo' in page.locator('#media-selection').inner_text()
 assert page.evaluate('qa.uploads||0')==0,"nothing published until the person taps Compartir"
 # Estudio button opens the same editor
 page.evaluate('document.getElementById("posttext").value="";goTab("studio",null,true)')
 page.locator('#studio-reel-editor').click(timeout=10000);page.locator('dialog.gyste-reel-editor[open]').wait_for(timeout=8000)
 page.keyboard.press('Escape')
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with TemporaryDirectory() as d, sync_playwright() as p:
 root=Path(d)
 sh(["ffmpeg","-v","error","-f","lavfi","-i","testsrc=size=1600x400","-frames:v","1","-y",str(root/"wide.png")],check=True)
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  check(b,root,320,full=False);check(b,root,1280,full=False);check(b,root,390)
 finally:b.close()
