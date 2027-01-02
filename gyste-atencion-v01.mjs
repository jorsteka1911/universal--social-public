// GYSTE · Motor de atención (r261), a partir del marco de Jorge.
// Mide cada vídeo, no etiqueta a las personas. Lo aprendido se queda en este teléfono.
const c01=x=>Math.max(0,Math.min(1,Number(x)||0));
// Compara un dato con lo normal en tus vídeos: 0 = nada, 0,5 = lo normal, cerca de 1 = excepcional.
// Sin esto, compartidos y guardados (0,5 %, 1 %…) no pesarían nada en las fórmulas.
export const frenteANormal=(dato,normal)=>{const d=Math.max(0,Number(dato)||0),n=Math.max(1e-6,Number(normal)||0);return d/(d+n);};
export const PESOS={friccion:[.5,.3,.2],ranking:{retencion:.35,suscripcion:.25,alegria:.20,enojo:.20,friccion:.30}};
// pieza: {a,v,r,j,u,ancla}  ·  s: {gancho,comp,loop,scroll,mismatch,save,share,sub,comentario}, todo de 0 a 1 (loop ≥ 0)
// gancho = parte de la gente que pasa de 2,5 s.
export function indices(pieza,s){
 const a=c01(pieza.a),r=c01(pieza.r),j=c01(pieza.j),u=c01(pieza.u),ancla=c01(pieza.ancla);
 const comp=c01(s.comp),loop=Math.max(0,Math.min(2,Number(s.loop)||0)),[w1,w2,w3]=PESOS.friccion;
 const friccion=w1*c01(s.mismatch)+w2*(1-c01(s.gancho))+w3*c01(s.scroll);
 const enojo=r*a*(.5*c01(s.share)+.5*c01(s.comentario));
 const alegria=j*(1-.4*a)*(.4*comp+.6*c01(s.save));
 const suscripcion=u*comp*(1+.5*loop)*(.5*c01(s.save)+.5*c01(s.sub));
 const retencion=.35*c01(s.gancho)+.5*comp+.15*Math.min(1,loop);
 const amor=ancla-.5;// sin ancla de reparación, el enojo RESTA; con ella, suma
 const p=PESOS.ranking;
 const bruto=p.retencion*retencion+p.suscripcion*Math.min(1,suscripcion)+p.alegria*alegria+p.enojo*enojo*2*amor-p.friccion*friccion;
 return {friccion,enojo,alegria,suscripcion,retencion,ranking:Math.round(100*c01(bruto/.75))};
}
// Estilo del vídeo (no de la persona).
export function estilo(p){
 const a=c01(p.a),r=c01(p.r),j=c01(p.j),u=c01(p.u);
 const e={directo:.55*a+.45*r,centrado:.65*u+.2*(1-Math.abs(a-.5)*2)+.15*(1-r),calmado:.5*j+.35*(1-a)+.15*(1-r)};
 const t=e.directo+e.centrado+e.calmado||1;for(const k in e)e[k]/=t;return e;
}
export const principal=p=>Object.entries(estilo(p)).sort((x,y)=>y[1]-x[1])[0][0];
// Revisión de un guion antes de grabar. f: {verdad,logica,dignidad,promesa} sí/no · n: {gancho,energia,compartir,curiosidad,humanidad} 0–10
export function revisarGuion(f,n){
 const fallos=["verdad","logica","dignidad","promesa"].filter(k=>!f[k]);
 const nota=Math.round(2.5*c01(n.gancho/10)*10+2*c01(n.energia/10)*10+2*c01(n.compartir/10)*10+2*c01(n.curiosidad/10)*10+1.5*c01(n.humanidad/10)*10);
 return {nota,fallos,decision:fallos.length?"No se graba: falla "+fallos.join(", "):nota>=75?"Se graba":"Se reescribe"};
}
// Ejes puestos a mano para los vídeos propios. Los de otras personas se quedan neutros.
const V=(a,v,r,j,u,ancla)=>({a,v,r,j,u,ancla});
export const EJES=Object.freeze({
 "escarabajo-que-dispara":V(.8,.4,.1,.2,.9,0),"quien-lo-hace-llorar":V(.6,-.2,.8,.7,.3,.9),"la-rana-que-se-congela":V(.5,.5,.1,.4,.9,0),
 "el-faro":V(.6,-.3,.2,.1,.8,0),"plato-de-mas":V(.3,.3,.2,.9,.6,.9),"metales-espacio":V(.5,.3,0,.1,.9,0),"hormigas-tejedoras":V(.5,.4,.1,.3,.9,0),
 "everest-fosa":V(.7,.3,0,.2,.9,0),"porque-este-musculo":V(.3,.3,.1,.2,.8,0),"cafe-jueves":V(.2,.2,.2,.9,.4,.8),"212-domingos":V(.3,-.2,.5,.8,.4,.5),
 "punto-ciego":V(.6,.5,0,.3,.9,0),"pendulos":V(.4,.5,0,.4,.8,0),"nino-del-hospital":V(.2,-.2,.3,.8,.2,.6),"fui-por-pan":V(.7,.8,.1,.8,.3,.5),
 "el-pan":V(.7,.2,.9,.8,.4,.9),"kraken":V(.7,.3,0,.2,.9,0),"capitulo-2":V(.7,-.3,.7,.3,.3,.3),"capitulo-3":V(.5,0,.5,.4,.3,.4),
 "capitulo-4":V(.5,-.2,.6,.3,.3,.3),"capitulo-5":V(.6,-.2,.7,.3,.3,.4)});
