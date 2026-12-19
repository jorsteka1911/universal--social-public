// GYSTE · Primeros pasos (r170): «Elige 3 temas o personas» con «Saltar por ahora».
// Los temas elegidos se guardan SOLO en este teléfono, como «Me interesa» del panel «Tu algoritmo»
// (gyste-para-ti-v01.mjs). Seguir a alguien usa la función follow() que ya tiene la app.
// Sin tablas nuevas, sin API nueva, sin gasto.
export const GOAL=3;
export function doneKey(uid){return "gyste-primeros-pasos-v1:"+uid;}
// Palabras clave: se comparan sin acentos con las palabras de cada publicación (mín. 4 letras).
export const TOPICS=[
 {id:"musica",emoji:"🎵",label:"Música",words:["musica","cancion","canciones","guitarra","cantar","concierto","salsa","reguetón"]},
 {id:"cocina",emoji:"🍲",label:"Cocina",words:["cocina","receta","recetas","comida","congri","postre","cocinar"]},
 {id:"deporte",emoji:"💪",label:"Deporte",words:["deporte","calistenia","rutina","entreno","futbol","beisbol","gimnasio","correr"]},
 {id:"arte",emoji:"🎨",label:"Arte y manualidades",words:["arte","dibujo","pintura","mosaico","madera","cuero","manualidades","artesania"]},
 {id:"negocios",emoji:"🏪",label:"Negocios",words:["negocio","negocios","venta","vender","emprender","tienda","precio","clientes"]},
 {id:"tecnologia",emoji:"📱",label:"Tecnología",words:["tecnologia","movil","telefono","internet","programar","aplicacion"]},
 {id:"familia",emoji:"👨‍👩‍👧",label:"Familia",words:["familia","hijos","hija","madre","padre","abuela","bebe"]},
 {id:"viajes",emoji:"✈️",label:"Viajes",words:["viaje","viajes","playa","malecon","paseo","ciudad","turismo"]},
 {id:"humor",emoji:"😂",label:"Humor",words:["humor","chiste","chistes","risa","gracioso"]},
 {id:"moda",emoji:"👗",label:"Moda y belleza",words:["moda","ropa","belleza","peinado","maquillaje","estilo"]},
 {id:"aprender",emoji:"📚",label:"Aprender",words:["aprender","curso","cursos","clase","taller","historia","idiomas"]},
 {id:"naturaleza",emoji:"🌿",label:"Naturaleza",words:["naturaleza","plantas","jardin","animales","mascotas","campo"]}
];
const norm=w=>String(w).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
export function topicWords(ids){const out=[];for(const t of TOPICS)if(ids.includes(t.id))for(const w of t.words){const n=norm(w);if(n.length>=4&&/^[\p{L}\p{N}]+$/u.test(n)&&!out.includes(n))out.push(n);}return out;}
// Añade los temas elegidos como «Me interesa» al gusto local (formato de cleanTaste).
export function applyTopics(taste,ids,{cleanTaste,now=Date.now()}={}){
 const t=typeof cleanTaste==="function"?cleanTaste(taste):(taste||{sig:{authors:{},words:{}},yes:{authors:{},words:{}},no:{authors:{},words:{},posts:{}}});
 for(const w of topicWords(ids)){t.yes.words[w]=now;delete t.no.words[w];}
 return typeof cleanTaste==="function"?cleanTaste(t):t;
}
// Personas activas: autores de publicaciones públicas recientes, sin mí, sin quien ya sigo ni bloqueados.
export function rankActiveAuthors(rows,{uid,following=new Set(),blocked=new Set(),limit=6}={}){
 const n=new Map(),last=new Map();
 for(const r of rows||[]){const a=r?.user_id;if(!a||a===uid||following.has(a)||blocked.has(a))continue;n.set(a,(n.get(a)||0)+1);const t=Date.parse(r.created_at)||0;if(t>(last.get(a)||0))last.set(a,t);}
 return [...n].sort((x,y)=>y[1]-x[1]||(last.get(y[0])||0)-(last.get(x[0])||0)||(x[0]<y[0]?-1:1)).slice(0,limit).map(([user_id,posts])=>({user_id,posts}));
}
export function shouldShow({done,followingCount,newUser}){return !done&&(newUser||followingCount===0);}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export function cardHTML({people=[],chosen=[],followed=new Set(),peopleState="ok"}={}){
 const count=chosen.length+people.filter(p=>followed.has(p.user_id)).length;
 const topics=TOPICS.map(t=>`<button type="button" class="gp-chip" data-gp-topic="${t.id}" aria-pressed="${chosen.includes(t.id)}">${t.emoji} ${esc(t.label)}</button>`).join("");
 const ppl=peopleState==="loading"?'<p class="muted">Buscando personas activas…</p>':people.length?`<ul class="gp-people">${people.map(p=>`<li><span class="gp-person"><b>${esc(p.display_name||"Miembro de Gyste")}</b>${p.username?`<small class="muted">@${esc(p.username)}</small>`:""}</span><button type="button" class="secondary gp-follow" data-gp-follow="${esc(p.user_id)}" aria-pressed="${followed.has(p.user_id)}">${followed.has(p.user_id)?"✓ Siguiendo":"Seguir"}</button></li>`).join("")}</ul>`:'<p class="muted">Todavía no hay personas activas para sugerirte. Elige temas: es suficiente.</p>';
 return `<section class="panel gyste-primeros" aria-labelledby="gp-title">
 <h2 id="gp-title">👋 Empieza en 1 minuto</h2>
 <p>Elige <b>${GOAL} temas o personas</b> y «Para ti» te enseñará lo que te gusta desde hoy.</p>
 <h3>Temas</h3><div class="gp-chips">${topics}</div>
 <h3>Personas activas</h3>${ppl}
 <p class="gp-count" role="status" aria-live="polite">${Math.min(count,GOAL)} de ${GOAL} elegidos${count>GOAL?` (+${count-GOAL})`:""}</p>
 <div class="gp-actions"><button type="button" class="gp-done" data-gp-done ${count>=GOAL?"":"disabled"}>${count>=GOAL?"Listo, ver mi Inicio":`Elige ${GOAL-Math.min(count,GOAL)} más`}</button><button type="button" class="ghost" data-gp-skip>Saltar por ahora</button></div>
 <p class="muted gp-note">Los temas se guardan solo en este teléfono. Puedes cambiarlos cuando quieras en «🧭 Tu algoritmo».</p>
</section>`;
}
