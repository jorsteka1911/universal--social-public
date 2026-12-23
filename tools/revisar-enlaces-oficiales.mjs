// Revisa cada semana que los enlaces oficiales de Empleo y ayudas sigan existiendo.
// Solo falla con señales claras (404, 410 o dominio desaparecido): muchos gobiernos bloquean robots o países.
import {COUNTRIES,TOPICS} from "../gyste-empleo-v01.mjs";
export const gone=r=>r.status===404||r.status===410||r.code==="ENOTFOUND";
export function links(){const m=new Map();for(const c of Object.values(COUNTRIES))for(const t in TOPICS)for(const [n,u] of c[t]||[])m.set(u,c.name+" · "+n);return m;}
async function probe(url){
 try{const r=await fetch(url,{redirect:"follow",signal:AbortSignal.timeout(25000),headers:{"user-agent":"Mozilla/5.0 (compatible; GYSTE-enlaces/1.0)"}});await r.body?.cancel();return {status:r.status};}
 catch(e){return {status:0,code:e?.cause?.code||e?.name||"error"};}
}
if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].split("/").pop())){
 const bad=[];
 for(const [u,n] of links()){let r=await probe(u);if(gone(r)){await new Promise(f=>setTimeout(f,5000));r=await probe(u);}
  console.log((gone(r)?"ROTO      ":r.status>=200&&r.status<400?"bien      ":"sin confirmar")+" "+(r.status||r.code)+" "+n+" "+u);if(gone(r))bad.push(n+" "+u);}
 if(bad.length){console.error("\nEnlaces que hay que cambiar:\n"+bad.join("\n"));process.exit(1);}
}
