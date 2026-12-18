"""Relay-only GYSTE audio QA. GYSTE_ENGINE_DIR, CHROMIUM_BIN and TURN_SERVER
can select already-installed local assets. Run manually with Python Playwright;
no service config, external requests or CI changes. Opt-in test only."""
import os, subprocess, socket, time, json, threading, shutil, tempfile, secrets
from functools import partial
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
engine_dir=Path(os.environ.get("GYSTE_ENGINE_DIR", Path(__file__).resolve().parents[2]))
turn=os.environ.get("TURN_SERVER", shutil.which("turnserver"))
if not turn:
 raise RuntimeError("Install coturn locally or set TURN_SERVER.")
temp=tempfile.TemporaryDirectory(prefix="gyste-turn-qa-")
base=Path(temp.name)
fixture_secret=secrets.token_urlsafe(40)
log_path=base/'coturn.log'
with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as probe:
 probe.bind(("127.0.0.1",0))
 turn_port=probe.getsockname()[1]
markup=r"""<!DOCTYPE html><meta charset="utf-8"><section id="a"></section><section id="b"></section><script type="module">
import {mountGysteGroupCalls} from "/gyste-calls-v02.mjs";
const qp=new URLSearchParams(location.search);
const kind=qp.get('kind');
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
for(const name of ["a","b"]){
 const host=document.getElementById(name);
 for(const n of ["status","audio","video","accept","reject","end","mute","cam","local","remote","add","pick","approve","deny","extra","note","flip","diag","diagout"]){
  const media=["local","remote","extra"].includes(n);
  const el=document.createElement(media?"video":["status","note","diagout","pick"].includes(n)?"div":"button");
  el.setAttribute("data-call-"+n,"");el.textContent=n;if(media){el.playsInline=true;el.autoplay=true;if(n==="local")el.muted=true;}host.append(el);
 }
}
const Native=window.RTCPeerConnection;
const pcs=[];
window.RTCPeerConnection=function(c){
 const cfg=opts=>({...opts,iceTransportPolicy:"relay",iceServers:opts.iceServers.filter(s=>[].concat(s.urls).every(u=>u.startsWith("turn:127.0.0.1:")))});
 const pc=new Native(cfg(c));
 const reconfigure=pc.setConfiguration.bind(pc);pc.setConfiguration=next=>reconfigure(cfg(next));
 pc.addEventListener("connectionstatechange",e=>events.push(["rtc-state",pc.connectionState]));pcs.push(pc);return pc;
};
const subscribers=new Map(),initial={},events=[],errors=[];const introduced=new Set();let callId=null;
window.addEventListener("unhandledrejection",e=>errors.push(String(e.reason)));
function bus(uid){
 return {
  functions:{async invoke(name,opts){if(name!=="gyste-turn-v1") throw Error("wrong function");const path="/mint?call="+encodeURIComponent(opts.body.callId)+"&uid="+encodeURIComponent(uid)+"&relayPort="+qp.get("turnPort");const r=await fetch(path,{signal:opts.signal});events.push(["turn-mint",r.status]);return r.ok?{data:await r.json()}:{error:true};}},
  from(){ return {select(){return this},eq(){return this},order(){return this},limit(){return this},maybeSingle(){return Promise.resolve({data:null,error:null})},then(r,j){return Promise.resolve({data:[],error:null}).then(r,j)}} },
  rpc:async()=>({data:null,error:null}),
  removeChannel:async()=>{subscribers.delete(uid);return "ok";},
  channel(){return {on(t,o,f){if(o.event==="group-v2")subscribers.set(uid,f);return this},subscribe(f){queueMicrotask(()=>f("SUBSCRIBED"));return this},async send({payload:p}){
    callId=p.id;if(["offer","answer","restart","ice"].includes(p.kind))events.push([p.kind,p.round||0,p.from===a?"a":"b"]);
    if(["offer","answer"].includes(p.kind)&&!p.round)initial[p.kind]=p;
    const rx=subscribers.get(p.to);
    setTimeout(()=>{
      if(p.kind==="offer"&&p.round&&initial[kind]){
        const stale={...initial[kind],sid:crypto.randomUUID()};
        events.push(["injected-"+kind,p.round]);
        subscribers.get(stale.to)?.({payload:stale});
      }
      rx?.({payload:p});
    },0);
    return "ok";
  }}}
 }
}
const calls=[mountGysteGroupCalls({uid:a,peer:b,host:document.querySelector("#a"),valid:()=>true,turnEnabled:true,db:bus(a)}),mountGysteGroupCalls({uid:b,peer:a,host:document.querySelector("#b"),valid:()=>true,turnEnabled:true,db:bus(b)})];
window.ready=true;
window.report=async()=>{
 const rows=await Promise.all(pcs.map(async pc=>{
  const stats=await pc.getStats();
  const audio=[...stats.values()].find(x=>x.type==="inbound-rtp"&&(x.kind||x.mediaType)==="audio");
  const transport=[...stats.values()].find(x=>x.type==="transport");
  const pair=stats.get(transport?.selectedCandidatePairId);
  return {sig:pc.signalingState,ice:pc.iceConnectionState,
    local:pc.localDescription?.sdp?.split(String.fromCharCode(10)).find(l=>l.startsWith("a=ice-ufrag:"))?.slice(12).trim(),
    remote:pc.remoteDescription?.sdp?.split(String.fromCharCode(10)).find(l=>l.startsWith("a=ice-ufrag:"))?.slice(12).trim(),
    transportUfrag:transport?.iceLocalUsernameFragment??null,
    gather:pc.iceGatheringState,allCand:[...stats.values()].filter(x=>x.type==="local-candidate").map(({address,port,protocol,candidateType,usernameFragment})=>({address,port,protocol,candidateType,usernameFragment})),pair:pair?.id??null,candidate:stats.get(pair?.localCandidateId)?.usernameFragment??null,localType:stats.get(pair?.localCandidateId)?.candidateType,remoteType:stats.get(pair?.remoteCandidateId)?.candidateType,
    packets:audio?.packetsReceived??0,energy:audio?.totalAudioEnergy??0};
 }));
 return {rows,events,errors};
};
</script>"""
def spawn():
 with log_path.open('ab') as log:
  env=dict(os.environ)
  p=subprocess.Popen([str(turn),'-n','--log-file=stdout','--no-cli','--no-tls','--no-dtls','--no-tcp','--relay-threads=1','--no-tcp-relay','--no-multicast-peers','--allow-loopback-peers','--listening-ip=127.0.0.1','--relay-ip=127.0.0.1','--listening-port='+str(turn_port),'--min-port=54880','--max-port=54910','--realm=local-gyste','--use-auth-secret','--static-auth-secret='+fixture_secret,'--pidfile='+str(base/'turn.pid')],stdout=log,stderr=log,env=env)
  time.sleep(0.7)
  if p.poll() is not None: raise RuntimeError(log_path.read_text()[-4000:])
  return p
