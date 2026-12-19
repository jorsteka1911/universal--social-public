"""r172: la videollamada ocupa toda la pantalla; la llamada de voz no cambia.

python tests/browser/gyste_fullscreen_video_call.py [--chromium PATH]
index.html y módulos reales; Supabase, Realtime y cámara simulados (todo HTTP interceptado).
GYSTE_SHOTS=dir guarda capturas. No prueba un teléfono real ni una conexión real.
"""
import argparse,os,re
from pathlib import Path
from playwright.sync_api import sync_playwright
REPO=Path(__file__).resolve().parents[2]
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("--chromium",default=None);a=ap.parse_args()
CHROMIUM=a.chromium or os.environ.get("GYSTE_CHROMIUM_EXE") or "/opt/pw-browsers/chromium"
mock=re.search(r"mock=r'''(.*?)'''",(REPO/"tests/browser/gyste_invite_rpc_ui.py").read_text(),re.S).group(1)
html=(REPO/"index.html").read_text();shots=os.environ.get("GYSTE_SHOTS")
def page_for(br,width):
 page=br.new_page(viewport={"width":width,"height":800},permissions=["microphone","camera"])
 problems=[];page.on("pageerror",lambda e:problems.append(str(e)))
 def route(r):
  url=r.request.url;path=url.split("?")[0].split("/")[-1]
  if "supabase-js" in url:return r.fulfill(content_type="text/javascript",body=mock)
  if path.endswith(".mjs") and (REPO/path).exists():return r.fulfill(content_type="text/javascript",body=(REPO/path).read_text())
  if not path and url.startswith("https://gyste.test/"):return r.fulfill(content_type="text/html; charset=utf-8",body=html)
  if path.endswith(".js"):return r.fulfill(content_type="text/javascript",body="")
  if path.endswith(".json"):return r.fulfill(content_type="application/json",body="{}")
  return r.fulfill(status=404,body="")
 page.route("**/*",route)
 page.goto("https://gyste.test/?mockmode=ok&chat=00000000-0000-4000-8000-000000000002",wait_until="domcontentloaded")
 page.wait_for_function('document.querySelector("[data-call-audio]")?.disabled===false',timeout=8000)
 return page,problems
