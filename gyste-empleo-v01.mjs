// r229 · Empleo: «Busco trabajo» y «Ofrezco trabajo» entre miembros, más páginas oficiales.
// Se guarda como publicación normal: mismas reglas de bloqueo, denuncia y borrado. Contacto por Eclipse.
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
export const TAG="#EmpleoGYSTE",DAYS=60;
export const KINDS={busco:"🙋 Busco trabajo",ofrezco:"💼 Ofrezco trabajo"};
// Solo páginas de gobiernos y organismos públicos, comprobadas una a una en diciembre de 2026.
// Si un país no tiene página comprobada para un tema, el tema no aparece. No se publican en el feed.
export const TOPICS={empleo:"💼 Empleo",tramites:"📄 Trámites",ayudas:"🤝 Ayudas",cursos:"🎓 Cursos"};
export const CHECKED="diciembre de 2026";
const FAKE=["Cómo reconocer ofertas falsas · INCIBE","https://www.incibe.es/ciudadania/falsas-ofertas-empleo"],EURES=["Trabajar en Europa · EURES","https://eures.europa.eu/index_es"];
export const COUNTRIES={
 es:{name:"🇪🇸 España",empleo:[["Ofertas · SEPE y portal Empléate","https://www.sepe.es/HomeSepe/encontrar-trabajo/ofertas-empleo.html"],EURES],
  tramites:[["Trámites, oficinas y cita previa · Gobierno de España","https://administracion.gob.es/"]],
  ayudas:[["Ingreso Mínimo Vital · Seguridad Social","https://imv.seg-social.es/"],["Buscador de ayudas y becas · Gobierno de España","https://administracion.gob.es/pag_Home/ayudas/"]],
  cursos:[["Cursos gratis con o sin empleo · Fundae","https://www.fundae.es/trabajadores"]]},
 us:{name:"🇺🇸 Estados Unidos",empleo:[["Cómo buscar trabajo · USA.gov (inglés)","https://www.usa.gov/job-help"],["Ofertas y oficinas cerca de ti · CareerOneStop","https://www.careeronestop.org/"]],
  tramites:[["Todos los servicios del Gobierno · USA.gov (inglés)","https://www.usa.gov/"]],
  ayudas:[["Comida, vivienda y salud · USA.gov (inglés)","https://www.usa.gov/benefits"]],
  cursos:[["Formación y ayuda para trabajar · Departamento de Trabajo","https://www.dol.gov/agencies/eta/job-seekers?lang=es"],["Clases de inglés y ciudadanía · USCIS (inglés)","https://www.uscis.gov/citizenship/findcitizenshiphelp"]]},
 cu:{name:"🇨🇺 Cuba",empleo:[],empleoNote:"Pregunta en la Dirección Municipal de Trabajo. El Ministerio de Trabajo tiene también la aplicación TrabajarEnCuba para Android, en Apklis.",
  tramites:[["Trámites en línea · Plataforma Soberanía","https://www.soberania.gob.cu"]],
  ayudas:[["Solicitar protección social · Plataforma Soberanía","https://www.soberania.gob.cu"]]},
 mx:{name:"🇲🇽 México",empleo:[["Portal del Empleo · Gobierno de México","https://www.gob.mx/empleo"]],
  ayudas:[["Programas para el Bienestar","https://www.programasparaelbienestar.gob.mx/"]],
  cursos:[["Cursos en línea gratis · IMSS","https://climss.imss.gob.mx/"]]},
 co:{name:"🇨🇴 Colombia",empleo:[["Buscador de Empleo · Servicio Público de Empleo","https://www.buscadordeempleo.gov.co/"]],
  ayudas:[["Programas y consultas · Prosperidad Social","https://www.prosperidadsocial.gov.co/"]],
  cursos:[["Cursos gratis · SENA","https://betowa.sena.edu.co/"]]},
 ar:{name:"🇦🇷 Argentina",empleo:[["Portal Empleo · Secretaría de Trabajo","https://portalempleo.gob.ar/"]],
  tramites:[["Trámites de trabajo · Argentina.gob.ar","https://www.argentina.gob.ar/tema/trabajo-empleo"]],
  ayudas:[["Prestaciones y consultas · mi ANSES","https://www.anses.gob.ar/mi-anses"]],
  cursos:[["Buscador de cursos · Portal Empleo","https://portalempleo.gob.ar/BuscadorCursos"]]},
 cl:{name:"🇨🇱 Chile",empleo:[["Bolsa Nacional de Empleo","https://www.bne.gob.cl/"]],
  tramites:[["Trámites del Estado · ChileAtiende","https://www.chileatiende.gob.cl/"]],
  ayudas:[["Bonos y subsidios · ChileAtiende","https://www.chileatiende.gob.cl/"]],
  cursos:[["Cursos en línea gratis · SENCE","https://www.chileatiende.gob.cl/fichas/48867-programa-cursos-en-linea"]]},
 pe:{name:"🇵🇪 Perú",empleo:[["Empleos Perú · Ministerio de Trabajo","https://www.gob.pe/es/23845-servicios-gratuitos-de-empleos-peru/"]],
  tramites:[["Trámites del Estado · Gob.pe","https://www.gob.pe/"]],
  cursos:[["Cursos gratis · Capacíta-T","https://capacitacionlaboral.trabajo.gob.pe/"]]},
 ec:{name:"🇪🇨 Ecuador",empleo:[["Encuentra Empleo · bolsa pública","https://encuentraempleo.trabajo.gob.ec/socioEmpleo-war/paginas/quienesSomos.jsf"]],
  tramites:[["Trámites del Estado · Gob.ec","https://www.gob.ec/"]],
  cursos:[["Cursos gratis · Ministerio de Trabajo","https://elearning.trabajo.gob.ec/"]]},
 do:{name:"🇩🇴 República Dominicana",empleo:[["Bolsa de Empleo · Ministerio de Trabajo","https://mt.gob.do/servicios/https-mt-gob-do-servicios-registro-en-la-bolsa-de-empleo-candidatos/"]],
  tramites:[["Portal Único de Servicios del Gobierno","https://www.gob.do/"]],
  ayudas:[["Consultar Supérate","https://www.gob.do/servicios/consultas-superate"]],
  cursos:[["Cursos gratis · INFOTEP","https://infotep.gob.do/"]]},
 uy:{name:"🇺🇾 Uruguay",empleo:[["Servicio público de apoyo al empleo","https://www.gub.uy/tramites/servicio-publico-apoyo-empleo"]],
  ayudas:[["Trámites sociales · Ministerio de Desarrollo Social","https://www.gub.uy/ministerio-desarrollo-social/tramites-y-servicios/tramites"]]},
 eu:{name:"🇪🇺 Otro país de Europa",empleo:[EURES],tramites:[["Vivir en otro país de la UE · Tu Europa","https://europa.eu/youreurope/citizens/residence/residence-rights/index_es.htm"],["Trabajar en otro país de la UE · Tu Europa","https://europa.eu/youreurope/citizens/work/work-abroad/index_es.htm"]],
  cursos:[["Currículum y formación · Europass","https://europa.eu/europass/es"]]},
 lk:{name:"🇱🇰 Sri Lanka",empleo:[["CareerOne · empleo y orientación (inglés)","https://careerone.gov.lk/"]],
  tramites:[["Portal nacional del Gobierno (inglés)","https://www.gov.lk/"]],
  cursos:[["Cursos de oficios · VTA (inglés)","https://www.vtasl.gov.lk/"],["Aprendizaje en empresas · NAITA (inglés)","https://www.naita.gov.lk/"]]},
 bd:{name:"🇧🇩 Bangladesh",empleo:[["Trabajo en el extranjero · OEP (inglés)","https://www.oep.gov.bd/"],["Smart Job · portal nacional","https://smartjob.portal.gov.bd/"]],
  cursos:[["Portal nacional de formación (inglés)","https://www.skillsportal.gov.bd/"]]},
 otro:{name:"🌍 Otro país",empleo:[],empleoNote:"Todavía no tenemos comprobadas las páginas de tu país. Busca la web del Ministerio de Trabajo o del servicio público de empleo."},
};
// Se adivina por la hora del teléfono, sin pedir la ubicación; la persona puede cambiarlo.
export function guessCountry(tz){
 const z=String(tz||"");
 if(["Europe/Madrid","Atlantic/Canary","Africa/Ceuta"].includes(z))return "es";
 if(["America/Havana","Cuba"].includes(z))return "cu";
 if(z==="America/Bogota")return "co";if(z==="America/Lima")return "pe";if(["America/Guayaquil","Pacific/Galapagos"].includes(z))return "ec";
 if(["Asia/Colombo"].includes(z))return "lk";if(z==="Asia/Dhaka")return "bd";
 if(z==="America/Santo_Domingo")return "do";if(z==="America/Montevideo")return "uy";if(z==="America/Buenos_Aires"||z.startsWith("America/Argentina/"))return "ar";if(["America/Santiago","America/Punta_Arenas","Pacific/Easter"].includes(z))return "cl";
 if(["America/Mexico_City","America/Monterrey","America/Cancun","America/Merida","America/Tijuana","America/Hermosillo","America/Chihuahua","America/Ciudad_Juarez","America/Mazatlan","America/Matamoros","America/Ojinaga","America/Bahia_Banderas"].includes(z))return "mx";
 if(["America/New_York","America/Chicago","America/Denver","America/Los_Angeles","America/Phoenix","America/Detroit","America/Anchorage","Pacific/Honolulu","America/Boise"].includes(z)||/^America\/(Indiana|Kentucky|North_Dakota)\//.test(z)||z.startsWith("US/"))return "us";
 return ["Paris","Berlin","Rome","Lisbon","Brussels","Amsterdam","Vienna","Warsaw","Athens","Dublin","Stockholm","Copenhagen","Helsinki","Prague","Budapest","Bucharest","Sofia","Zurich","Oslo","Luxembourg"].some(c=>z==="Europe/"+c)?"eu":"otro";
}
const KEY="gyste-empleo-pais-v1";
const one=(x,max)=>String(x||"").replace(/#EmpleoGYSTE/gi,"").replace(/\s+/g," ").trim().slice(0,max);
// Un anuncio lo ve toda la red: ni teléfonos, ni correos, ni documentos de identidad.
export function privateData(text){
 const t=String(text||"");
 if(/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t))return "un correo";
 if(/\b(?:\d{8}[-\s]?[a-z]|[xyz][-\s]?\d{7}[-\s]?[a-z])\b/i.test(t))return "un documento de identidad";
 if((t.match(/\+?\d(?:[\s().-]?\d){7,}/g)||[]).length)return "un teléfono o número largo";
 return "";
}
export const compose=({kind,title,place,pay,more})=>[KINDS[kind]||KINDS.busco,one(title,100),"📍 "+one(place,80),one(pay,100)&&"💶 "+one(pay,100),one(more,500),TAG].filter(Boolean).join("\n");
export function parse(content){
 const l=String(content||"").split("\n").map(x=>x.trim()).filter(Boolean),kind=Object.keys(KINDS).find(k=>KINDS[k]===l[0]);
 if(!kind||l.at(-1)!==TAG||l.length<4||!l[2].startsWith("📍 "))return null;
 const pay=l[3].startsWith("💶 ")?l[3].slice(3):"";
 return {kind,title:l[1],place:l[2].slice(3),pay,more:l.slice(pay?4:3,-1).join(" ")};
}
export async function render({db,uid,host,active,openChat,openPost}){
 host.replaceChildren(el("h2",null,"💼 Empleo y ayudas"),el("p","muted","Busca u ofrece trabajo, y encuentra trámites, ayudas y cursos oficiales de tu país."));
 const warn=el("p","gyste-job-warn","⚠️ Nunca pagues para conseguir un trabajo. No envíes tu documento, tu banco ni códigos por mensaje. GYSTE no comprueba los anuncios.");
 const form=el("form","gyste-sport-form"),openers={};form.hidden=true;let kind="busco",busy=false,filter="";
 const field=(label,node,max,req,ph)=>{const l=el("label"),s=el("span",null,label);node.className="field";node.maxLength=max;node.required=req;node.placeholder=ph;l.append(s,node);form.append(l);return {node,s};};
 const head=el("h3");form.append(head);
 const title=field("1. ¿Qué trabajo?",document.createElement("input"),100,true,""),place=field("2. ¿Dónde?",document.createElement("input"),80,true,"Ciudad y país, o «desde casa»"),pay=field("3. Sueldo y horario",document.createElement("input"),100,false,""),more=field("4. Algo más (opcional)",document.createElement("textarea"),500,false,"");more.node.rows=3;
 const send=el("button","primary full","Publicar para todo GYSTE"),status=el("p","muted");status.setAttribute("role","status");form.append(el("p","muted","No pongas teléfono, correo ni documento: lo verá toda la red."),send,status);
 for(const k of ["busco","ofrezco"]){const b=openers[k]=el("button","primary full",KINDS[k]);b.type="button";b.setAttribute("aria-expanded","false");b.onclick=()=>{
  const same=!form.hidden&&kind===k;kind=k;form.hidden=same;for(const j in openers)openers[j].setAttribute("aria-expanded",String(!same&&j===k));if(same)return;
  head.textContent=KINDS[k];const offer=k==="ofrezco";title.node.placeholder=offer?"Ej. Camarero para fines de semana":"Ej. Limpieza, cocina, cuidar mayores";
  pay.s.textContent=offer?"3. Sueldo y horario":"3. Cuándo puedes trabajar (opcional)";pay.node.required=offer;pay.node.placeholder=offer?"Ej. 9 € la hora, sábados":"Ej. Mañanas, de lunes a viernes";more.node.placeholder=offer?"Contrato, tareas…":"Tu experiencia…";status.textContent="";title.node.focus();};}
 const filters=el("div","actions gyste-job-filters"),list=el("div");list.setAttribute("aria-live","polite");
 for(const [k,t] of [["","Todos"],["ofrezco","Ofertas"],["busco","Personas que buscan"]]){const b=el("button","secondary",t);b.type="button";b.setAttribute("aria-pressed",String(!k));b.onclick=()=>{filter=k;for(const x of filters.children)x.setAttribute("aria-pressed",String(x===b));draw();};filters.append(b);}
 const off=el("section","gyste-job-official"),pais=document.createElement("select"),lab=el("label",null,"¿De qué país la necesitas?"),pages=el("div");pais.className="field";lab.append(pais);
 for(const k in COUNTRIES)pais.add(new Option(COUNTRIES[k].name,k));
 let saved="";try{saved=localStorage.getItem(KEY)||"";}catch{}
 let zone="";try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone;}catch{}
 pais.value=Object.hasOwn(COUNTRIES,saved)?saved:guessCountry(zone);
 const tabs=el("div","actions gyste-job-filters");let topic="empleo";
 const paint=()=>{
  const c=COUNTRIES[pais.value],has=t=>c[t]?.length||c[t+"Note"];if(!has(topic))topic="empleo";
  tabs.replaceChildren();for(const t in TOPICS)if(has(t)){const b=el("button","secondary",TOPICS[t]);b.type="button";b.setAttribute("aria-pressed",String(t===topic));b.onclick=()=>{topic=t;paint();};tabs.append(b);}
  pages.replaceChildren();if(c[topic+"Note"])pages.append(el("p",null,c[topic+"Note"]));
  for(const [n,u] of [...c[topic],...(topic==="empleo"?[FAKE]:[])]){const a=el("a","secondary full",n+" ↗");a.href=u;a.target="_blank";a.rel="noopener noreferrer";pages.append(a);}
  pages.append(el("p","muted","Solo páginas oficiales, revisadas en "+CHECKED+". Cada gobierno actualiza la suya: al abrirla ves lo último. GYSTE no tramita nada ni cobra."));
 };
 pais.onchange=()=>{try{localStorage.setItem(KEY,pais.value);}catch{}paint();};paint();
 off.append(el("h3",null,"Información oficial de tu país"),lab,tabs,pages);
 host.append(openers.busco,openers.ofrezco,form,off,warn,el("h3",null,"Anuncios de la gente"),filters,list);
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||!active())return;
  const v={kind,title:title.node.value,place:place.node.value,pay:pay.node.value,more:more.node.value};
  if(!one(v.title,100)||!one(v.place,80)||(kind==="ofrezco"&&!one(v.pay,100))){status.textContent="Falta algún dato por escribir.";return;}
  const found=[v.title,v.place,v.pay,v.more].map(privateData).find(Boolean);if(found){status.textContent="Quita "+found+": este anuncio lo ve toda la red. Te escribirán por mensaje privado.";return;}
  busy=true;send.disabled=true;status.textContent="Publicando…";
  try{const {error}=await db.from("posts").insert({user_id:uid,content:compose(v),audience:"public"});if(error)throw error;if(!active())return;form.reset();form.hidden=true;for(const j in openers)openers[j].setAttribute("aria-expanded","false");status.textContent="";await load();}
  catch{if(active())status.textContent="No se pudo publicar. Comprueba tu conexión y vuelve a tocar.";}
  finally{busy=false;send.disabled=false;}
 };
 let rows=[],names=new Map();
 function draw(){
  const shown=rows.filter(x=>!filter||x.v.kind===filter);list.replaceChildren();
  if(!shown.length){list.append(el("p","muted","Todavía no hay anuncios aquí."));return;}
  for(const {p,v} of shown){
   const c=el("article","gyste-sport-card"),mine=p.user_id===uid;
   c.append(el("p","muted",KINDS[v.kind]+" · "+(mine?"Tú":names.get(p.user_id)||"Miembro")+" · "+new Date(p.created_at).toLocaleDateString("es-ES",{day:"numeric",month:"short"})),el("strong",null,v.title),el("p",null,"📍 "+v.place+(v.pay?" · "+(v.kind==="ofrezco"?"💶 ":"🕒 ")+v.pay:"")));
   if(v.more)c.append(el("p",null,v.more));
   if(!mine){const w=el("button","primary full","✉️ Escribir por privado");w.type="button";w.onclick=()=>openChat(p.user_id);c.append(w);}
   const o=el("button","secondary full",mine?"Ver o borrar mi anuncio":"Comentar o denunciar");o.type="button";o.onclick=()=>openPost(p.id);c.append(o);list.append(c);
  }
 }
 async function load(){
  list.replaceChildren(el("p","muted","Cargando…"));
  try{
   const {data,error}=await db.from("posts").select("id,user_id,content,created_at").ilike("content","%"+TAG).gte("created_at",new Date(Date.now()-DAYS*864e5).toISOString()).order("created_at",{ascending:false}).limit(60);
   if(error)throw error;if(!active())return;
   rows=(data||[]).map(p=>({p,v:parse(p.content)})).filter(x=>x.v);names=new Map();
   if(rows.length){const r=await db.from("gyste_profiles").select("user_id,display_name").in("user_id",[...new Set(rows.map(x=>x.p.user_id))]);for(const x of r.data||[])names.set(x.user_id,x.display_name);if(!active())return;}
   draw();
  }catch{if(!active())return;const again=el("button","secondary","Reintentar");again.type="button";again.onclick=()=>void load();list.replaceChildren(el("p","error","No se pudo cargar. Comprueba tu conexión."),again);}
 }
 await load();
}
