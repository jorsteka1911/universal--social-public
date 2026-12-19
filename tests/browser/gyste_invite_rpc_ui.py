"""Launch exact app HTML in real Chromium with synthetic account, Realtime and RPC.

Usage: python tests/browser/gyste_invite_rpc_ui.py [--chromium PATH]   (regresión: index.html y módulos actuales)
       python tests/browser/gyste_invite_rpc_ui.py BASE_HTML CANDIDATE_HTML ENGINE_DIR [CHROMIUM]
Use an unchanged production gyste-calls-v02.mjs and its module files from ENGINE_DIR.
Script intercepts all HTTP in both contexts so it never calls Supabase or sends notifications.
"""
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright

args=argparse.ArgumentParser(description=__doc__)
import os
REPO=Path(__file__).resolve().parents[2]
_p=args
_p.add_argument("base",type=Path,nargs="?")
_p.add_argument("candidate",type=Path,nargs="?")
_p.add_argument("modules",type=Path,nargs="?")
_p.add_argument("chromium_pos",nargs="?")
_p.add_argument("--chromium",default=None)
args=_p.parse_args()
args.chromium=args.chromium or args.chromium_pos or os.environ.get("GYSTE_CHROMIUM_EXE") or "/opt/pw-browsers/chromium"
if args.base and not (args.candidate and args.modules):_p.error("CANDIDATE_HTML y ENGINE_DIR requeridos con BASE_HTML")
if not args.base:args.candidate=REPO/"index.html";args.modules=REPO
base=args.base.read_text() if args.base else None
new=args.candidate.read_text()
assert 'gysteInviteWriteTails' in new
if base is not None:assert 'async function gysteCreateCallInvite' in base
mock=r'''
(()=>{
 const uid="00000000-0000-4000-8000-000000000001", peer="00000000-0000-4000-8000-000000000002";
 const user={id:uid,email:"qa@example.test",user_metadata:{}},session={user,access_token:"synthetic"};
 const profiles=[{user_id:uid,display_name:"QA A",username:"qa_a"},{user_id:peer,display_name:"QA B",username:"qa_b"}];
 let stateMode=new URLSearchParams(location.search).get("mockmode");
 let pending=null, first=true;
 window.writes=[];window.guard=[];window.committed=[];
 const rpc=(fn,args)=>new Promise(resolve=>{
  if(!fn.startsWith("gyste_call_invite_"))return resolve({data:[],error:null});
  const theId=args.p_call_id;window.writes.push({fn,id:theId,t:performance.now()});
  const error=code=>resolve({error:{code,message:"raw-private-record"}});
  if(fn.endsWith("create")){
   if(stateMode==="fail")return error("42501");
   const firstAttempt=first;first=false;
   const complete=()=>{if(pending){window.guard.push("duplicate");return error("23505");}pending=theId;window.committed.push(theId);resolve({data:{status:"pending"},error:null});};
   if(stateMode==='race')setTimeout(complete,firstAttempt?700:900);else complete();
  }else if(fn.endsWith("cancel")){
   if(pending!==theId){window.guard.push("missing");return error("P0002");}
   pending=null;resolve({data:{status:"cancelled"},error:null});
  }else resolve({data:{status:"rejected"},error:null});
 });
 const from=(table)=>{
  let equals={}, single=false; const builder=new Proxy({}, {get(obj,key){
   if(key==="then")return (yes,no)=>Promise.resolve({data:table==="gyste_profiles"?(single?profiles.find(x=>x.user_id===equals.user_id)||profiles[0]:profiles):(single?null:[]),count:0,error:null}).then(yes,no);
   return (...args)=>{if(key==="eq")equals[args[0]]=args[1];if(key==="single"||key==="maybeSingle")single=true;return builder;};
  }});return builder;
 };
 const channel=()=>{const c={on:()=>c,subscribe:(fn)=>{queueMicrotask(()=>fn("SUBSCRIBED"));return c;},send:async()=> "ok",unsubscribe:async()=> "ok",track:async()=> "ok",presenceState:()=>({})};return c;};
 const db={rpc,from,channel,removeChannel:async()=> "ok",realtime:{setAuth:async()=>{}},auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({})}};
 window.supabase={createClient:()=>db};
})();
'''
modroot=args.modules
def run(browser, serving,mode,scenario):
 page=browser.new_page(viewport={"width":390,"height":844},permissions=["microphone","camera"])
 problems=[];page.on("pageerror",lambda e:problems.append(str(e)))
 def route(r):
  url=r.request.url; path=url.split("?")[0].split("/")[-1]
  if "supabase-js" in url: return r.fulfill(content_type="text/javascript",body=mock)
  if path.endswith(".mjs"):
   f=modroot/path
   if f.exists():return r.fulfill(content_type="text/javascript",body=f.read_text())
  if not path and url.startswith("https://gyste.test/"):return r.fulfill(content_type="text/html; charset=utf-8",body=serving)
  if path.endswith(".js"):return r.fulfill(content_type="text/javascript",body="")
  if path.endswith(".json"):return r.fulfill(content_type="application/json",body="{}")
  return r.fulfill(status=404,body="")
 page.route("**/*",route)
 try:
  page.goto("https://gyste.test/?mockmode="+mode+"&chat=00000000-0000-4000-8000-000000000002",wait_until="domcontentloaded")
  page.wait_for_function('document.querySelector("[data-call-audio]")?.disabled===false',timeout=8000)
  scenario(page)
  assert not problems, problems
 except Exception:
  print("DOM tail",page.locator("body").inner_text()[:2500],"errors",problems)
  raise
 finally:page.close()
def race(page,expect):
 page.locator("[data-call-audio]").click()
 page.wait_for_function("writes.length>=1")
 page.locator("[data-call-end]").click()
 page.wait_for_function('document.querySelector("[data-call-audio]")?.disabled===false')
 page.locator("[data-call-audio]").click()
 page.wait_for_function("writes.length>=3",timeout=6000)
 if expect:page.wait_for_function("guard.includes('duplicate')",timeout=5000)
 else:page.wait_for_function("committed.length===2",timeout=5000)
 writes=page.evaluate("writes"); guard=page.evaluate("guard");
 if expect:assert page.evaluate("committed")==[writes[0]["id"]]
 assert [x["fn"].split("_")[-1] for x in writes]==["create","cancel","create"], writes
 assert writes[0]["id"]==writes[1]["id"]!=writes[2]["id"], writes
 assert guard==expect,(guard,writes)
 if not expect: assert page.locator("[data-call-persistence]").inner_text()==""
 print("race",expect or "candidate pass",[(x["fn"].split("_")[-1],round(x["t"])) for x in writes])
def failure(page,hasWarning):
 page.locator("[data-call-audio]").click()
 page.wait_for_function("writes.length>=1")
 if hasWarning: page.wait_for_function('document.querySelector("[data-call-persistence]")?.textContent.includes("podría no sonar")',timeout=5000)
 else: assert page.locator("[data-call-persistence]").count()==0
 assert "raw-private-record" not in page.locator("body").inner_text()
 print("failure",hasWarning)
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=args.chromium,headless=True,args=["--no-sandbox","--disable-dev-shm-usage","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
 if base is not None:run(br,base,"race",lambda p:race(p,["missing","duplicate"]))
 run(br,new,"race",lambda p:race(p,[]))
 if base is not None:run(br,base,"fail",lambda p:failure(p,False))
 run(br,new,"fail",lambda p:failure(p,True))
 br.close()
