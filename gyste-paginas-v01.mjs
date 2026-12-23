// GYSTE r219 · Páginas para seguir: tarjetas grandes que se pasan con el dedo y páginas con contenido de verdad.
// Son páginas del equipo GYSTE. No se copian páginas, logotipos ni seguidores de otras redes, y no se inventan cifras.
import {cover} from "./gyste-cine-v01.mjs?v=r219";
import {luz} from "./gyste-paginas-luz-v01.mjs?v=r221";
const el=(d,tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
const casa=[
 {title:"La primera semana es la más larga",body:"Todo cansa el doble cuando es nuevo: el idioma de la calle, los papeles, el silencio de la casa. No es que lo estés haciendo mal. Es que estás empezando.",source:"Reflexión del equipo GYSTE"},
 {title:"Una hora fija para llamar",body:"Acordad un día y una hora que os vengan bien a los dos lados del mar. Tener una cita apuntada quita la angustia de «¿cuándo hablaremos?».",source:"Idea práctica del equipo GYSTE"},
 {title:"Cocina algo de tu tierra",body:"Un plato conocido llena la casa de olores que tranquilizan. Si te falta un ingrediente, cámbialo por otro: también así nacen las recetas nuevas.",source:"Idea práctica del equipo GYSTE"},
 {title:"Mensajes cortos, pero muchos",body:"No hace falta esperar a tener una gran noticia. Una foto de la calle por la que pasas cada mañana también dice «me acuerdo de ti».",source:"Reflexión del equipo GYSTE"},
 {title:"Pregunta sin vergüenza",body:"El ayuntamiento, los centros sociales y las asociaciones de tu comunidad orientan gratis sobre trámites, cursos y ayudas. Preguntar es ganar tiempo.",source:"Consejo general; confirma cada trámite en su web oficial"},
 {title:"Extrañar no es retroceder",body:"Se puede echar de menos un lugar y, a la vez, querer quedarse donde estás. Las dos cosas caben en el mismo pecho.",source:"Reflexión del equipo GYSTE"},
 {title:"Guarda una foto en la cartera",body:"Impresa, no en el teléfono. Los días difíciles, tenerla en la mano se siente distinto.",source:"Reflexión del equipo GYSTE"},
 {title:"Celebra tus fiestas donde estés",body:"Aunque el calendario de aquí no las marque. Una vela, una canción y dos amigos ya son una fiesta.",source:"Reflexión del equipo GYSTE"},
 {title:"Aprende un nombre nuevo cada semana",body:"El de la panadera, el del vecino, el del conductor. Un barrio donde saben tu nombre empieza a ser tu barrio.",source:"Reflexión del equipo GYSTE"},
 {title:"Tu acento es tu mapa",body:"Cuenta de dónde vienes y por dónde has pasado. No tienes que esconderlo para encajar.",source:"Reflexión del equipo GYSTE"},
 {title:"No lo cuentes todo como si fuera fácil",body:"A veces decimos «estoy bien» para no preocupar. Busca al menos a una persona a la que puedas decirle la verdad.",source:"Reflexión del equipo GYSTE"},
 {title:"La hora de allá",body:"Pon en tu teléfono un segundo reloj con la hora de tu gente. Es una forma pequeña de seguir a su lado.",source:"Reflexión del equipo GYSTE"},
 {title:"Haz una lista de lo logrado",body:"El primer papel, el primer sueldo, la primera broma que entendiste. Léela cuando creas que no avanzas.",source:"Reflexión del equipo GYSTE"},
 {title:"Lo que se hereda sin maleta",body:"Un refrán, una receta, una manera de reír. Eso cruza cualquier frontera sin pagar equipaje.",source:"Reflexión del equipo GYSTE"}];
const habana=[
 {src:"/galeria-gyste/malecon-1905.webp",title:"El Malecón, hacia 1905",href:"https://commons.wikimedia.org/wiki/File:Habana_-_El_Malecon.jpg",source:"Wikimedia Commons"},
 {src:"/galeria-gyste/habana-plaza-albear-1903.webp",title:"La plaza de Albear, 1903",href:"https://www.loc.gov/pictures/item/90711079/",source:"Biblioteca del Congreso de EE. UU."},
 {src:"/galeria-gyste/prado-1900.webp",title:"El Paseo del Prado, hacia 1900",href:"https://commons.wikimedia.org/wiki/File:Habana_-_El_Prado_(1900).jpg",source:"Wikimedia Commons"}];
export const PAGES=Object.freeze([
 {id:"p-luz",icon:"🕯️",name:"Luz interior",desc:"Espiritualidad sencilla para cada día.",scene:"faroles",items:luz.luzinterior},
 {id:"p-cuantica",icon:"⚛️",name:"Física cuántica fácil",desc:"Lo más raro del universo, explicado sin fórmulas.",scene:"estrellas",items:luz.cuantica},
 {id:"p-holistica",icon:"🪷",name:"Bienestar holístico",desc:"Cuerpo, mente y emociones: todo está conectado.",scene:"montanas",items:luz.holistica},
 {id:"p-chakras",icon:"🧘",name:"Chakras y energía",desc:"Los siete centros, sus colores y prácticas suaves.",scene:"mar",items:luz.chakras},
 {id:"p-suenos",icon:"🌙",name:"El mundo de los sueños",desc:"Qué son, cómo recordarlos y qué nos mueven.",scene:"estrellas",items:luz.suenos},
 {id:"p-lejos",icon:"✈️",name:"Lejos de casa",desc:"Para los que viven lejos de su gente: ánimo, ideas y compañía.",scene:"camino",items:casa},
 {id:"p-ovni",icon:"🛸",name:"OVNI y cielo",desc:"Noticias del espacio y archivos oficiales, sin inventar nada.",scene:"estrellas",news:["espacio","ovni"]},
 {id:"p-calistenia",icon:"💪",name:"Calistenia en casa",desc:"Ejercicios con tu propio peso, sin gimnasio.",scene:"montanas",bib:"calistenia"},
 {id:"p-habana",icon:"📷",name:"La Habana antigua",desc:"Fotografías de hace más de cien años.",photo:"/galeria-gyste/malecon-1905.webp",photos:habana},
 {id:"p-calma",icon:"🌅",name:"Un momento de calma",desc:"Respira, para un poco y sigue.",scene:"mar",bib:"calma"},
 {id:"p-curioso",icon:"💡",name:"¿Lo sabías?",desc:"Curiosidades reales, con su fuente.",scene:"faroles",bib:"curiosidades"},
 {id:"p-mundo",icon:"🌍",name:"El mundo hoy",desc:"Noticias que se actualizan solas.",scene:"ciudad",news:["mundo","caribe"]},
 {id:"p-ciencia",icon:"🔬",name:"Ciencia fácil",desc:"Descubrimientos recientes, contados en español.",scene:"lluvia",news:["ciencia"]}
]);
// Mismo formato que GYSTE_PAGES: [id, icono, nombre, descripción, enlace, sección].
export const HIDE_KEY="gyste-paginas-ocultas-v1";
export function readHidden(storage){try{const v=JSON.parse(storage?.getItem(HIDE_KEY)||"[]");return new Set(Array.isArray(v)?v.filter(x=>PAGES.some(p=>p.id===x)):[]);}catch{return new Set();}}
export function suggest(isFollowing=()=>false,hidden=new Set()){return PAGES.filter(p=>!isFollowing(p.id)&&!hidden.has(p.id));}
// Texto de cada día: cambia a medianoche, hora del teléfono. Se enseña el de hoy y los de los días anteriores.
export const PREVIOUS=5;
export function dayIndex(date=new Date()){return Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/864e5);}
export function daily(items,day=dayIndex(),count=PREVIOUS+1){const n=items.length;return Array.from({length:Math.min(n,count)},(_,i)=>items[(((day-i)%n)+n)%n]);}
// Una página seguida distinta cada día para «Tu texto de hoy» en Inicio.
export function todayPick(isFollowing,day=dayIndex()){const l=PAGES.filter(p=>p.items&&isFollowing(p.id));if(!l.length)return null;const page=l[((day%l.length)+l.length)%l.length];return{page,item:daily(page.items,day,1)[0]};}
export function mountToday(host,{isFollowing=()=>false,onOpen=()=>{},day=dayIndex()}={}){
 const d=host.ownerDocument,t=todayPick(isFollowing,day);if(!t){host.replaceChildren();return null;}
 const s=el(d,"section","panel gyste-hoy"),b=el(d,"button","secondary full","Abrir "+t.page.name);b.type="button";b.onclick=()=>onOpen(t.page.id);
 s.append(el(d,"small","muted","🌟 Tu texto de hoy · "+t.page.icon+" "+t.page.name),el(d,"h3",null,t.item.title),el(d,"p",null,t.item.body),el(d,"p","muted","Fuente: "+t.item.source+" · Escrito con IA · Equipo GYSTE"),b);host.replaceChildren(s);return s;
}
export const STYLE=`.gyste-pages-rail{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:10px 2px 6px;scrollbar-width:none}
.gyste-page-tile{position:relative;flex:0 0 min(74%,260px);scroll-snap-align:center;border-radius:18px;overflow:hidden;background:#0a1826;border:1px solid var(--line,#2a4050)}
.gyste-page-tile .gyste-page-open{display:block;width:100%;padding:0;margin:0;border:0;border-radius:0;background:none;color:inherit;text-align:left}
.gyste-page-cover{position:relative;display:block;width:100%;aspect-ratio:1/1;overflow:hidden}.gyste-page-cover canvas,.gyste-page-cover img{display:block;width:100%;height:100%;object-fit:cover}
.gyste-page-cover span{position:absolute;inset:0;display:grid;place-items:center;font-size:72px;text-shadow:0 6px 24px #000a}
.gyste-page-info{display:block;padding:10px 12px 4px}.gyste-page-info strong{display:block;font-size:17px}.gyste-page-info small{display:block;min-height:2.6em;margin-top:2px;line-height:1.3;white-space:normal}
.gyste-page-tile .gyste-page-follow{width:calc(100% - 20px);margin:6px 10px 12px;background:#fff;color:#0a1826;font-weight:800;border-color:#fff}.gyste-page-tile .gyste-page-follow[aria-pressed=true]{background:transparent;color:#a6f2df;border-color:#5de1c3}
.gyste-page-tile .gyste-page-hide{position:absolute;top:8px;right:8px;width:44px;height:44px;min-height:0;padding:0;margin:0;border:0;border-radius:50%;background:#000a;color:#fff}
.gyste-page-head{position:relative;border-radius:18px;overflow:hidden;margin-bottom:10px}.gyste-page-head .gyste-page-cover{aspect-ratio:16/9}
.gyste-page-photo{margin:0 0 12px}.gyste-page-photo img{display:block;width:100%;height:auto;border-radius:12px;margin-bottom:8px}`;
function style(d){if(!d.getElementById("gyste-paginas-style")){const s=el(d,"style");s.id="gyste-paginas-style";s.textContent=STYLE;d.head.append(s);}}
function coverOf(d,p,w=360){const box=el(d,"span","gyste-page-cover");if(p.photo){const i=el(d,"img");i.src=p.photo;i.alt="";i.loading="lazy";i.decoding="async";box.append(i);}else{const c=el(d,"canvas");c.width=w;c.height=w;try{cover(c,p.scene);}catch{}box.append(c,el(d,"span",null,p.icon));}return box;}
function followButton(d,p,{isFollowing,onFollow}){const b=el(d,"button","gyste-page-follow");b.type="button";const paint=()=>{const on=!!isFollowing(p.id);b.textContent=on?"✓ Siguiendo":"＋ Seguir";b.setAttribute("aria-pressed",String(on));b.setAttribute("aria-label",(on?"Dejar de seguir ":"Seguir ")+p.name);};b.onclick=()=>{onFollow(p.id);paint();};paint();return b;}
export function mountRail(host,{isFollowing=()=>false,onFollow=()=>{},onOpen=()=>{},storage}={}){
 const d=host.ownerDocument;if(storage===undefined)try{storage=globalThis.localStorage;}catch{}
 const hidden=readHidden(storage),list=suggest(isFollowing,hidden);if(!list.length){host.replaceChildren();return null;}style(d);
 const box=el(d,"section","panel gyste-paginas"),rail=el(d,"div","gyste-pages-rail");box.setAttribute("aria-label","Páginas que te pueden gustar");
 for(const p of list){const t=el(d,"article","gyste-page-tile"),o=el(d,"button","gyste-page-open"),info=el(d,"span","gyste-page-info"),x=el(d,"button","gyste-page-hide","✕");o.type=x.type="button";t.dataset.page=p.id;
  info.append(el(d,"strong",null,p.name),el(d,"small","muted",p.desc));o.append(coverOf(d,p),info);o.onclick=()=>onOpen(p.id);
  x.setAttribute("aria-label","No mostrar "+p.name);x.onclick=()=>{hidden.add(p.id);try{storage?.setItem(HIDE_KEY,JSON.stringify([...hidden]));}catch{}t.remove();if(!rail.children.length)box.remove();};
  t.append(o,followButton(d,p,{isFollowing,onFollow}),x);rail.append(t);}
 box.append(el(d,"h2",null,"✨ Páginas que te pueden gustar"),rail);host.replaceChildren(box);return box;
}
// Contenido de una página. Los módulos se cargan solo al abrirla.
export async function mountPage(host,id,{isFollowing=()=>false,onFollow=()=>{},load=u=>import(u),head=true}={}){
 const d=host.ownerDocument,p=PAGES.find(x=>x.id===id);if(!p)return false;style(d);
 const box=el(d,"div");host.replaceChildren(box);
 if(head){const h=el(d,"section","panel");const c=el(d,"div","gyste-page-head");c.append(coverOf(d,p,540));h.append(c,el(d,"h2",null,p.icon+" "+p.name),el(d,"p",null,p.desc),el(d,"p","muted","Página del equipo GYSTE."));const f=followButton(d,p,{isFollowing,onFollow});f.className="primary full";h.append(f);box.append(h);}
 const slot=()=>{const s=el(d,"div");box.append(s);return s;},fail=s=>{if(s.isConnected)s.replaceChildren(el(d,"p","panel muted","No se pudo cargar esta parte. Comprueba tu conexión."));};
 const jobs=[];
 for(const topic of p.news||[]){const s=slot();jobs.push(load("/gyste-noticias-v01.mjs?v=r219").then(m=>{if(s.isConnected)m.mount(s,{topic,only:true});}).catch(()=>fail(s)));}
 if(p.bib||p.items){const s=slot();jobs.push(load("/gyste-biblioteca-v01.mjs?v=r214").then(m=>{if(!s.isConnected)return;if(!d.getElementById("gyste-bib-style")){const st=el(d,"style");st.id="gyste-bib-style";st.textContent=m.STYLE;d.head.append(st);}const items=p.bib?m.rotate(m.library[p.bib].items,m.dayIndex()):daily(p.items),sec=el(d,"section","panel gyste-biblioteca"),cards=items.map(x=>m.card(d,x,p.name));if(p.items){sec.append(el(d,"h2",null,"🌟 El texto de hoy"),cards[0],el(d,"p","muted","Mañana aparece otro. Vuelve a verlo."),el(d,"h2",null,"Días anteriores"),...cards.slice(1));}else sec.append(...cards);s.append(sec);}).catch(()=>fail(s)));}
 for(const x of p.photos||[]){const f=el(d,"figure","panel gyste-page-photo"),i=el(d,"img"),c=el(d,"figcaption"),a=el(d,"a",null,"Fuente: "+x.source+" ↗");i.src=x.src;i.alt=x.title;i.loading="lazy";i.decoding="async";a.href=x.href;a.target="_blank";a.rel="noopener noreferrer";c.append(el(d,"strong",null,x.title),el(d,"br"),a);f.append(i,c);box.append(f);}
 await Promise.all(jobs);return true;
}
