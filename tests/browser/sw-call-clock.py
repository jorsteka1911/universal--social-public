"""Real Chromium worker. Injects synthetic PushEvent and IndexedDB enrollment locally.
The OS notification surface is captured instead of displayed. No FCM or real accounts.
Usage: python tests/browser/sw-call-clock.py /path/to/chromium [worker.js]
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from sys import argv
from threading import Thread
from playwright.sync_api import sync_playwright

worker = Path(argv[2]) if len(argv) > 2 else Path(__file__).resolve().parents[2] / "sw.js"


class Local(BaseHTTPRequestHandler):
    clock_requests = 0

    def do_HEAD(self):
        assert self.path == "/version.json", self.path
        type(self).clock_requests += 1
        self.send_response(200)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    def do_GET(self):
        js = self.path == "/sw.js"
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript" if js else "text/html")
        self.end_headers()
        self.wfile.write(worker.read_bytes() if js else b"<!doctype html><title>QA local GYSTE</title>")

    def log_message(self, *_):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), Local)
Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}"
ids = [f"10000000-0000-4000-8000-{i:012}" for i in range(1, 5)]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=argv[1], args=["--no-sandbox", "--disable-dev-shm-usage"])
    for skew, expires, expected in [(120000, 20000, "Llamada entrante"), (-120000, -10000, "Llamada perdida")]:
        context = browser.new_context(viewport={"width": 390, "height": 790}, permissions=["notifications"])
        page = context.new_page()
        page.goto(url)
        page.evaluate("""async ([uid,deviceId])=>{
          const r=await navigator.serviceWorker.register('/sw.js');
          await navigator.serviceWorker.ready;
          await new Promise((resolve,reject)=>{
            const q=indexedDB.open('gyste-push-device-v2',1);
            q.onupgradeneeded=()=>q.result.createObjectStore('settings');
            q.onerror=reject;
            q.onsuccess=()=>{
              const t=q.result.transaction('settings','readwrite');
              t.objectStore('settings').put({uid,deviceId,preview:false},'active');
              t.oncomplete=()=>{q.result.close();resolve();};
              t.onerror=reject;
            };
          });
        }""", ids[:2])
        service = context.service_workers[0]
        page.close()
        actual = service.evaluate("""async ([uid,deviceId,from,callId,skew,expires])=>{
          const notifications=[];
          self.registration.showNotification=async (title,options)=>{notifications.push([title,(options.actions||[]).map(a=>a.action)]);};
          const localNow=Date.now.bind(Date);
          const expiresAt=localNow()+expires;
          Date.now=()=>localNow()+skew;
          const event=new PushEvent('push',{data:JSON.stringify({uid,deviceId,kind:'call',call:{callId,from,video:false,expiresAt}})});
          let done; event.waitUntil=p=>{done=p;};
          self.dispatchEvent(event);
          await done;
          return notifications;
        }""", [*ids, skew, expires])
        assert actual == [[expected, ["accept", "reject"] if expires > 0 else []]], actual
        print(f"Chromium worker: local clock {skew} ms -> {expected}")
        context.close()
    assert Local.clock_requests == 2, Local.clock_requests
    browser.close()
server.shutdown()
