"""r181: página /eliminar-cuenta.html (Chromium 360/390 px). Datos ficticios; no contacta con Supabase."""
from pathlib import Path
from os import environ
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
page_html=(root/"eliminar-cuenta.html").read_bytes()
stub=r'''window.qa={calls:[],status:{mode:null,status:"active"},founder:false,signouts:[]};
window.supabase={createClient:()=>({
 auth:{signInWithPassword:async({email,password})=>password==="buena"?{data:{},error:null}:{data:null,error:{message:"Invalid"}},signOut:async(o)=>{qa.signouts.push(o);return{error:null}},
  getSession:async()=>({data:{session:null},error:null}),
  signInWithOtp:async(a)=>{qa.otp=a;return{data:{},error:null}},
  verifyOtp:async(a)=>a.token==="123456"?{data:{},error:null}:{data:null,error:{message:"bad"}}},
 rpc:async(name,args)=>{qa.calls.push([name,args]);
  if(name==="gyste_account_status")return{data:qa.status,error:null};
  if(name==="gyste_request_account_deletion"){if(qa.founder)return{data:null,error:{message:"gyste_account: la cuenta del fundador está protegida"}};qa.status={mode:args.p_mode,status:"pending",purge_after:args.p_mode==="delete"?"2027-01-18T10:00:00Z":null};return{data:qa.status,error:null};}
  if(name==="gyste_cancel_account_deletion"){qa.status={mode:null,status:"active"};return{data:true,error:null};}
  return{data:null,error:{message:"?"}};}
})};'''
def run(b,w,founder=False):
 p=b.new_page(viewport={"width":w,"height":760},is_mobile=True,has_touch=True);errs=[]
 p.on("pageerror",lambda e:errs.append(str(e)))
 def route(r):
  u=r.request.url
  if u.endswith("/eliminar-cuenta.html"):r.fulfill(body=page_html,content_type="text/html")
  elif "supabase-js" in u:r.fulfill(body=stub,content_type="application/javascript")
  else:r.fulfill(body="",content_type="text/plain")
 p.route("**/*",route);p.goto("https://cuenta-fixture.test/eliminar-cuenta.html")
 if founder:p.evaluate("qa.founder=true")
 assert p.evaluate("document.documentElement.scrollWidth")<=w,"desborda"
 # Romper 1: contraseña mala no deja pasar
 p.fill("#email","prueba@ficticio.invalid");p.fill("#password","mala");p.click("text=Entrar para continuar")
 p.wait_for_function("document.getElementById('msg').textContent.includes('incorrectos')");assert p.is_visible("#login")
 p.fill("#password","buena");p.click("text=Entrar para continuar");p.wait_for_selector("#actions:not([hidden])")
 assert p.input_value("#password")=="" ,"la contraseña no debe quedarse escrita"
 # Romper 2: sin casilla / palabra mal → no se envía nada
 p.click("#delete");assert "casilla" in p.inner_text("#msg")
 p.check("#understand");p.fill("#word","borrar");p.click("#delete");assert "ELIMINAR" in p.inner_text("#msg")
 assert not any(c[0]=="gyste_request_account_deletion" for c in p.evaluate("qa.calls"))
 for sel in ["#delete","#deactivate","#understand"]:
  bb=p.locator(sel).bounding_box();assert bb["x"]>=0 and bb["x"]+bb["width"]<=w+.5 and bb["height"]>=24,(sel,bb)
 if environ.get("GYSTE_SHOTS"):p.screenshot(path=f"{environ['GYSTE_SHOTS']}/eliminar-{w}{'-f' if founder else ''}.png",full_page=True)
 p.fill("#word","ELIMINAR");p.once("dialog",lambda d:d.accept());p.click("#delete")
 if founder:
  p.wait_for_function("document.getElementById('msg').textContent.includes('protegida')");assert p.evaluate("qa.signouts.length")==0
 else:
  p.wait_for_function("document.getElementById('msg').textContent.startsWith('Hecho')")
  c=[c for c in p.evaluate("qa.calls") if c[0]=="gyste_request_account_deletion"][0][1]
  assert c=={"p_mode":"delete","p_confirm":"ELIMINAR","p_source":"web"},c
  assert p.evaluate("qa.signouts[0].scope")=="global"
  assert "18 de enero de 2027" in p.inner_text("#status-text")
 assert not errs,errs;p.close()
def run_email(b,w):
 p=b.new_page(viewport={"width":w,"height":760},is_mobile=True,has_touch=True);errs=[]
 p.on("pageerror",lambda e:errs.append(str(e)))
 p.route("**/*",lambda r:r.fulfill(body=page_html,content_type="text/html") if r.request.url.endswith("/eliminar-cuenta.html") else r.fulfill(body=stub if "supabase-js" in r.request.url else "",content_type="application/javascript"))
 p.goto("https://cuenta-fixture.test/eliminar-cuenta.html")
 p.click("text=No tengo o no recuerdo la contraseña")
 p.fill("#link-email","prueba@ficticio.invalid");p.click("text=Enviarme el enlace")
 p.wait_for_selector("#code-form:not([hidden])")
 o=p.evaluate("qa.otp");assert o["options"]["shouldCreateUser"] is False and o["options"]["emailRedirectTo"].endswith("/eliminar-cuenta.html"),o
 assert "Si ese correo tiene una cuenta" in p.inner_text("#msg")
 # Romper 3: código equivocado no deja pasar
 p.fill("#code","000000");p.click("text=Comprobar código");p.wait_for_function("document.getElementById('msg').textContent.includes('incorrecto')")
 assert p.is_visible("#login") and p.is_hidden("#actions")
 p.fill("#code","123456");p.click("text=Comprobar código");p.wait_for_selector("#actions:not([hidden])")
 assert p.evaluate("document.documentElement.scrollWidth")<=w,"desborda"
 assert not errs,errs;p.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE"),args=["--no-sandbox"])
 for w in (360,390):run(b,w);print(f"eliminar cuenta {w}px: OK",flush=True)
 run(b,360,founder=True);print("fundador protegido: OK")
 run_email(b,360);print("entrar sin contraseña (enlace/código) 360px: OK")
 b.close()
print("Alcance: Chromium con datos ficticios; no sustituye la prueba real.")
