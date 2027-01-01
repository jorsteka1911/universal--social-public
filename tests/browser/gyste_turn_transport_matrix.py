"""Comparative GYSTE transport lab: unchanged engine, two real Chromium peers,
loopback coturn only. No Cloudflare, paid services, user data or production.

Usage: python tests/browser/gyste_turn_transport_matrix.py --engine-dir DIR
       --chromium /tmp/chromium --turnserver /usr/bin/turnserver
High listener ports map to the published protocol/port combinations by default.
Use --literal-ports only in an isolated lab where binding 80/443 is permitted.
Use --only NAME to restrict one scenario, --cut to interrupt each relay process
and test automatic recovery. TLS uses an ephemeral localhost CA in a private
Chromium NSS store; --allow-test-spki is an explicit test-only compatibility
fallback and must not be used to claim a normally trusted production TLS path.
"""
import argparse, base64, hashlib, json, os, shutil, socket, subprocess, tempfile, threading, time
from functools import partial
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

EXPECTED="75c174acd94c53a70d640d0533297fa3f5b2c910" # Git blob from main 41836d9a
SCENARIOS=[("direct",None,None),("udp-443","udp",443),("tcp-3478","tcp",3478),("tcp-80","tcp",80),("tls-443","tls",443)]
APP=r"""<!DOCTYPE html><meta charset="utf-8"><section id="a"></section><section id="b"></section><script type="module">
import {mountGysteGroupCalls} from "/gyste-calls-v02.mjs";
const cfg=window.config;
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
for(const name of ["a","b"]){
 const host=document.getElementById(name);
 for(const n of ["status","audio","video","accept","reject","end","mute","cam","local","remote","add","pick","approve","deny","extra","note","flip","diag","diagout"]){
  const media=["local","remote","extra"].includes(n);
  const el=document.createElement(media?"video":["status","note","diagout","pick"].includes(n)?"div":"button");
  el.setAttribute("data-call-"+n,"");el.textContent=n;
  if(media){el.playsInline=true;el.autoplay=true;if(n==="local")el.muted=true;}
  host.append(el);
 }
}
const Native=window.RTCPeerConnection,pcs=[],events=[],subs=new Map();
const errors=[];window.addEventListener("error",()=>errors.push("window-error"));window.addEventListener("unhandledrejection",()=>errors.push("unhandled-rejection"));
window.RTCPeerConnection=function(settings){
 const pc=new Native({...settings,...(cfg.urls?{iceTransportPolicy:"relay",iceServers:[cfg]}:{iceServers:[]})});
 const i=pcs.push(pc)-1;
 pc.addEventListener("connectionstatechange",()=>events.push([i,pc.connectionState,Math.round(performance.now())]));
 return pc;
};
function bus(uid){
 return {
  from(){return {select(){return this},eq(){return this},gt(){return this},order(){return this},limit(){return this},maybeSingle(){return Promise.resolve({data:null,error:null})},then(yes,no){return Promise.resolve({data:[],error:null}).then(yes,no)}}},
  rpc:async()=>({data:null,error:null}),removeChannel:async()=>{subs.delete(uid);return "ok";},
  channel(){return {on(t,o,f){if(o.event==="group-v2")subs.set(uid,f);return this},subscribe(f){queueMicrotask(()=>f("SUBSCRIBED"));return this},async send({payload:p}){
    if(["restart","offer","answer","ice","ready","accept","invite"].includes(p.kind))events.push([p.from===a?"a":"b",p.kind,p.round||0]);
    setTimeout(()=>subs.get(p.to)?.({payload:p}),0);return "ok";
  }}}
 }
}
const calls=[mountGysteGroupCalls({uid:a,peer:b,host:document.querySelector("#a"),valid:()=>true,db:bus(a)}),mountGysteGroupCalls({uid:b,peer:a,host:document.querySelector("#b"),valid:()=>true,db:bus(b)})];
window.ready=calls.every(Boolean);
const number=x=>typeof x==="number"&&Number.isFinite(x)?x:null;
window.report=async()=>{
 const rows=await Promise.all(pcs.map(async pc=>{
  const stats=await pc.getStats(), all=[...stats.values()];
  const audio=all.find(x=>x.type==="inbound-rtp"&&(x.kind||x.mediaType)==="audio");
  const out=all.find(x=>x.type==="outbound-rtp"&&(x.kind||x.mediaType)==="audio");
  const video=all.find(x=>x.type==="inbound-rtp"&&(x.kind||x.mediaType)==="video");
  const t=all.find(x=>x.type==="transport"&&x.selectedCandidatePairId);
  const pair=stats.get(t?.selectedCandidatePairId),l=stats.get(pair?.localCandidateId),r=stats.get(pair?.remoteCandidateId);
  return {connection:pc.connectionState,ice:pc.iceConnectionState,signaling:pc.signalingState,gathering:pc.iceGatheringState,localCandidates:all.filter(x=>x.type==="local-candidate").length,remoteCandidates:all.filter(x=>x.type==="remote-candidate").length,
    local:l?.candidateType??null,remote:r?.candidateType??null,media_transport:l?.protocol??null,relay_protocol:l?.relayProtocol??null,
    rtt_ms:number(pair?.currentRoundTripTime===undefined?null:pair.currentRoundTripTime*1000),
    jitter_ms:number(audio?.jitter===undefined?null:audio.jitter*1000),
    packets_in:number(audio?.packetsReceived),packets_out:number(out?.packetsSent),lost:number(audio?.packetsLost),
    audio_energy:number(audio?.totalAudioEnergy),frames_decoded:number(video?.framesDecoded),freezes:number(video?.freezeCount),
    freezes_seconds:number(video?.totalFreezesDuration),pair:pair?.id??null,
    generation:t?.iceLocalUsernameFragment??null,};
 }));
 return {rows,events,errors};
};
</script>"""
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
 def do_GET(self):
  path=self.path.split("?",1)[0]
  if path=="/":
   self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.end_headers();self.wfile.write(APP.encode());return
  if not (path.startswith("/gyste-") and path.endswith(".mjs") and "/" not in path[1:]):return self.send_error(404)
  return super().do_GET()
