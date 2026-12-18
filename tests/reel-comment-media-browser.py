"""Local isolated smoke: install Playwright + Chromium, Pillow and ffmpeg, then run
python tests/reel-comment-media-browser.py from a checkout. Optional environment:
GYSTE_CHROMIUM_EXE and GYSTE_INDEX. All network requests are intercepted.
No production credentials, data or writes.
"""
from pathlib import Path
from PIL import Image
from os import environ
from tempfile import TemporaryDirectory
from subprocess import run
from playwright.sync_api import sync_playwright
work=TemporaryDirectory()
root=Path(work.name)
html=Path(environ.get("GYSTE_INDEX", Path(__file__).resolve().parents[1] / "index.html"))
run(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=15","-t","18","-c:v","libvpx","-deadline","realtime","-threads","2","-y",str(root/"sample.webm")],check=True)
Image.new('RGB',(16,16),'red').save(root/'animated.gif',save_all=True,append_images=[Image.new('RGB',(16,16),'blue')],duration=100,loop=0)
portrait=Image.new('RGB',(16,12),'green'); orientation=portrait.getexif(); orientation[274]=6; portrait.save(root/'rotated.jpg',exif=orientation)
stub=r'''
const uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const second="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const user={id:uid,email:"fixture@example.invalid"};
const profile={user_id:uid,display_name:"Perfil de prueba",username:"prueba",email:user.email};
const entries=["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222"].map((id,i)=>({id,user_id:uid,content:"Vídeo "+(i+1),likes:0,audience:"public",media_url:"https://reels-fixture.test/sample.webm",media_type:"video/webm",created_at:new Date(2026,1,i+1).toISOString()}));
const hearts=new Map();
const comments=Array.from({length:44},(_,i)=>({id:"00000000-0000-4000-8000-"+String(i).padStart(12,"0"),user_id:uid,content:"Comentario "+i,parent_comment_id:null,created_at:new Date(2026,0,i+1).toISOString()}));
window.qa={delay:0,failRead:false,failInsert:false,ids:[],limits:[],parents:[],missingReplyColumn:false};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:{user,access_token:"fixture"}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 from(table){const q={filters:{},sort:[],head:false,count:undefined};
  for(const name of ["or","neq","ilike","gt","in","lt","filter","contains","is","range"])q[name]=()=>q;
  q.select=(fields,opt)=>{q.fields=fields;q.head=opt?.head===true;return q};
  q.order=(key,opt)=>{q.sort.push([key,opt?.ascending!==false]);return q;};
  q.limit=(n)=>{q.max=n;return q};
  q.eq=(k,v)=>{q.filters[k]=v;return q;};
  q.insert=(data)=>{q.wrote=data;return q;};
  q.maybeSingle=q.single=()=>{q.one=true;return q;};
  q.then=async(resolve,reject)=>{let data=[];
   if(table==="gyste_profiles")data=[profile];
   if(table==="posts")data=entries.filter(x=>!q.filters.id||x.id===q.filters.id);
   if(table==="gyste_comments"){
    if(q.wrote){if(qa.failInsert)return resolve({error:{code:"fixture"}});qa.ids.push(q.wrote.post_id);qa.parents.push(q.wrote.parent_comment_id??null);qa.last=q.wrote;comments.unshift({...q.wrote,id:q.wrote.id??"ffffffff-ffff-4fff-8fff-ffffffffffff",created_at:new Date().toISOString()});return resolve({data:null,error:null});}
    if(qa.missingReplyColumn&&q.fields?.includes("parent_comment_id"))return resolve({error:{code:"42703"}});
    qa.limits.push(q.max??null);
    if(qa.delay)await new Promise(r=>setTimeout(r,qa.delay));
    if(qa.failRead){qa.failRead=false;return resolve({error:{code:"fixture"}});}
    data=q.filters.post_id===entries[1].id?[...comments]:[];
   }
   for(const [key,asc] of q.sort.slice().reverse())data.sort((a,b)=>a[key]===b[key]?0:(a[key]>b[key]?1:-1)*(asc?1:-1));
   if(q.max)data=data.slice(0,q.max);
   return resolve({data:q.head?null:q.one?data[0]??null:data,error:null,count:q.head?0:undefined});
  };
  return q;
 },
 storage:{from:()=>({upload:async(path,file,options)=>{qa.upload={path,size:file.size,type:options.contentType,upsert:options.upsert};return {data:{path},error:null};}})},
 channel:()=>({on(){return this},subscribe(){return this},unsubscribe(){},send:async()=>{}}),
 removeChannel:async()=>{},
 rpc:async(name,args)=>{
  const state=id=>({comment_id:id,liked:hearts.get(id)===true,hearts:hearts.get(id)===true?1:0});
  if(name==="gyste_reel_comment_heart_state")return {data:args.p_comment_ids.map(state),error:null};
  if(name==="gyste_reel_comment_heart_set"){hearts.set(args.p_comment_id,args.p_liked);return {data:[state(args.p_comment_id)],error:null};}
  return {data:[],error:null};
 }
})};
'''
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'), args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
 for width in [320,390]:
  context=browser.new_context(viewport={"width":width,"height":730},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block')
  page=context.new_page()
  errs=[]
  page.on("pageerror",lambda e: errs.append(str(e)))
  def route(r):
   url=r.request.url
   if 'supabase-js' in url:r.fulfill(body=stub,content_type='application/javascript')
   elif '/storage/v1/object/authenticated/gyste-reel-comment-media/' in url:
    headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'authorization, apikey'}
    if r.request.method=='OPTIONS':r.fulfill(status=204,body='',headers=headers)
    else:
     assert r.request.headers.get('authorization')=='Bearer fixture'
     path,mt=('rotated.jpg','image/jpeg') if url.endswith('.jpg') else ('animated.gif','image/gif')
     r.fulfill(body=(root/path).read_bytes(),content_type=mt,headers=headers)
   elif url.split('?',1)[0].endswith('/gyste-reel-comment-hearts-v01.mjs'):
    r.fulfill(body=(html.parent/'gyste-reel-comment-hearts-v01.mjs').read_bytes(),content_type='application/javascript')
   elif url.endswith('sample.webm'):r.fulfill(body=(root/'sample.webm').read_bytes(),content_type='video/webm')
   elif url=='https://reels-fixture.test/':r.fulfill(body=html.read_bytes(),content_type='text/html')
   else:r.fulfill(body='',content_type='application/javascript')
  page.route('**/*',route)
  page.goto("https://reels-fixture.test/")
  try:
   page.locator('.mobile-nav [data-tab=reels]').click(timeout=5000)
  except Exception:
   print(errs,page.locator('#app').inner_text()[:1000])
   raise
  page.locator('#reelplay').click(timeout=5000)
  page.wait_for_function('document.querySelector("#reelvideo")?.currentTime > .15')
  before=page.locator('#reelvideo').evaluate('(v)=>{window.savedReel=v;return [v.currentTime,v.offsetHeight]}')
  page.evaluate('qa.delay=450')
  page.locator('[data-reel-open-comments]').click()
  page.get_by_text('Cargando comentarios…',exact=True).wait_for()
  assert page.locator('.reel-comments-view').evaluate('(x)=>x.open')
  page.wait_for_function('document.querySelector("#reelvideo").currentTime > '+str(before[0]+0.18))
  assert page.locator('#reelvideo').evaluate('(v)=>v===window.savedReel && !v.paused && v.offsetHeight<'+str(before[1]))
  page.locator('[data-reel-comment-list] .comment').last.wait_for()
  geometry=page.evaluate("""()=>{const v=document.querySelector('#reelvideo'),d=document.querySelector('.reel-comments-view'),s=document.querySelector('.reel-comments-sheet'),l=document.querySelector('[data-reel-comment-list]'),f=document.querySelector('.reel-comments-sheet .commentform');const r=e=>e.getBoundingClientRect();return {top:r(v).top,videoBottom:r(v).bottom,videoWidth:r(v).width,dialogWidth:r(d).width,sheetTop:r(s).top,composerBottom:r(f).bottom,dialogBottom:r(d).bottom,scroll:l.scrollHeight>l.clientHeight,overflow:d.scrollWidth>d.clientWidth,rounded:parseFloat(getComputedStyle(v).borderRadius),sheetRounded:parseFloat(getComputedStyle(s).borderTopLeftRadius),emoji:document.querySelectorAll('.reel-comment-emojis button').length};}""")
  assert 0<geometry["videoWidth"]<geometry["dialogWidth"] and geometry["videoBottom"]<=geometry["sheetTop"],geometry
  assert geometry["rounded"]>=16 and geometry["sheetRounded"]>=24 and geometry["emoji"]==8,geometry
  assert geometry["composerBottom"]<=geometry["dialogBottom"]+1 and geometry["scroll"] and not geometry["overflow"],geometry
  listbox=page.locator('[data-reel-comment-list]')
  listbox.evaluate('(el)=>el.scrollTop=120')
  assert listbox.evaluate('(el)=>el.scrollTop')>0
  if width==390 and environ.get('GYSTE_REEL_SCREENSHOT'):
   listbox.evaluate('(el)=>el.scrollTop=0')
   page.screenshot(path=environ['GYSTE_REEL_SCREENSHOT'],animations='disabled')
  assert page.locator('[data-reel-comment-list] .comment').count()==20
  page.get_by_role('button',name='Ver comentarios anteriores').click()
  page.wait_for_function('document.querySelectorAll("[data-reel-comment-list] .comment").length === 40')
  assert page.evaluate('qa.limits')==[21,41]
  composer=page.get_by_role('textbox',name='Escribe un comentario')
  first_comment=page.locator('[data-reel-comment-list] .comment').first
  reply=first_comment.get_by_role('button',name='Responder',exact=True)
  reply_id=reply.get_attribute("data-reel-reply-to")
  reply.click()
  page.get_by_text('En respuesta a Perfil de prueba',exact=True).wait_for()
  page.get_by_role('button',name='Cancelar respuesta').click()
  assert page.locator('.reel-reply-draft').is_hidden()
  reply.click()
  composer.fill("Hola ")
  page.get_by_role('button',name='Añadir Aplausos').click()
  assert composer.input_value()=='Hola 👏'
  # Desktop viewport resizing exercises the visualViewport handler, not a physical IME.
  page.set_viewport_size({"width":width,"height":225})
  page.wait_for_function('document.querySelector(".reel-comments-view").offsetHeight <= 225')
  assert page.evaluate('document.querySelector("[data-reel-comment-box] input").getBoundingClientRect().bottom <= visualViewport.height + 1')
  page.evaluate('qa.failInsert=true')
  page.locator('.reel-comments-sheet').get_by_role('button',name='Enviar',exact=True).click()
  assert composer.input_value()=='Hola 👏'
  page.evaluate('qa.failInsert=false')
  page.locator('.reel-comments-sheet').get_by_role('button',name='Enviar',exact=True).click()
  page.get_by_text('Comentario publicado.',exact=True).wait_for()
  assert page.evaluate('qa.ids')==['22222222-2222-4222-8222-222222222222']
  assert page.evaluate('qa.parents')==[reply_id]
  assert page.locator('.reel-reply-draft').is_hidden()
  sent=page.locator('[data-reel-comment-list] .comment').first
  assert 'En respuesta a Perfil de prueba' in sent.inner_text()
  assert sent.get_by_role('button',name='Responder',exact=True).count()==0
  page.set_viewport_size({"width":width,"height":730})
  page.locator('.reel-comments-sheet input[accept="image/gif"]').set_input_files(root/'animated.gif')
  page.get_by_text('GIF adjunto',exact=False).wait_for()
  assert not composer.get_attribute('required')
  page.locator('.reel-comments-sheet').get_by_role('button',name='Enviar',exact=True).click()
  page.wait_for_function('qa.last?.content === "[Adjunto de GYSTE]"')
  assert page.evaluate('qa.upload.type==="image/gif" && qa.upload.upsert===false && qa.last.attachment_path===qa.upload.path')
  gif=page.locator('[data-reel-comment-list] .comment').first
  assert '[Adjunto de GYSTE]' not in gif.inner_text()
  assert page.locator('#reelvideo').evaluate('(v)=>v===window.savedReel && !v.paused')
  gif.get_by_role('button',name='Reproducir GIF',exact=True).click()
  gif.get_by_role('img',name='GIF del comentario').wait_for()
  page.wait_for_function('document.querySelector("img.reel-comment-attachment")?.naturalWidth === 16')
  assert composer.get_attribute('required') is not None
  page.locator('.reel-comments-sheet input[accept="image/jpeg,image/png,image/webp"]').set_input_files(root/'rotated.jpg')
  page.get_by_text('Imagen adjunta',exact=False).wait_for()
  page.locator('.reel-comments-sheet').get_by_role('button',name='Enviar',exact=True).click()
  page.wait_for_function('qa.last?.attachment_path?.endsWith(".jpg")')
  photo=page.locator('[data-reel-comment-list] .comment').first
  photo.get_by_role('button',name='Ver imagen',exact=True).click()
  photo.get_by_role('img',name='Imagen del comentario').wait_for()
  heart=photo.get_by_role('button',name='Dar corazón · 0',exact=True)
  heart.click()
  photo.get_by_role('button',name='Quitar corazón · 1',exact=True).wait_for()
  assert page.locator('#reelvideo').evaluate('(v)=>v===window.savedReel && !v.paused')
  page.wait_for_function('document.querySelector("img.reel-comment-attachment")?.naturalWidth === 12 && document.querySelector("img.reel-comment-attachment")?.naturalHeight === 16')
  page.set_viewport_size({"width":730,"height":width})
  assert page.locator('#reelvideo').evaluate('(v)=>v===window.savedReel && !v.paused')
  assert page.locator('.reel-comments-sheet input.field').evaluate('(i)=>i.getBoundingClientRect().bottom<=visualViewport.height+1')
  page.set_viewport_size({"width":width,"height":730})
  composer.fill("Borrador")
  page.keyboard.press('Escape')
  page.wait_for_function('!document.querySelector(".reel-comments-view").open')
  page.set_viewport_size({"width":width,"height":730})
  assert page.locator('#reelvideo').evaluate('(v)=>v===window.savedReel && !v.paused && v.offsetHeight==='+str(before[1]))
  page.evaluate('qa.failRead=true')
  page.locator('[data-reel-open-comments]').click()
  page.get_by_role('button',name='Reintentar',exact=True).click()
  page.locator('[data-reel-comment-list] .comment').first.wait_for()
  assert composer.input_value()=="Borrador"
  page.get_by_role('button',name='Cerrar comentarios',exact=True).click()
  page.once('dialog',lambda dialog:dialog.accept())
  page.locator('#reelnext').click()
  page.evaluate('qa.missingReplyColumn=true')
  page.locator('[data-reel-open-comments]').click()
  page.get_by_text('Sé el primero en comentar.',exact=True).wait_for()
  assert not composer.input_value()
  assert page.locator('[data-reel-comment-list]').get_attribute('data-replies-unsupported')=='true'
  page.get_by_role('button',name='Cerrar comentarios',exact=True).click()
  page.locator('.mobile-nav [data-tab=feed]').click()
  page.locator('[data-comments="22222222-2222-4222-8222-222222222222"]').first.click()
  page.locator('#comments-22222222-2222-4222-8222-222222222222 .comment').last.wait_for()
  assert page.locator('#comments-22222222-2222-4222-8222-222222222222 .comment').count()==47
  page.locator('#comments-22222222-2222-4222-8222-222222222222').get_by_role('button',name='Reproducir GIF',exact=True).click()
  page.locator('#comments-22222222-2222-4222-8222-222222222222').get_by_role('img',name='GIF del comentario').wait_for()
  assert page.evaluate('qa.limits.at(-1)') is None
  assert not errs, errs
  print(f'{width}px PASS: same video and advancing playback, resize and Escape, small viewport composer, bounded paging, emojis, send failure recovery, read retry, draft re-open, different reel isolation plus reply target, cancellation, retained send failure and legacy schema fallback, GIF, EXIF-rotated JPEG and heart on the adjacent control.')
  context.close()
 browser.close()
