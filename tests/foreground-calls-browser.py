"""Exact HTML browser exercise with intercepted backend and actual MP3 decoding."""
import os, re, sys
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
root=Path(os.environ.get("GYSTE_ROOT",Path(__file__).resolve().parents[1])).resolve()
fixture=Path(__file__).with_name('reel-comments-browser.py')
base=fixture.read_text()
stub=base.split("stub=r'''",1)[1].split("'''",1)[0].replace('window.qa={','window.qa={invite:null,dataops:[],blocked:false,').replace('onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})','onAuthStateChange:(fn)=>{qa.auth=fn;return {data:{subscription:{unsubscribe(){}}}}}').replace('q.insert=(data)=>','q.abortSignal=()=>q; q.update=()=>q; q.insert=(data)=>').replace('if(table==="gyste_profiles")data=[profile];','''if(table==="gyste_profiles")data=[profile];
   if(table==="gyste_call_invites"){qa.dataops.push({...q.filters});data=qa.invite&&Object.entries(q.filters).every(([k,v])=>qa.invite[k]===v)?[qa.invite]:[];}
   if(table==="gyste_blocks"&&qa.blocked)data=[{blocked_id:second}];
   ''').replace('subscribe(){return this}','subscribe(cb){if(cb)queueMicrotask(()=>cb("SUBSCRIBED"));return this}').replace('rpc:async()=>({data:[],error:null})','rpc:async(name,params)=>{qa.dataops.push({rpc:name,params});return {data:[],error:null}}')
# Append synthetic row builder. An authenticated pending invitation can arrive
# after boot, without a Web Push subscription or registered worker.
stub+='''
window.qaSet=(opts={})=>{qa.invite={call_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",caller_id:second,recipient_id:uid,video:false,status:"pending",
 expires_at:new Date(Date.now()+43000).toISOString(),...opts};};
'''
which=sys.argv[1] if len(sys.argv)>1 else 'index.html'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('GYSTE_CHROMIUM_EXE'),args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 for sc in (['baseline'] if which=='before.html' else ['open','accept','cancel','blocked','hidden','expired','signout','draft','skew']):
  page=b.new_page(viewport={"width":390,"height":730},is_mobile=True,has_touch=True,permissions=['microphone'],service_workers='block')
  page.add_init_script('''(()=>{window.bell=[];const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){window.bell.push({duration:this.buffer?.duration});return start.call(this,...args);};const stop=AudioBufferSourceNode.prototype.stop;AudioBufferSourceNode.prototype.stop=function(...args){window.bell.push({stop:true});return stop.call(this,...args);};})();''')
  errs=[];page.on('pageerror',lambda e: errs.append(str(e)))
  # r176: teléfono con la hora 2 minutos adelantada (hora puesta a mano).
  if sc=='skew':page.add_init_script('(()=>{const n=Date.now.bind(Date);Date.now=()=>n()+120000;})()')
  def route(r):
   url=r.request.url
   if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
   if url=='https://call-fixture.test/':return r.fulfill(body=(root/which).read_bytes(),content_type='text/html')
   name=urlparse(url).path.lstrip('/')
   if name=='version.json':
    from email.utils import formatdate
    return r.fulfill(body='{}',content_type='application/json',headers={'date':formatdate(usegmt=True)})
   f=(root/name).resolve()
   if f.parent==root and f.suffix=='.mjs' and f.exists():return r.fulfill(body=f.read_bytes(),content_type='application/javascript')
   if f.parent==root/'audio-gyste' and f.suffix=='.mp3':return r.fulfill(body=f.read_bytes(),content_type='audio/mpeg')
   return r.fulfill(body='',content_type='application/javascript')
  page.route('**/*',route);page.goto('https://call-fixture.test/')
  page.locator('.mobile-nav [data-tab=feed]').wait_for()
  page.mouse.click(10,30)
  if sc=='baseline':
   page.evaluate('qaSet()');page.wait_for_timeout(6500)
   assert page.locator('#gyste-foreground-call').count()==0 and not page.evaluate('bell.some(i=>i.duration)')
  else:
   if sc=='blocked':page.evaluate('qa.blocked=true')
   if sc=='hidden':page.evaluate('Object.defineProperty(document,"hidden",{configurable:true,value:true})')
   if sc=='draft':
    page.evaluate('document.body.append(Object.assign(document.createElement("textarea"),{id:"msg",value:"mi borrador"}));window.confirm=()=>false')
   page.evaluate({'expired':'qaSet({expires_at:new Date(Date.now()-1000).toISOString()})','skew':'qaSet({expires_at:new Date(Date.now()-120000+40000).toISOString()})'}.get(sc,'qaSet()'))
   page.evaluate('void gystePollForegroundCall()')
   if sc in ('blocked','hidden','expired'):
    page.wait_for_timeout(500)
    assert page.locator('#gyste-foreground-call').count()==0 and not page.evaluate('bell.some(i=>i.duration)')
   else:
    panel=page.locator('#gyste-foreground-call');panel.wait_for()
    page.wait_for_function('bell.some(x=>x.duration>2&&x.duration<3)')
    assert page.evaluate('qa.dataops.some(o=>o.recipient_id===uid&&o.status==="pending")')
    if sc=='skew':assert page.evaluate('Math.abs(gysteClockSkew+120000)<3000'),page.evaluate('gysteClockSkew')
    if sc in ('open','accept'):
     panel.get_by_role('button',name='📞 Contestar').click()
     panel.wait_for(state='detached')
     page.wait_for_function('qa.dataops.some(o=>o.call_id==="cccccccc-cccc-4ccc-8ccc-cccccccccccc"&&o.caller_id===second)')
     # r174: «Contestar» contesta de verdad (tras verificar la invitación en el servidor).
     page.wait_for_function('qa.dataops.some(o=>o.rpc==="gyste_call_invite_accept"&&o.params.p_call_id===qa.invite.call_id)',timeout=15000)
    elif sc=='cancel':
     page.evaluate('qa.invite.status="cancelled";void gystePollForegroundCall()');panel.wait_for(state='detached')
     assert page.evaluate('bell.some(x=>x.stop)')
    elif sc=='signout':
     page.evaluate('qa.auth("SIGNED_OUT",null)');panel.wait_for(state='detached')
     assert page.evaluate('bell.some(x=>x.stop)')
    elif sc=='draft':
     panel.get_by_role('button',name='📞 Contestar').click();assert panel.count()==1 and page.locator('#msg').input_value()=="mi borrador"
     panel.get_by_role('button',name='Silenciar').click();assert page.evaluate('bell.some(x=>x.stop)')
    if sc not in ('open','accept'):assert not page.evaluate('qa.dataops.some(o=>o.rpc==="gyste_call_invite_accept")')
  assert not errs,errs
  print(sc,"PASS",flush=True);page.close()
