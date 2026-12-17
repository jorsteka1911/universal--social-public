"""Offline Chromium check of the actual worker and warm-call app listener.

Run: CHROMIUM=/path/to/chrome python tests/warm-call-browser.py
Requires Playwright for Python. No real Push, device auth, media, or accounts.
The harness supplies synthetic user state and intercepts OS focus/openWindow:
a real browser's MessageChannel, Service Worker client and IndexedDB are used.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
APP = (ROOT / "index.html").read_text(encoding="utf-8")
SW = (ROOT / "sw.js").read_text(encoding="utf-8")
START = APP.index("function gysteOpenWarmPushCall(")
END = APP.index("\nvoid gysteFlushReceipts();", START)
LISTENER = APP[START:END]
UID = "10000000-0000-4000-8000-000000000001"
DEVICE = "10000000-0000-4000-8000-000000000002"
PEER = "10000000-0000-4000-8000-000000000003"
CALL = "10000000-0000-4000-8000-000000000004"
FIXTURE = r"""
const uid = "10000000-0000-4000-8000-000000000001";
const deviceId = "10000000-0000-4000-8000-000000000002";
const other = "10000000-0000-4000-8000-000000000005";
let me={id:uid}, session={user:{id:uid}}, gysteWarmCallReadyUid=uid, chatUser=null, tab="feed";
let gysteCallSlot=null, draft={};
const navigated=[];
function goTab(next) { tab=next; navigated.push({tab,chatUser}); }
function navigationDraftState() {return draft;}
let modeUnderTest="ready";
// Install before the app binds its default listener, so a suspended delivery
// really reaches that exact handler only after the dispatch deadline.
navigator.serviceWorker.addEventListener("message",e=>{
 if(modeUnderTest!=="late"||e.data?.type!=="GYSTE_CALL_INTENT_V2")return;
 e.stopImmediatePropagation();setTimeout(()=>gysteOpenWarmPushCall(e),800);
});
window.runCase=async function(mode){
 modeUnderTest=mode;
 const baseline={uid,deviceId};
 const store=async(device)=>new Promise((resolve,reject)=>{
  const request=indexedDB.open("gyste-push-device-v2",1);
  request.onupgradeneeded=()=>request.result.createObjectStore("settings");
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result, tx=db.transaction("settings","readwrite");
   tx.objectStore("settings").put(device,"active");
   tx.oncomplete=()=>{db.close();resolve();};
   tx.onerror=()=>{db.close();reject(tx.error);};
  };
 });
 await store(baseline);
 gysteWarmCallReadyUid=mode==="unready"?null:uid;
 draft=mode==="draft"?{text:true}:{};
 me={id:mode==="foreign"?other:uid}; session={user:{id:me.id}};
 navigated.length=0;sessionStorage.clear();tab="feed";
 await navigator.serviceWorker.register("/sw.js");
 await navigator.serviceWorker.ready;
 if(!navigator.serviceWorker.controller) await new Promise(resolve=>navigator.serviceWorker.addEventListener("controllerchange",resolve,{once:true}));
 const result=await new Promise(resolve=>{
  const channel=new MessageChannel();
  channel.port1.onmessage=event=>{channel.port1.close();resolve(event.data);};
  navigator.serviceWorker.controller.postMessage({type:"QA_GYSTE_WARM",mode},[channel.port2]);
 });
 if(mode==="late")await new Promise(resolve=>setTimeout(resolve,300));
 return {...result,navigated:[...navigated],stored:JSON.parse(sessionStorage.getItem("gyste-call-intent-v1"))};
};
"""
HARNESS = r"""
const nativeMatch = self.clients.matchAll.bind(self.clients);
let opened=[];
Object.defineProperty(self.clients,"matchAll",{value:async(options)=>{
 const clients=await nativeMatch(options);
 return clients.map(client=>({
  url:client.url,
  focus:async()=>client,
  postMessage:(...args)=>client.postMessage(...args),
 }));
}});
Object.defineProperty(self.clients,"openWindow",{value:async(url)=>{opened.push(new URL(url).pathname+new URL(url).search);}});
self.addEventListener("message",event=>{
 if(event.data?.type!=="QA_GYSTE_WARM")return;
 event.waitUntil((async()=>{
  const port=event.ports[0];
  opened=[];
  try{
   const device=await readPushDevice();
   if(!device?.uid||!device?.deviceId)throw new Error("Missing synthetic IDB device");
   await openPushDestination({
    type:"call",callId:"10000000-0000-4000-8000-000000000004",
    from:"10000000-0000-4000-8000-000000000003",video:false,
    expiresAt:Date.now()+15000,
   },"accept",device);
   port.postMessage({opened});
  }catch(error){port.postMessage({error:String(error)});}
  finally{port.close();}
 })());
});
"""

class Local(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/sw.js":
            content, mime = SW + "\n" + HARNESS, "application/javascript"
        elif path == "/":
            old = "legacy=1" in self.path
            content = "<!doctype html><meta charset=utf-8><title>Local GYSTE QA</title><script>" + FIXTURE + ("" if old else LISTENER) + "</script>"
            mime = "text/html"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content.encode())

    def log_message(self, *_):
        pass


def test_browser():
    from playwright.sync_api import sync_playwright
    with ThreadingHTTPServer(("127.0.0.1", 0), Local) as http, sync_playwright() as pw:
        Thread(target=http.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{http.server_port}/"
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),args=["--no-sandbox","--disable-dev-shm-usage"])
        for width in (320,390):
            for mode in ("ready","unready","foreign","draft","legacy","late"):
                ctx=browser.new_context(viewport={"width":width,"height":844},has_touch=True)
                page=ctx.new_page()
                page.goto(url+("?legacy=1" if mode=="legacy" else ""))
                result=page.evaluate("mode=>Promise.race([window.runCase(mode), new Promise((_,reject)=>setTimeout(()=>reject(Error('worker stalled')),8000))])",mode)
                assert not result.get("error"), result
                if mode=="ready":
                    assert result["opened"]==[], result
                    assert result["navigated"]==[{"tab":"messages","chatUser":PEER}], result
                    assert result["stored"]["callId"]==CALL and result["stored"]["uid"]==UID and result["stored"]["accept"], result
                else:
                    assert result["navigated"]==[] and result["stored"] is None, result
                    if mode=="foreign":
                        assert result["opened"]==["/?avisos=1"], result
                    else:
                        assert len(result["opened"])==1 and f"llamada={CALL}" in result["opened"][0], result
                        assert f"de={PEER}" in result["opened"][0], result
                        assert "aceptar" not in result["opened"][0] and "rechazar" not in result["opened"][0], result
                print(f"{width}px {mode}: OK")
                ctx.close()
        browser.close()
        http.shutdown()

if __name__=="__main__":
    test_browser()
