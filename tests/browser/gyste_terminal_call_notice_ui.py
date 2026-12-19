"""Real Chromium, exact GYSTE HTML with synthetic auth, backend, bell and OS notices.

python tests/browser/gyste_terminal_call_notice_ui.py [--chromium PATH]            (regresión: index.html actual)
python tests/browser/gyste_terminal_call_notice_ui.py BASE_HTML CANDIDATE_HTML [CHROMIUM]  (comparación histórica)
Every HTTP request stays intercepted. This does not send push or prove Android sound.
"""
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
import os
REPO=Path(__file__).resolve().parents[2]
parser.add_argument("baseline",type=Path,nargs="?")
parser.add_argument("candidate",type=Path,nargs="?")
parser.add_argument("chromium_pos",nargs="?")
parser.add_argument("--chromium",default=None)
args=parser.parse_args()
args.chromium=args.chromium or args.chromium_pos or os.environ.get("GYSTE_CHROMIUM_EXE") or "/opt/pw-browsers/chromium"
if args.baseline and not args.candidate:parser.error("CANDIDATE_HTML requerido con BASE_HTML")
if not args.baseline:args.candidate=REPO/"index.html"

mock=r'''
(()=>{
 const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const uid=id(1), from=id(2), deviceId=id(20);
 const user={id:uid,email:"qa@example.test",user_metadata:{}},session={user,access_token:"synthetic"};
 const profiles=[{user_id:uid,display_name:"QA A",username:"qa_a"},{user_id:from,display_name:"QA B",username:"qa_b"}];
 const qa=window.qa={id,uid,from,deviceId,closed:[],notes:[],row:null,pulses:0,stops:0,checks:0,vibrations:[],lookup:null,hold:false};
 qa.make=(n,opts={})=>{
  const callId=id(n),dest={callId,from:opts.from||from,expiresAt:opts.exp||Date.now()+25000,type:opts.type||"call"};
  return {tag:opts.tag||"gyste-call-"+callId,data:{uid:opts.uid||uid,deviceId:opts.device||deviceId,dest},closed:false,close(){this.closed=true;qa.closed.push(n);}};
 };
 qa.callRow=(n,status="pending",opts={})=>({call_id:id(n),caller_id:from,recipient_id:uid,status,video:false,expires_at:new Date(Date.now()+25000).toISOString(),...opts});
 Object.defineProperty(navigator.serviceWorker,"getRegistration",{configurable:true,value:async()=>({getNotifications:async ({tag}={})=>qa.notes.filter(n=>!n.closed&&(!tag||n.tag===tag))})});
 Object.defineProperty(navigator,"vibrate",{configurable:true,value:pattern=>{qa.vibrations.push(pattern);return true;}});
 const fromTable=(table)=>{
  let equals={}, single=false, ids=null;
  const builder=new Proxy({}, {get(obj,key){
   if(key==="then")return (yes,no)=>{
    if(table==="gyste_call_invites"&&ids){
     qa.checks++;
     if(qa.hold)return new Promise(resolve=>{qa.lookup=resolve;}).then(yes,no);
     return Promise.resolve({data:qa.rows.filter(r=>ids.includes(r.call_id)),error:null}).then(yes,no);
    }
    const data=table==="gyste_profiles"?(single?profiles.find(x=>x.user_id===equals.user_id)||profiles[0]:profiles):
     table==="gyste_call_invites"?qa.row:(single?null:[]);
    return Promise.resolve({data,count:0,error:null}).then(yes,no);
   };
   return (...v)=>{if(key==="eq")equals[v[0]]=v[1];if(key==="in")ids=v[1];if(key==="single"||key==="maybeSingle")single=true;return builder;};
  }});return builder;
 };
 const channel=()=>{const c={on:()=>c,subscribe:(fn)=>{queueMicrotask(()=>fn("SUBSCRIBED"));return c;},send:async()=> "ok",unsubscribe:async()=> "ok",track:async()=> "ok",presenceState:()=>({})};return c;};
 const db={rpc:async()=>({data:[],error:null}),from:fromTable,channel,removeChannel:async()=> "ok",realtime:{setAuth:async()=>{}},auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user}}),onAuthStateChange:fn=>{qa.auth=fn;return {};}}};
 qa.rows=[];
 window.supabase={createClient:()=>db};
})();
'''
bell=r'''
export const PHONE_BELL_REPEAT_MS=200;
export const preparePhoneBell=async()=>{};
export const playPhoneBell=(ctx,nodes)=>{
 if(nodes.size)return;
 qa.pulses++;
 const node={stop(){qa.stops++;}};
 nodes.add(node);
 return true;
};
'''
engine=r'''export function mountGysteGroupCalls(){return {busy:()=>false,dispose(){}};}'''