const NEUTRO=V(.5,0,.3,.5,.5,.5);
export const ejesDe=url=>EJES[(/\/videos-gyste\/([a-z0-9-]{1,60})\.mp4/.exec(String(url||""))||[])[1]]||null;
// ── Memoria en el teléfono ──
export const claveAtencion=uid=>"gyste-atencion-v1:"+uid;
const MAX=300,ID=/^[\w-]{1,64}$/,num=(x,m)=>Math.max(0,Math.min(m,Number(x)||0));
export function limpiar(raw){
 let r=raw;if(typeof r==="string"){try{r=JSON.parse(r);}catch{r=null;}}
 const o={p:{},e:{directo:0,centrado:0,calmado:0}};if(!r||typeof r!=="object")return o;
 for(const [k,v] of Object.entries(r.p&&typeof r.p==="object"?r.p:{}).filter(([k,v])=>ID.test(k)&&v&&typeof v==="object").sort((x,y)=>num(y[1].t,9e15)-num(x[1].t,9e15)).slice(0,MAX))
  o.p[k]={n:num(v.n,999),c:num(v.c,1),l:num(v.l,2),s:num(v.s,1),t:num(v.t,9e15)};
 for(const k in o.e)o.e[k]=num(r.e?.[k],500);return o;
}
// visto: {ms, comp 0–1, loops}. Salir antes de 2,5 s cuenta como «no me enganchó».
export function anotar(store,{id,url},visto,ahora=Date.now()){
 const o=limpiar(store),ms=num(visto?.ms,36e5);if(!ID.test(String(id||""))||ms<300)return o;
 const comp=num(visto.comp,1),pronto=ms<2500&&comp<.9?1:0,x=o.p[id]||{n:0,c:0,l:0,s:0,t:0};
 o.p[id]={n:x.n+1,c:Math.max(x.c,comp),l:Math.max(x.l,num(visto.loops,2)),s:(x.s*x.n+pronto)/(x.n+1),t:ahora};
 const ejes=ejesDe(url);if(ejes){const gusto=pronto?-.5:comp+.5*num(visto.loops,2),e=estilo(ejes);for(const k in o.e)o.e[k]=Math.max(0,o.e[k]*.98+gusto*e[k]);}
 return limpiar(o);
}
export function resumen(store){
 const e=limpiar(store).e,t=e.directo+e.centrado+e.calmado;if(t<3)return "";
 const k=Object.entries(e).sort((x,y)=>y[1]-x[1])[0][0];
 return {directo:"Sueles quedarte en vídeos directos y con tensión.",centrado:"Sueles quedarte en vídeos que explican algo.",calmado:"Sueles quedarte en vídeos tranquilos y cálidos."}[k];
}
// entries: [{key,p:{id,media_url,created_at}}]. Devuelve los mismos, en otro orden.
// Delante lo que no has visto y va contigo; no pone dos del mismo estilo seguidos si puede evitarlo,
// y el cuarto de cada cuatro es distinto a lo que sueles ver, para no encerrarte.
export function ordenar(entries,store,ahora=Date.now()){
 if(!Array.isArray(entries)||entries.length<3)return entries;
 const o=limpiar(store),t=o.e.directo+o.e.centrado+o.e.calmado,lleno=Math.min(1,t/6);
 const L=entries.map((x,i)=>{
  const propio=ejesDe(x.p.media_url),ejes=propio||NEUTRO,e=estilo(ejes),m=o.p[x.p.id];
  const afin=t?Object.keys(e).reduce((s,k)=>s+e[k]*o.e[k]/t,0)*3-1:0;
  const base=indices(ejes,{gancho:.7,comp:.6,loop:0,scroll:.2,mismatch:.1,save:.5,share:.5,sub:.5,comentario:.5}).ranking/100;
  const h=(ahora-new Date(x.p.created_at).getTime())/36e5,nuevo=Number.isFinite(h)?Math.exp(-Math.max(0,h)/168):0;
  const visto=m?(m.c>=.9?.6:.25*m.c)+.45*m.s:0;
  return {x,i,tipo:propio?principal(ejes):"otro",afin,nota:.5*base+.35*lleno*afin+.35*nuevo-visto};
 }).sort((p,q)=>q.nota-p.nota||p.i-q.i);
 const out=[];
 while(L.length){
  let k=0;const antes=out[out.length-1]?.tipo;
  if(lleno===1&&out.length%4===3){const c=L.slice(0,8).reduce((b,y,i)=>y.afin<L[b].afin?i:b,0);k=c;}
  else{const c=L.slice(0,4).findIndex(y=>y.tipo!==antes);if(c>0)k=c;}
  out.push(L.splice(k,1)[0]);
 }
 return out.map(y=>y.x);
}