def box(page,sel):return page.evaluate("s=>{const e=document.querySelector(s);if(!e||e.hidden)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,pos:getComputedStyle(e).position,controls:e.controls}}",sel)
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=CHROMIUM,headless=True,args=["--no-sandbox","--disable-dev-shm-usage","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
 for width in (360,390):
  page,problems=page_for(br,width)
  page.locator("button[data-call-video]").click()
  page.wait_for_function('document.querySelector("#gyste-chat-calls")?.dataset.videocallLive==="1"&&!document.querySelector("[data-call-local]").hidden',timeout=8000)
  panel=box(page,"#gyste-chat-calls");assert panel["pos"]=="fixed" and panel["x"]==0 and panel["y"]==0 and panel["w"]==width and panel["h"]==800,panel
  local=box(page,"[data-call-local]");assert local["w"]==width and local["h"]==800,("sin vídeo remoto: mi cámara a pantalla completa",local)
  end=box(page,"[data-call-end]");assert end and end["y"]+end["h"]<=800 and end["x"]>=0 and end["x"]+end["w"]<=width,end
  assert page.evaluate("document.documentElement.scrollWidth")<=width
  page.wait_for_function('(()=>{const v=document.querySelector("[data-call-local]");return v.readyState>=2&&v.videoWidth>0&&!v.paused})()',timeout=5000)
  assert page.evaluate('getComputedStyle(document.querySelector("[data-call-local]")).visibility')=="visible"
  if shots:page.wait_for_timeout(400);page.screenshot(path=f"{shots}/r172-llamando-{width}.png")
  # Llega el vídeo de la otra persona (simulado con un lienzo).
  page.evaluate('''()=>{const c=document.createElement("canvas");c.width=320;c.height=240;const g=c.getContext("2d");g.fillStyle="#2a6";g.fillRect(0,0,320,240);
   const v=document.querySelector("[data-call-remote]");v.srcObject=c.captureStream(5);v.hidden=false;}''')
  remote=box(page,"[data-call-remote]");local=box(page,"[data-call-local]")
  assert remote["w"]==width and remote["h"]==800 and remote["controls"] is False,remote
  assert local["w"]<=130 and local["x"]+local["w"]<=width and local["y"]>=0,("mi cámara pequeña en la esquina",local)
  end=box(page,"[data-call-end]");assert end and end["y"]+end["h"]<=800 and end["y"]>=800*0.75,("Colgar abajo",end)
  # r173: los botones principales en UNA fila abajo; estado y diagnóstico pequeños arriba.
  ys={round(b["y"]) for b in page.evaluate('[...document.querySelectorAll("[data-call-end],[data-call-mute],[data-call-cam],[data-call-flip]")].filter(e=>!e.hidden).map(e=>{const r=e.getBoundingClientRect();return {y:r.y}})')}
  assert len(ys)<=2 and min(ys)>=800*0.75,("botones abajo, como máximo dos filas",ys)
  assert page.evaluate('[...document.querySelectorAll("#gyste-chat-calls button")].filter(e=>e.offsetParent).every(e=>{const r=e.getBoundingClientRect();return r.x>=0&&r.x+r.width<=innerWidth})'),"ningún botón cortado"
  st=box(page,"[data-call-status]");assert st["y"]<80 and st["h"]<70,("estado arriba",st)
  dg=box(page,"[data-call-diag]");assert dg and dg["y"]<140,("diagnóstico arriba",dg)
  assert st["y"]+st["h"]<=dg["y"],("el estado no tapa el diagnóstico",st,dg)
  lc=box(page,"[data-call-local]");assert st["x"]+st["w"]<=lc["x"],("el estado no tapa mi cámara",st,lc)
  middle=page.evaluate('[...document.querySelectorAll("#gyste-chat-calls button")].filter(e=>e.offsetParent).map(e=>e.getBoundingClientRect()).filter(r=>r.y>160&&r.y+r.height<640).length')
  assert middle==0,("ningún botón en el centro de la pantalla",middle)
  if shots:page.screenshot(path=f"{shots}/r172-en-llamada-{width}.png")
  # Botones ocultos (tocar la imagen): solo se ve la imagen.
  page.evaluate('document.querySelector("#gyste-chat-calls").dataset.videocallUi="off"')
  assert box(page,"[data-call-end]")["w"]==0 and box(page,"[data-call-status]")["w"]==0
  assert box(page,"[data-call-remote]")["w"]==width
  if shots:page.screenshot(path=f"{shots}/r173-sin-botones-{width}.png")
  page.evaluate('document.querySelector("#gyste-chat-calls").dataset.videocallUi="on"')
  page.locator("[data-call-end]").click()
  page.wait_for_function('document.querySelector("#gyste-chat-calls").dataset.videocallLive==="0"',timeout=5000)
  assert box(page,"#gyste-chat-calls")["pos"]!="fixed"
  assert not problems,problems;page.close()
  # Llamada de voz: sin pantalla completa y con controles de audio.
  page,problems=page_for(br,width)
  page.locator("[data-call-audio]").click()
  page.wait_for_function('document.querySelector("[data-call-end]")&&!document.querySelector("[data-call-end]").hidden',timeout=8000)
  assert page.evaluate('document.querySelector("#gyste-chat-calls").dataset.videocallLive')=="0"
  assert box(page,"#gyste-chat-calls")["pos"]!="fixed"
  assert page.evaluate('document.querySelector("[data-call-remote]").controls') is True
  page.locator("[data-call-end]").click();assert not problems,problems;page.close()
  print("ok",width)
 br.close()
