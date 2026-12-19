"""Exact foreground slow-path comparison in real Chromium, with fake Supabase latency.

python tests/browser/gyste_foreground_invite_delay.py [--chromium PATH]            (regresión: index.html actual)
python tests/browser/gyste_foreground_invite_delay.py BASE_HTML CANDIDATE_HTML [CHROMIUM]  (comparación histórica)
No HTTP integration, account login, Realtime, media or physical phone is used.
"""
import argparse,json
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
import os
REPO=Path(__file__).resolve().parents[2]
parser.add_argument("baseline",type=Path,nargs="?");parser.add_argument("candidate",type=Path,nargs="?")
parser.add_argument("chromium_pos",nargs="?")
parser.add_argument("--chromium",default=None)
args=parser.parse_args()
args.chromium=args.chromium or args.chromium_pos or os.environ.get("GYSTE_CHROMIUM_EXE") or "/opt/pw-browsers/chromium"
if args.baseline and not args.candidate:parser.error("CANDIDATE_HTML requerido con BASE_HTML")
if not args.baseline:args.candidate=REPO/"index.html"
SDK=r'''
(()=>{
 const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const uid=id(1),peer=id(2),call=id(3);
 const user={id:uid,email:"qa@example.test",user_metadata:{}},session={user,access_token:"test-only"};
 const profiles=[{user_id:uid,display_name:"QA destinatario",username:"qa_a"},{user_id:peer,display_name:"QA emisor",username:"qa_b"}];
 const qa=window.qa={uid,peer,call,times:[],mode:null,expires:0,turn:0};
 const mock=(table,one,equals,signal,ins={})=>{
  if(table==="gyste_profiles")return Promise.resolve({data:one?profiles.find(x=>x.user_id===equals.user_id)||profiles[0]:profiles,error:null});
  const names=["gyste_call_invites","gyste_blocks"];
  if(!qa.mode||!names.includes(table))return Promise.resolve({data:one?null:[],error:null,count:0});
  const invite=table===names[0],label=invite?"invite":"block",turn=qa.turn;
  qa.times.push([label,"start",Math.round(performance.now()-qa.started)]);
  return new Promise(resolve=>{
   const timer=setTimeout(()=>{
    let data=null;
    if(invite&&equals.recipient_id===uid)data={call_id:call,caller_id:peer,recipient_id:uid,video:false,status:"pending",expires_at:new Date(qa.expires).toISOString()};
    if(!invite&&qa.mode==="blocked"&&equals.blocker_id===uid&&(equals.blocked_id===peer||ins.blocked_id?.includes(peer)))data={blocked_id:peer};
    if(!one)data=data?[data]:[];
    signal?.removeEventListener("abort",abort);
    qa.times.push([label,"return",Math.round(performance.now()-qa.started)]);
    resolve({data,error:null});
   },2200);
   const abort=()=>{clearTimeout(timer);if(turn===qa.turn)qa.times.push([label,"abort",Math.round(performance.now()-qa.started)]);resolve({data:null,error:{name:"AbortError"}});};
   signal?.addEventListener("abort",abort,{once:true});
  });
 };
 const from=table=>{
  let equals={},ins={},one=false,signal;let q;
  q=new Proxy({}, {get(obj,key){
   if(key==="then")return (yes,no)=>mock(table,one,equals,signal,ins).then(yes,no);
   return (...a)=>{if(key==="eq")equals[a[0]]=a[1];if(key==="in")ins[a[0]]=a[1];if(key==="single"||key==="maybeSingle")one=true;if(key==="abortSignal")signal=a[0];return q;};
  }});return q;
 };
 const channel=()=>{const c={on:()=>c,subscribe:fn=>{queueMicrotask(()=>fn("SUBSCRIBED"));return c;},send:async()=> "ok",unsubscribe:async()=>"ok",track:async()=>"ok",presenceState:()=>({})};return c;};
 window.supabase={createClient:()=>({rpc:async()=>({data:[],error:null}),from,channel,removeChannel:async()=> "ok",realtime:{setAuth:async()=>{}},
  auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user}}),onAuthStateChange:fn=>{qa.auth=fn;return {};}}})};
})();
'''
ENGINE='export function mountGysteGroupCalls(){return {busy:()=>false,dispose(){}};}'
BELL='export const PHONE_BELL_REPEAT_MS=2000;export const preparePhoneBell=async()=>{};export const playPhoneBell=()=>{};'
def attempt(browser, source, mode, should_show, expected_event):
 page=browser.new_page(viewport={"width":390,"height":844})
 problems=[];page.on("pageerror",lambda e:problems.append(str(e)))
 def route(r):
  url=r.request.url;path=url.split("?")[0].split("/")[-1]
  if "supabase-js" in url:return r.fulfill(content_type="text/javascript",body=SDK)
  if path=="gyste-calls-v02.mjs":return r.fulfill(content_type="text/javascript",body=ENGINE)
  if path=="gyste-call-bell-v01.mjs":return r.fulfill(content_type="text/javascript",body=BELL)
  if not path and url.startswith("https://gyste.test/"):return r.fulfill(content_type="text/html; charset=utf-8",body=source)
  if path.endswith(".js"):return r.fulfill(content_type="text/javascript",body="")
  if path.endswith(".json"):return r.fulfill(content_type="application/json",body="{}")
  return r.fulfill(status=404,body="")
 page.route("**/*",route)
 try:
  page.goto("https://gyste.test/?chat=00000000-0000-4000-8000-000000000002",wait_until="domcontentloaded")
  page.wait_for_function('typeof gysteWarmCallReadyUid!=="undefined"&&gysteWarmCallReadyUid===window.qa.uid&&!gysteIncomingQuery',timeout=8000)
  out=page.evaluate('''async mode=>{
   qa.mode=mode;qa.turn++;qa.started=performance.now();qa.expires=Date.now()+(mode==="expired"?4000:30000);
   if(mode==="logout")setTimeout(()=>qa.auth("SIGNED_OUT",null),2700);
   await gystePollForegroundCall();
   if(mode==="logout")await new Promise(r=>setTimeout(r,150));
   return {shown:!!document.querySelector("#gyste-foreground-call"),events:qa.times};
  }''',mode)
  assert out["shown"]==should_show,(mode,out)
  assert ["invite","return"] in [e[:2] for e in out["events"]],out
  assert ["block",expected_event] in [e[:2] for e in out["events"]],out
  assert not problems, problems
  print(json.dumps({"mode":mode,**out}),flush=True)
 finally:page.close()
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=args.chromium,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
 new=args.candidate.read_text()
 assert "finishBy=performance.now()+14000" in new
 if args.baseline:
  base=args.baseline.read_text()
  assert "finishBy=performance.now()+14000" not in base
  attempt(br,base,"allowed",False,"abort")
 attempt(br,new,"allowed",True,"return")
 attempt(br,new,"blocked",False,"return")
 attempt(br,new,"expired",False,"abort")
 attempt(br,new,"logout",False,"abort")
 br.close()