def stop(p):
 if p and p.poll() is None: p.terminate();p.wait(timeout=5)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
 def do_GET(self):
  if self.path.startswith("/mint?"):
   from urllib.parse import urlparse, parse_qs
   qs=parse_qs(urlparse(self.path).query)
   output=subprocess.check_output(["node", str(Path(__file__).with_name("gyste_turn_pilot_mint.mjs")),qs["call"][0],qs["uid"][0],qs["relayPort"][0]],timeout=2,env={**os.environ,"GYSTE_FIXTURE_SECRET":fixture_secret})
   self.send_response(200);self.send_header("Content-Type","application/json");self.end_headers();self.wfile.write(output);return
  path=self.path.split("?",1)[0]
  if path=="/":
   self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.end_headers();self.wfile.write(markup.encode());return
  # Only the public call modules from the checkout are exposed to the fixture.
  if not (path.startswith("/gyste-") and path.endswith(".mjs") and "/" not in path[1:]):
   self.send_error(404);return
  return super().do_GET()
with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(engine_dir))) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 p=None
 try:
  with sync_playwright() as pw:
   p=spawn()
   b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN'),args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--allow-loopback-in-peer-connection','--force-webrtc-ip-handling-policy=default','--disable-features=WebRtcHideLocalIpsWithMdns'])
   page=b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
   page.on('pageerror',lambda e: print('PAGE ERROR',e))
   page.goto(f'http://127.0.0.1:{s.server_port}/?kind=none&turnPort={turn_port}')
   def until(test,timeout=12):
    until=time.monotonic()+timeout
    while time.monotonic()<until:
     r=page.evaluate('report()')
     if test(r): return r
     page.wait_for_timeout(200)
    raise RuntimeError(json.dumps(r))
   page.wait_for_function('window.ready',timeout=6500)
   page.locator('#a [data-call-audio]').tap()
   page.locator('#b [data-call-accept]').tap()
   def relayed(row):
    return row['sig']=='stable' and row['ice'] in ('completed','connected') and row.get('localType')=='relay' and row.get('remoteType')=='relay'
   before=until(lambda r:len(r['rows'])==2 and all(relayed(x) and x['packets']>10 and x['energy']>0.02 for x in r['rows']))
   compact=lambda data:[{'packets':x['packets'],'energy':round(x['energy'],6),'pair_type':[x['localType'],x['remoteType']]} for x in data['rows']]
   print('INITIAL',json.dumps(compact(before)),flush=True)
   cut_time=time.monotonic();stop(p);p=None
   page.wait_for_timeout(600);cut=page.evaluate('report()');page.wait_for_timeout(450);stopped=page.evaluate('report()')
   assert all(x['packets']==y['packets'] for x,y in zip(cut['rows'],stopped['rows'])), (cut,stopped)
   print('DROPPED',json.dumps(compact(stopped)),flush=True)
   p=spawn()
   after=until(lambda r:len(r['rows'])==2 and all(relayed(x) and x['pair']!=y['pair'] and x['local']!=y['local'] and x['remote']!=y['remote'] and x['local']==x['candidate'] and x['packets']>y['packets']+10 and x['energy']>y['energy']+0.02 for x,y in zip(r['rows'],stopped['rows'])),timeout=38)
   assert [e[1] for e in after['events'] if e[0]=='rtc-state'].count('disconnected')>=2,after
   assert any(e[0]=='restart' and e[1]>=1 for e in after['events']),after
   assert not after['errors'],after
   assert [e[1] for e in after['events'] if e[0]=='turn-mint']==[200,200],after
   print('RECOVERED',json.dumps({'media':compact(after),'elapsed_ms':round(1000*(time.monotonic()-cut_time)), 'states':[e[1] for e in after['events'] if e[0]=='rtc-state'], 'rounds':[e[:2] for e in after['events'] if e[0] in ('restart','offer','answer')]}),flush=True)
   b.close()
 finally:
  stop(p);s.shutdown()
