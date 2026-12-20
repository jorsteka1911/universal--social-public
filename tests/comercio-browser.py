"""r162 · Comercio in real Chromium with the real index.html and module (Supabase replaced by a local stub that mimics
the B1 RLS rules: other people's inactive products are never returned). Checks: tagged products show under the post and
as a pin on the photo, the product sheet opens safe contact links only (a javascript: link stored in the database is never
rendered), I can tag my own photo by tapping it, the owner catalog validates links and saves/ hides products, the public
catalog of another business loads on demand, and nothing else is written. GYSTE_CHROMIUM_EXE optional."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]

old='const comments='
assert old in stub
stub=stub.replace(old,r'''
const BZ_ME="11111111-1111-4111-8111-111111111111",BZ_SEC="22222222-2222-4222-8222-222222222222";
const PR_JAM="33333333-3333-4333-8333-333333333331",PR_OFF="33333333-3333-4333-8333-333333333332",PR_BAD="33333333-3333-4333-8333-333333333333",PR_MINE="33333333-3333-4333-8333-333333333334";
const P_OWN="44444444-4444-4444-8444-444444444441",P_SEC="44444444-4444-4444-8444-444444444442";
entries.push({id:P_OWN,user_id:uid,content:"Mis pulseras nuevas",likes:0,audience:"public",media_url:"https://comercio-fixture.test/foto.svg",media_type:"image/png",created_at:new Date(2026,2,2).toISOString()});
entries.push({id:P_SEC,user_id:second,content:"Mermelada casera de guayaba",likes:0,audience:"public",media_url:null,media_type:null,created_at:new Date(2026,2,1).toISOString()});
const businesses=[{id:BZ_ME,owner_id:uid,name:"Pulseras Prueba",category:"artesania",city:"Matanzas",description:"Hechas a mano",status:"approved",created_at:new Date(2026,1,1).toISOString()},{id:BZ_SEC,owner_id:second,name:"Dulces Seguido",category:"comercio",city:"La Habana",description:"Dulces caseros",status:"approved",created_at:new Date(2026,1,2).toISOString()}];
const products=[
 {id:PR_JAM,business_id:BZ_SEC,owner_id:second,title:"Mermelada de guayaba",price_text:"3,00 €",contact_kind:"whatsapp",contact_value:"+5351234567",active:true,created_at:new Date(2026,2,1).toISOString()},
 {id:PR_OFF,business_id:BZ_SEC,owner_id:second,title:"Producto retirado secreto",price_text:"1 CUP",contact_kind:"whatsapp",contact_value:"+5351234567",active:false,created_at:new Date(2026,2,1).toISOString()},
 {id:PR_BAD,business_id:BZ_SEC,owner_id:second,title:"Enlace trampa",price_text:"",contact_kind:"enlace",contact_value:"javascript:alert(document.cookie)",active:true,created_at:new Date(2026,2,1).toISOString()},
 {id:PR_MINE,business_id:BZ_ME,owner_id:uid,title:"Pulsera de semillas",price_text:"5,00 €",contact_kind:"mensaje_gyste",contact_value:null,active:true,created_at:new Date(2026,2,1).toISOString()}];
products.push({id:"33333333-3333-4333-8333-333333333335",business_id:BZ_ME,owner_id:uid,title:"Precio anterior",price_text:"Consultar en tienda",contact_kind:"mensaje_gyste",contact_value:null,active:true,created_at:new Date(2026,1,1).toISOString()});
const tags=[{post_id:P_SEC,product_id:PR_JAM,owner_id:second,media_index:0,x:null,y:null,hidden:false},{post_id:P_SEC,product_id:PR_OFF,owner_id:second,media_index:0,x:null,y:null,hidden:false},{post_id:P_SEC,product_id:PR_BAD,owner_id:second,media_index:0,x:null,y:null,hidden:false}];
let seq=0;
const comments=''',1)
stub=stub.replace('window.qa={','window.qa={writes:[],reads:{},',1)
old='q.insert=(data)=>{q.wrote=data;return q;};'
assert old in stub
stub=stub.replace(old,old+'q.update=(data)=>{q.patch=data;return q;};q.delete=()=>{q.deleting=true;return q;};')
old='q.then=async(resolve,reject)=>{let data=[];'
assert old in stub
stub=stub.replace(old,old+r'''
   qa.reads[table]=(qa.reads[table]||0)+1;
   if(q.wrote||q.patch||q.deleting)qa.writes.push([table,q.wrote?"insert":q.patch?"update":"delete",q.wrote||q.patch||null]);
   const match=x=>Object.entries(q.filters).every(([k,v])=>x[k]===v)&&(!q.infilter||q.infilter[1].includes(x[q.infilter[0]]));
   const fin=list=>resolve({data:q.one?list[0]??null:list,error:null});
   if(table==="gyste_businesses"&&!q.wrote&&!q.patch)return fin(businesses.filter(match));
   if(table==="gyste_products"){
    const visible=x=>x.owner_id===uid||(x.active&&businesses.some(b=>b.id===x.business_id&&b.status==="approved"));
    if(q.wrote){const r={id:"55555555-5555-4555-8555-"+String(++seq).padStart(12,"0"),owner_id:uid,created_at:new Date().toISOString(),price_text:null,contact_value:null,active:true,...q.wrote};products.unshift(r);return fin([r]);}
    if(q.patch){const rows=products.filter(x=>match(x)&&x.owner_id===uid);rows.forEach(r=>Object.assign(r,q.patch));return fin(rows);}
    return fin(products.filter(x=>visible(x)&&match(x)));
   }
   if(table==="gyste_post_tags"){
    if(q.wrote){if(tags.some(t=>t.post_id===q.wrote.post_id&&t.product_id===q.wrote.product_id))return resolve({error:{code:"23505"}});tags.push({owner_id:uid,hidden:false,...q.wrote});return resolve({data:null,error:null});}
    if(q.patch){const rows=tags.filter(t=>match(t)&&t.owner_id===uid);rows.forEach(r=>Object.assign(r,q.patch));return fin(rows);}
    const vis=new Set(products.filter(x=>x.owner_id===uid||x.active).map(x=>x.id));
    return fin(tags.filter(t=>match(t)&&(t.owner_id===uid||(!t.hidden&&vis.has(t.product_id)))));
   }''')
old='if(table==="posts")data=entries.filter(x=>!q.filters.id||x.id===q.filters.id);'
assert old in stub
stub=stub.replace(old,'if(table==="posts")data=entries.filter(x=>(!q.filters.id||x.id===q.filters.id)&&(!q.infilter||q.infilter[0]!=="id"||q.infilter[1].includes(x.id)));')

SVG=b'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#2a6f63"/><circle cx="200" cy="150" r="60" fill="#f3d36b"/></svg>'
types={'.mjs':'application/javascript','.js':'application/javascript','.webp':'image/webp','.vtt':'text/vtt'}
P_OWN="44444444-4444-4444-8444-444444444441";P_SEC="44444444-4444-4444-8444-444444444442";BZ_SEC="22222222-2222-4222-8222-222222222222"

def N(x):return str(x).replace('\xa0',' ').replace('\u202f',' ')
def check(b,width):
 ctx=b.new_context(viewport={"width":width,"height":820},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 popups=[];page.on("popup",lambda p:popups.append(p.url))
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.split('?')[0]=='https://comercio-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  if path=='/api/fx':return r.fulfill(body='{"base":"EUR","date":"2026-12-18","rates":{"USD":"1.0412"},"source":"Banco Central Europeo"}',content_type='application/json')
  if url.startswith('https://comercio-fixture.test/foto.svg'):return r.fulfill(body=SVG,content_type='image/svg+xml')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and f.parent==repo:return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://comercio-fixture.test/')
 page.locator('.home-tabs').first.wait_for(timeout=10000)
 # 1 · tags under someone else's post: active product shown, inactive one never
 sec=page.locator(f'article[data-post-card="{P_SEC}"]');sec.wait_for(timeout=10000)
 strip=sec.locator('.gyste-tag-strip');strip.wait_for(timeout=10000)
 t=N(strip.inner_text())
 assert 'Mermelada de guayaba' in t and '3,00 €' in t,t
 assert 'Producto retirado secreto' not in page.content(),"inactive product must not reach the page"
 # 2 · product sheet: safe WhatsApp link
 strip.locator('button:has-text("Mermelada")').click()
 sheet=page.locator('#gyste-product-sheet');sheet.wait_for(timeout=5000)
 a=sheet.locator('a.primary');href=a.get_attribute('href')
 assert href.startswith('https://wa.me/5351234567?text='),href
 assert 'noopener' in a.get_attribute('rel') and a.get_attribute('target')=='_blank'
 st=N(sheet.inner_text())
 assert 'Dulces Seguido' in st and 'no procesa pagos' in st and '3,00 €' in st and '≈ 3,12 $' in st and '18/12/2026' in st and 'Comisión de GYSTE: 0 €' in st,st
 if environ.get("GYSTE_SHOTS"):page.screenshot(path=environ["GYSTE_SHOTS"]+f"/comercio-ficha-{width}.png")
 sheet.locator('[data-com-close]').click();sheet.wait_for(state='detached',timeout=5000)
 # 3 · a javascript: link stored in the database is never rendered
 strip.locator('button:has-text("Enlace trampa")').click();sheet.wait_for(timeout=5000)
 assert 'no tiene un contacto válido' in sheet.inner_text()
 assert sheet.locator('a').count()==0
 assert page.evaluate('[...document.querySelectorAll("a[href]")].every(a=>!/^\\s*(javascript|data|vbscript):/i.test(a.getAttribute("href")))')
 sheet.locator('[data-com-close]').click();sheet.wait_for(state='detached',timeout=5000)
 # 4 · tag my product on my own photo by tapping it
 own=page.locator(f'article[data-post-card="{P_OWN}"]');own.wait_for(timeout=10000)
 own.scroll_into_view_if_needed();own.locator('img.media').first.scroll_into_view_if_needed()
 page.wait_for_function('[...document.querySelectorAll("article[data-post-card=\\"%s\\"] img.media")].some(i=>i.naturalWidth>0)'%P_OWN,timeout=10000)
 own.locator('details.post-menu summary').click()
 own.locator('[data-com-tag-menu]').click()
 dlg=page.locator('#gyste-tag-dialog');dlg.wait_for(timeout=5000)
 img=dlg.locator('[data-tag-picker] img');img.wait_for(timeout=5000)
 page.wait_for_function('document.querySelector("#gyste-tag-dialog [data-tag-picker] img").naturalWidth>0',timeout=5000)
 box=img.bounding_box();page.mouse.click(box["x"]+box["width"]*0.25,box["y"]+box["height"]*0.5)
 assert dlg.locator('[data-tag-marker]').is_visible()
 if environ.get("GYSTE_SHOTS"):page.screenshot(path=environ["GYSTE_SHOTS"]+f"/comercio-etiquetar-{width}.png")
 dlg.locator('[data-tag-save]').click();dlg.wait_for(state='detached',timeout=5000)
 w=[x for x in page.evaluate('qa.writes') if x[0]=='gyste_post_tags']
 assert len(w)==1 and w[0][1]=='insert' and w[0][2]['post_id']==P_OWN and abs(w[0][2]['x']-0.25)<0.03 and abs(w[0][2]['y']-0.5)<0.03,w
 assert set(w[0][2])=={'post_id','product_id','media_index','x','y'},w
 own.locator('.gyste-tag-pin').wait_for(timeout=5000)
 assert 'Pulsera de semillas' in own.locator('.gyste-tag-strip').inner_text()
 if environ.get("GYSTE_SHOTS"):own.scroll_into_view_if_needed();page.screenshot(path=environ["GYSTE_SHOTS"]+f"/comercio-publicacion-{width}.png")
 # existing post features still wired
 sec.locator('[data-comments]').click();page.locator(f'#comments-{P_SEC}').wait_for(state='visible',timeout=5000)
 # 5 · owner catalog in Negocios
 page.evaluate('goTab("business",null,true)')
 slot=page.locator('#gyste-catalog-slot [data-com-form]');slot.wait_for(timeout=10000)
 page.locator('#gyste-catalog-slot [data-com-list] .gyste-product').first.wait_for(timeout=5000)
 before=len(page.evaluate('qa.writes'))
 slot.locator('[data-com-title]').fill('Collar artesanal')
 slot.locator('[data-com-price]').fill('8,5')
 slot.locator('[data-com-currency]').select_option('USD')
 slot.locator('[data-com-kind]').select_option('enlace')
 slot.locator('[data-com-value]').fill('javascript:alert(1)')
 slot.locator('[data-com-save]').click()
 assert 'https://' in slot.locator('[data-com-status]').inner_text()
 assert len(page.evaluate('qa.writes'))==before,"invalid link must not be saved"
 slot.locator('[data-com-value]').fill('https://pulseras.example/collar')
 slot.locator('[data-com-save]').click()
 page.locator('#gyste-catalog-slot .gyste-product:has-text("Collar artesanal")').wait_for(timeout=5000)
 ins=[x for x in page.evaluate('qa.writes') if x[0]=='gyste_products' and x[1]=='insert']
 assert len(ins)==1 and ins[0][2]['contact_value']=='https://pulseras.example/collar' and N(ins[0][2]['price_text'])=='8,50 $' and set(ins[0][2])=={'business_id','title','price_text','contact_kind','contact_value','active'},ins
 card=page.locator('#gyste-catalog-slot .gyste-product:has-text("Collar artesanal")')
 card.locator('[data-com-toggle]').click()
 page.locator('#gyste-catalog-slot .gyste-product.off:has-text("Collar artesanal")').wait_for(timeout=5000)
 up=[x for x in page.evaluate('qa.writes') if x[0]=='gyste_products' and x[1]=='update']
 assert up and up[-1][2]=={'active':False},up
 if environ.get("GYSTE_SHOTS"):page.locator('#gyste-catalog-slot').scroll_into_view_if_needed();page.screenshot(path=environ["GYSTE_SHOTS"]+f"/comercio-catalogo-{width}.png")
 # 5b · round trip: grouping, cents and selected currency survive a title-only edit.
 def entry(name):return page.locator('#gyste-catalog-slot .gyste-product').filter(has_text=name)
 def history():return [w for w in page.evaluate('qa.writes') if w[0]=='gyste_products']
 for cur,symbol in [('EUR','€'),('USD','$')]:
  title='Precio agrupado '+cur
  slot.locator('[data-com-title]').fill(title)
  slot.locator('[data-com-price]').fill('12345,67')
  slot.locator('[data-com-currency]').select_option(cur)
  slot.locator('[data-com-save]').click()
  entry(title).wait_for(timeout=5000)
  price=N(history()[-1][2]['price_text'])
  assert price=='12.345,67 '+symbol,price
  assert '≈' in N(entry(title).inner_text()),"expected equivalent for a stored grouped price"
  entry(title).locator('[data-com-edit]').click()
  assert slot.locator('[data-com-price]').input_value()=='12345,67'
  assert slot.locator('[data-com-currency]').input_value()==cur
  slot.locator('[data-com-title]').fill(title+' editado')
  slot.locator('[data-com-save]').click()
  entry(title+' editado').wait_for(timeout=5000)
  assert 'price_text' not in history()[-1][2],history()[-1]
  assert price in N(entry(title+' editado').inner_text())
  page.evaluate('goTab("appearance",null,true)')
  page.locator('#gyste-moneda-setting').wait_for(timeout=10000)
  page.evaluate('goTab("business",null,true)')
  entry(title+' editado').wait_for(timeout=10000)
  entry(title+' editado').locator('[data-com-edit]').click()
  assert slot.locator('[data-com-price]').input_value()=='12345,67'
  assert slot.locator('[data-com-currency]').input_value()==cur
  slot.locator('[data-com-cancel]').click()
 entry('Precio anterior').locator('[data-com-edit]').click()
 assert 'Consultar en tienda' in slot.locator('[data-com-legacy]').inner_text()
 slot.locator('[data-com-title]').fill('Precio histórico editado')
 slot.locator('[data-com-save]').click()
 entry('Precio histórico editado').wait_for(timeout=5000)
 assert 'price_text' not in history()[-1][2] and 'Consultar en tienda' in entry('Precio histórico editado').inner_text()
 entry('Precio histórico editado').locator('[data-com-edit]').click()
 slot.locator('[data-com-remove]').check()
 slot.locator('[data-com-save]').click()
 page.wait_for_function("qa.writes.at(-1)?.[2]?.price_text === null")
 assert 'CUP' not in slot.locator('[data-com-currency]').inner_text()
 # currency setting: USD first, then the product sheet shows dollars first
 page.evaluate('goTab("appearance",null,true)')
 page.locator('#gyste-fx-status:has-text("1 € = 1,0412 $")').wait_for(timeout=10000)
 assert '18/12/2026' in N(page.locator('#gyste-fx-status').inner_text())
 page.locator('[data-moneda="USD"]').click()
 assert page.locator('[data-moneda="USD"]').get_attribute('aria-pressed')=='true'
 if environ.get("GYSTE_SHOTS"):page.locator('#gyste-moneda-setting').scroll_into_view_if_needed();page.screenshot(path=environ["GYSTE_SHOTS"]+f"/moneda-ajuste-{width}.png")
 page.evaluate('goTab("business",null,true)')
 # 6 · public catalog of another business loads only when tapped
 reads=page.evaluate('qa.reads.gyste_products||0')
 btn=page.locator(f'[data-business-catalog="{BZ_SEC}"]');btn.wait_for(timeout=5000)
 assert page.evaluate('qa.reads.gyste_products||0')==reads,"no catalog download before tapping"
 btn.click();boxc=btn.locator('xpath=following-sibling::div[contains(@class,"gyste-catalog-box")]')
 boxc.locator('.gyste-product').first.wait_for(timeout=5000)
 txt=N(boxc.inner_text());assert 'Mermelada de guayaba' in txt and 'retirado secreto' not in txt,txt
 assert '≈ 3,12 $' in txt and '3,00 € (precio del negocio)' in txt,txt
 # 6b · r198 share a business: link to its card, nothing written
 page.evaluate('window.__shared=[];Object.defineProperty(navigator,"share",{configurable:true,value:async d=>{window.__shared.push(d);}})')
 sb=page.locator(f'[data-business-share="{BZ_SEC}"]');sb.click();page.wait_for_function('window.__shared.length===1',timeout=5000)
 d=page.evaluate('window.__shared[0]')
 assert d['url']=='https://gyste2025.vercel.app/?negocio='+BZ_SEC and 'Dulces Seguido' in d['text'] and 'La Habana' in d['text'],d
 assert sb.bounding_box()['height']>=40
 # [romper] without share menu or clipboard → WhatsApp link, once, even with a double tap
 page.evaluate('Object.defineProperty(navigator,"share",{configurable:true,value:undefined});Object.defineProperty(navigator,"clipboard",{configurable:true,value:undefined});window.__opened=[];window.open=u=>{window.__opened.push(u);return null;}')
 sb.dblclick();page.wait_for_function('window.__opened.length>=1',timeout=5000);page.wait_for_timeout(400)
 op=[u for u in page.evaluate('window.__opened') if str(u).startswith('https:')];assert len(op)==1 and op[0].startswith('https://wa.me/?text=') and BZ_SEC in op[0],op
 # 6c · r201 map link: only city + name, opens a new tab, no write
 ml=page.locator(f'[data-business-id="{BZ_SEC}"] .business-map-link')
 assert ml.count()==1 and ml.get_attribute('href')=='https://www.google.com/maps/search/?api=1&query=Dulces%20Seguido%2C%20La%20Habana',ml.get_attribute('href')
 assert ml.get_attribute('target')=='_blank' and 'noopener' in ml.get_attribute('rel') and ml.bounding_box()['height']>=40
 # 7 · nothing else written, no errors, no sideways scroll
 tables={x[0] for x in page.evaluate('qa.writes')}
 assert tables<= {'gyste_products','gyste_post_tags'},tables
 assert not any(x[1]=='delete' for x in page.evaluate('qa.writes'))
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"no sideways scroll"
 assert not popups,popups
 assert not errs,errs
 # 8 · r198 deep link ?negocio= opens Negocios on that card; [romper] unknown or malformed id
 page.goto('https://comercio-fixture.test/?negocio='+BZ_SEC)
 page.locator(f'[data-business-id="{BZ_SEC}"].business-card-focus').wait_for(timeout=10000)
 assert 'negocio=' not in page.url,page.url
 page.goto('https://comercio-fixture.test/?negocio=99999999-9999-4999-8999-999999999999')
 page.locator('text=Esa ficha no está publicada').first.wait_for(timeout=10000)
 page.goto('https://comercio-fixture.test/?negocio=%3Cscript%3E')
 page.locator('.home-tabs').first.wait_for(timeout=10000)
 assert page.locator('.business-card-focus').count()==0 and 'negocio=' not in page.url
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (320,390,1280):check(b,w)
 finally:b.close()