def run(browser, content, scenario):
 page=browser.new_page(viewport={"width":390,"height":844})
 problems=[];page.on("pageerror",lambda e:problems.append(str(e)))
 def route(r):
  url=r.request.url; path=url.split("?")[0].split("/")[-1]
  if "supabase-js" in url:
   return r.fulfill(content_type="text/javascript",body=mock)
  if path=="gyste-call-bell-v01.mjs":return r.fulfill(content_type="text/javascript",body=bell)
  if path=="gyste-calls-v02.mjs":return r.fulfill(content_type="text/javascript",body=engine)
  if not path and url.startswith("https://gyste.test/"):return r.fulfill(content_type="text/html; charset=utf-8",body=content)
  if path.endswith(".js"):return r.fulfill(content_type="text/javascript",body="")
  if path.endswith(".json"):return r.fulfill(content_type="application/json",body="{}")
  return r.fulfill(status=404,body="")
 page.route("**/*",route)
 try:
  page.goto("https://gyste.test/?chat=00000000-0000-4000-8000-000000000002",wait_until="domcontentloaded")
  page.wait_for_function('typeof gysteWarmCallReadyUid!=="undefined"&&gysteWarmCallReadyUid===window.qa.uid',timeout=8000)
  page.evaluate('''async()=>await pushDeviceStore(true,{uid:qa.uid,deviceId:qa.deviceId,preview:false})''')
  scenario(page)
  assert not problems, problems
 except Exception:
  print("DOM tail",page.locator("body").inner_text()[:2500],"errors",problems)
  raise
 finally:page.close()

def tag_isolation(page,candidate):
 page.evaluate('''()=>{
  qa.notes=[qa.make(4),qa.make(5),qa.make(6,{device:qa.id(99)}),qa.make(7,{uid:qa.id(99)}),qa.make(8,{type:"chat"}),qa.make(9,{tag:"gyste-other"}),qa.make(10)];
  qa.rows=[qa.callRow(4,"cancelled"),qa.callRow(5),qa.callRow(10,"rejected",{caller_id:qa.id(99)})];
 }''')
 if candidate:page.evaluate("gysteReconcileCallNotices(qa.uid)")
 else:page.wait_for_timeout(350)
 assert page.evaluate("qa.closed")==([4] if candidate else [])
 print("tag isolation", "candidate: closes only exact local call" if candidate else "before: leaves cancelled notice displayed")

def audible_banner(page,candidate):
 page.locator("body").click(position={"x":3,"y":3})
 page.evaluate('''async()=>{
  gysteCallAudioContext={state:"running"}; qa.row=qa.callRow(4);qa.notes=[qa.make(4),qa.make(5)];await gystePollForegroundCall();
 }''')
 page.wait_for_function("qa.pulses>=1")
 assert page.locator("#gyste-foreground-call").is_visible()
 page.evaluate('''()=>{
  document.querySelector("#gyste-chat-calls").dispatchEvent(new CustomEvent("gyste-call-rejected",{detail:{id:qa.id(4),peer:qa.from}}));
 }''')
 if candidate:
  page.wait_for_function("qa.closed.length===1")
  assert page.evaluate("qa.closed")==[4] and page.evaluate("qa.stops===1&&qa.vibrations.at(-1)===0")
  assert page.locator("#gyste-foreground-call").count()==0
  page.evaluate("gystePollForegroundCall()")
  assert page.locator("#gyste-foreground-call").count()==0
 else:
  assert page.locator("#gyste-foreground-call").is_visible() and page.evaluate("qa.closed.length===0&&qa.stops===0")
 print("in-app ringtone", "candidate: stops and does not reopen" if candidate else "before: ignored local rejection while fetched row still pending")

def late_login(page):
 page.evaluate('''()=>{
  qa.notes=[qa.make(4),qa.make(5,{uid:qa.id(3),device:qa.id(21)})];
  qa.hold=true;window.verifyOld=gysteReconcileCallNotices(qa.uid);
 }''')
 page.wait_for_function("typeof qa.lookup==='function'")
 page.evaluate('''async()=>{
  qa.auth("SIGNED_OUT",null);
  await pushDeviceStore(true,{uid:qa.id(3),deviceId:qa.id(21)});
  qa.lookup({data:[qa.callRow(4,"accepted")],error:null});
  await window.verifyOld;
 }''')
 assert page.evaluate("qa.closed.length===0")
 print("late account/device switch: no notifications closed")

with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=args.chromium,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
 new=args.candidate.read_text()
 assert "gysteReconcileCallNotices" in new
 base=args.baseline.read_text() if args.baseline else None
 if base is not None:
  assert "gysteReconcileCallNotices" not in base
  run(br,base,lambda p:tag_isolation(p,False))
 run(br,new,lambda p:tag_isolation(p,True))
 if base is not None:run(br,base,lambda p:audible_banner(p,False))
 run(br,new,lambda p:audible_banner(p,True))
 run(br,new,late_login)
 br.close()