def argv():
 p=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
 p.add_argument("--engine-dir",type=Path,required=True);p.add_argument("--chromium",default=os.getenv("CHROMIUM_BIN") or shutil.which("chromium"))
 p.add_argument("--turnserver",default=os.getenv("TURN_SERVER") or shutil.which("turnserver"))
 p.add_argument("--literal-ports",action="store_true");p.add_argument("--allow-test-spki",action="store_true")
 p.add_argument("--only",action="append",choices=[x[0] for x in SCENARIOS]);p.add_argument("--cut",action="store_true");return p.parse_args()
def priv(rows):
 return [{k:v for k,v in x.items() if k not in ("pair","generation")} for x in rows]
def stop(p):
 if p and p.poll() is None:
  p.terminate()
  try:p.wait(timeout=4)
  except subprocess.TimeoutExpired:p.kill();p.wait(timeout=4)
def socket_port(proto,requested,literal):
 if literal:return requested
 with socket.socket(socket.AF_INET,socket.SOCK_DGRAM if proto=="udp" else socket.SOCK_STREAM) as s:
  s.bind(("127.0.0.1",0));return s.getsockname()[1]
def setup_tls(home,compat):
 db=home/".pki/nssdb";db.mkdir(parents=True)
 cert=home/"test-cert.pem";key=home/"test-key.pem"
 subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=GYSTE local TURN lab",
                 "-addext","subjectAltName=IP:127.0.0.1","-keyout",str(key),"-out",str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 subprocess.run(["certutil","-N","--empty-password","-d",f"sql:{db}"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 subprocess.run(["certutil","-A","-n","GYSTE local TURN lab","-t","C,,","-d",f"sql:{db}","-i",str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 flags=[]
 if compat:
  pem=subprocess.check_output(["openssl","x509","-in",str(cert),"-pubkey","-noout"])
  spki=subprocess.check_output(["openssl","pkey","-pubin","-outform","DER"],input=pem)
  flags=["--ignore-certificate-errors-spki-list="+base64.b64encode(hashlib.sha256(spki).digest()).decode()]
 return cert,key,flags
def scenario(br,server,name,proto,requested,args,tmp,seed,cert,key):
 import secrets
 p=None;cfg={};listen=None
 if proto:
  listen=socket_port(proto,requested,args.literal_ports)
  user="local-gyste"
  secret=secrets.token_urlsafe(24)
  cfg={"urls":("turns:" if proto=="tls" else "turn:")+"127.0.0.1:"+str(listen)+"?transport="+("udp" if proto=="udp" else "tcp"),"username":user,"credential":secret}
 def spawn():
  # Listener and all relays are explicitly loopback-only, with an ephemeral password.
  command=[args.turnserver,"-n","--log-file=stdout","--no-cli","--no-dtls","--relay-threads=1","--no-tcp-relay",
   "--no-multicast-peers","--allow-loopback-peers","--listening-ip=127.0.0.1","--relay-ip=127.0.0.1",
   "--listening-port="+str(listen if proto!="tls" else socket_port("tcp",0,False)),
   "--min-port="+str(55200+seed*80),"--max-port="+str(55239+seed*80),"--realm=gyste-private-lab","--lt-cred-mech",
   "--user="+user+":"+secret,"--pidfile="+str(tmp/(name+".pid"))]
  if proto=="tls":command += ["--tls-listening-port="+str(listen),"--cert="+str(cert),"--pkey="+str(key)]
  if proto!="tls":command += ["--no-tls"]
  if proto=="udp":command += ["--no-tcp"]
  if proto=="tcp":command += ["--no-udp"]
  q=subprocess.Popen(command,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  time.sleep(0.65)
  if q.poll() is not None:raise RuntimeError("local coturn did not bind ("+name+")")
  return q
 def until(page,check,secs):
  end=time.monotonic()+secs;last=None
  while time.monotonic()<end:
   last=page.evaluate("report()")
   if check(last):return last
   page.wait_for_timeout(200)
  raise RuntimeError(json.dumps({"reason":"condition-timeout","rows":priv((last or {}).get("rows",[])),"events":(last or {}).get("events",[]),"errors":(last or {}).get("errors",[])}))
 def media(x):
  route=(x["local"]=="relay" and x["remote"]=="relay" and x["relay_protocol"]==proto) if proto else x["local"]=="host" and x["remote"]=="host"
  return (route and x["connection"]=="connected" and (x["packets_in"] or 0)>12 and (x["packets_out"] or 0)>12
          and (x["audio_energy"] or 0)>0.02 and (x["frames_decoded"] or 0)>4)
 page=br.new_page(viewport={"width":390,"height":844},has_touch=True,is_mobile=True,permissions=["microphone","camera"])
 page_errors=[];page.on("pageerror",lambda e:page_errors.append("pageerror"))
 try:
  if proto:p=spawn()
  page.add_init_script("window.config="+json.dumps(cfg)+";")
  page.goto(f"http://127.0.0.1:{server.server_port}/")
  page.wait_for_function("window.ready===true",timeout=8000)
  page.locator("#a [data-call-video]").tap();page.locator("#b [data-call-accept]").tap(timeout=12000)
  first=until(page,lambda r:len(r["rows"])==2 and all(media(x) for x in r["rows"]),20)
  page.wait_for_timeout(2500);working=page.evaluate("report()")
  intervals=[]
  for f,w in zip(first["rows"],working["rows"]):
   diff=lambda k:w[k]-f[k] if w[k] is not None and f[k] is not None else None
   intervals.append({k:diff(k) for k in ("packets_in","packets_out","lost","audio_energy","frames_decoded","freezes")})
  assert all(x["packets_in"]>0 and x["packets_out"]>0 and x["audio_energy"]>0 and x["frames_decoded"]>0 for x in intervals),intervals
  assert not page_errors and not working["errors"],(page_errors,working["errors"])
  result={"scenario":name,"published_port":requested,"local_listener_port":listen,"mode":"private isolated loopback",
          "tls_validation":"test SPKI exception" if proto=="tls" and args.allow_test_spki else "ephemeral CA" if proto=="tls" else None,
          "warm_2500ms":intervals,"initial":priv(working["rows"])}
  if args.cut and proto:
   cut=time.monotonic();stop(p);p=None
   page.wait_for_timeout(650);s=page.evaluate("report()")
   page.wait_for_timeout(750);z=page.evaluate("report()")
   assert len(z["rows"])==2 and all(x["packets_in"]==y["packets_in"] and x["frames_decoded"]==y["frames_decoded"] for x,y in zip(s["rows"],z["rows"])), "RTP did not stall in both directions"
   p=spawn()
   def recovered(r):
    return (len(r["rows"])==2 and all(media(x) and x["pair"]!=y["pair"] and x["packets_in"]>(y["packets_in"] or 0)+8 and x["frames_decoded"]>(y["frames_decoded"] or 0)+3 for x,y in zip(r["rows"],z["rows"]))
            and any(e[1]=="restart" and e[2]>0 for e in r["events"]))
   try:
    rec=until(page,recovered,42)
    result["interruption"]={"packets_and_frames_stalled":True,"recovered_ms":round((time.monotonic()-cut)*1000),
                            "after":priv(rec["rows"]),"states":rec["events"],"fresh_pair":True}
   except RuntimeError as err:
    result["interruption"]={"packets_and_frames_stalled":True,"recovered":False,"detail":json.loads(str(err))}
  return result
 finally:
  page.close();stop(p)
def main():
 args=argv()
 path=args.engine_dir/"gyste-calls-v02.mjs";b=path.read_bytes();sha=hashlib.sha1(f"blob {len(b)}\0".encode()+b).hexdigest()
 if sha!=EXPECTED:raise SystemExit("Engine must be unchanged 41836d9a, actual git blob: "+sha)
 cases=[c for c in SCENARIOS if not args.only or c[0] in args.only]
 if not args.chromium or any(c[1] for c in cases) and not args.turnserver:raise SystemExit("Install Chromium and local coturn, or provide their binary paths.")
 failures=0
 with tempfile.TemporaryDirectory(prefix="gyste-turn-transport-") as home, ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=str(args.engine_dir))) as server:
  tmp=Path(home);cert=key=None
  browser_flags=["--no-sandbox","--disable-dev-shm-usage","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream",
   "--allow-loopback-in-peer-connection","--autoplay-policy=no-user-gesture-required","--disable-features=WebRtcHideLocalIpsWithMdns"]
  tls_flags=[]
  if any(c[1]=="tls" for c in cases):cert,key,tls_flags=setup_tls(tmp,args.allow_test_spki)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  with sync_playwright() as pw:
   for i,(name,proto,port) in enumerate(cases):
    env={**os.environ,"HOME":home} if proto=="tls" else os.environ
    flags=browser_flags+(tls_flags if proto=="tls" else [])
    br=pw.chromium.launch(executable_path=args.chromium,args=flags,env=env)
    if i==0:print(json.dumps({"engine_git_blob":sha,"chromium":br.version,"profile":"synthetic local RTC only"}),flush=True)
    try:
     x=scenario(br,server,name,proto,port,args,tmp,i,cert,key)
     failures+=int(x.get("interruption",{}).get("recovered") is False)
     print(json.dumps(x),flush=True)
    except Exception as err:
     failures+=1
     print(json.dumps({"scenario":name,"failed":True,"details":str(err),"published_port":port}),flush=True)
    finally:br.close()
  server.shutdown()
 raise SystemExit(1 if failures else 0)
if __name__=="__main__":main()
