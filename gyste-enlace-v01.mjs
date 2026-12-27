// GYSTE r256 · Enlace compartido sin cuenta.
// Quien recibe el enlace de una publicación pública la ve entera; para ver más, reaccionar o comentar, tiene que entrar.
// Solo lee esa publicación con la clave pública (las reglas RLS deciden qué se ve). No escribe nada.
const el=(d,tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
export const POST_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function sharedId(search){const id=new URLSearchParams(search||"").get("post")||"";return POST_ID.test(id)?id.toLowerCase():"";}
export function safeMedia(u){try{const x=new URL(String(u||""));return x.protocol==="https:"?x.href:"";}catch{return "";}}
export function query(db,id){return db.from("posts").select("id,content,media_url,media_type").eq("id",id).eq("audience","public").maybeSingle();}
export async function mountSharedPost(app,{db,id,onJoin,onLogin,active=()=>true}){
 const r=await query(db,id);if(!active())return "off";if(r.error)return "error";if(!r.data)return "missing";
 const d=app.ownerDocument,p=r.data,btn=(cls,text,fn)=>{const b=el(d,"button",cls,text);b.type="button";b.onclick=()=>fn?.();return b;};
 const wrap=el(d,"main","gyste-enlace");wrap.setAttribute("data-gyste-enlace","");wrap.style.cssText="max-width:560px;margin:0 auto;padding:8px";
 const top=el(d,"section","panel");top.append(el(d,"h1",null,"Gyste"),el(d,"p","muted","Te han enviado esta publicación."));
 const box=el(d,"article","panel"),src=safeMedia(p.media_url),type=String(p.media_type||"");
 if(src&&type.startsWith("video/")){const v=el(d,"video");v.controls=true;v.playsInline=true;v.setAttribute("playsinline","");v.preload="metadata";v.src=src;
  const own=/^https:\/\/gyste-app\.vercel\.app(\/videos-gyste\/[a-z0-9-]{1,60})\.mp4$/.exec(src);if(own){v.src=own[1]+".mp4";v.poster=own[1]+".jpg";}
  v.style.cssText="width:100%;max-height:72vh;border-radius:14px;background:#000";box.append(v);}
 else if(src&&type.startsWith("image/")){const i=el(d,"img");i.src=src;i.alt="Foto de la publicación";i.style.cssText="width:100%;max-height:72vh;object-fit:contain;border-radius:14px;background:#000";box.append(i);}
 if(p.content){const t=el(d,"p",null,String(p.content));t.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere";box.append(t);}
 const lock=el(d,"section","panel");lock.style.textAlign="center";
 lock.append(el(d,"h2",null,"🔒 Hay mucho más dentro"),el(d,"p",null,"Sin cuenta puedes ver esta publicación. Para ver más, dar me gusta y comentar, entra con tu cuenta. Es gratis y para mayores de 18 años."),
  btn("primary full","Crear mi cuenta gratis",onJoin),btn("secondary full","Ya tengo cuenta: entrar",onLogin));
 wrap.append(top,box,lock);app.replaceChildren(wrap);return "ok";
}
