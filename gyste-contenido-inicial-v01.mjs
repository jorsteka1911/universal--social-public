export const editorialEntries=[
 {topic:"Ciencia del océano",title:"¿Cómo nacen las olas del mar?",body:"El viento empuja la superficie y le transmite energía al agua. Esa energía puede viajar por el océano mucho después de que la ola salga de la zona donde se formó. ¿En qué playa te gusta observar el oleaje?",source:"NOAA",href:"https://oceanservice.noaa.gov/facts/wavesinocean.html"},
 {topic:"Calistenia desde cero",title:"Fuerza sin saltos: sentarse y levantarse",body:"Usa una silla firme, sin ruedas. Con los pies apoyados, levántate despacio y vuelve a sentarte con control. Empieza con pocas repeticiones, sin forzarte. ¿Qué movimiento te gustaría aprender después?",source:"NHS",href:"https://www.nhs.uk/live-well/exercise/strength-exercises/"},
 {topic:"Espiritualidad",title:"¿Qué significa para ti el «yo superior»?",body:"Para algunas personas, los ángeles y arcángeles son figuras de su fe. Otras usan «yo superior» como una metáfora. Podemos hablar del llamado «doble cuántico» como creencia espiritual, no como hecho demostrado por la física. Para hoy: ¿qué decisión tomaría la versión más serena de ti?"}
];
export const starterCourses=[
 {title:"Dibujo · De una forma a un objeto",lessons:[
  {title:"Dibuja una taza con tres formas",demo:"dibujo-taza",materials:"Papel, lápiz, goma y una taza.",steps:["Mira la taza de frente. Dibuja un óvalo para la boca, dos líneas para los lados y una curva para la base.","Forma el asa con dos curvas. Borra las líneas que quedarían detrás de la taza.","Repite mirando un poco desde arriba. Cambia primero el óvalo, no los detalles."],check:"En el segundo dibujo se ve más del interior. Si tapas el asa, ¿todavía se reconoce la taza?"},
  {title:"Da volumen con luz y sombra",demo:"dibujo-sombra",materials:"El dibujo anterior, un lápiz y luz de ventana.",steps:["Pon la taza cerca de una ventana y mira cuál lado recibe más luz.","Separa zona clara, media y oscura. Deja el papel sin colorear en la más clara y aplica dos presiones de lápiz en las otras.","Añade la sombra sobre la mesa, más oscura junto a la base."],check:"A distancia se deben distinguir tres tonos y de dónde viene la luz."}]},
 {title:"Pintura · Tu primer paisaje",lessons:[
  {title:"Crea cinco tonos con un solo color",demo:"pintura-tonos",materials:"Papel grueso, pincel y témperas escolares azul y blanca.",steps:["Pinta cinco cuadros. En el primero usa azul puro y en el quinto, blanco.","Mezcla 4 partes de azul y 1 de blanco en el segundo, partes iguales en el tercero y 1 parte de azul y 4 de blanco en el cuarto.","Deja secar y ajusta los dos que más se parezcan."],check:"La escala pasa de oscuro a claro sin saltos hacia atrás."},
  {title:"Pinta montañas cercanas y lejanas",demo:"pintura-paisaje",materials:"Tu escala de tonos, papel grueso y las mismas témperas.",steps:["Pinta el cielo con el tono más claro y deja secar.","Pinta una silueta lejana clara y otra más oscura delante, ocultando parte de la primera.","Usa el tono más oscuro para una loma al pie del dibujo."],check:"El tono y la superposición indican cuál montaña parece más lejana."}]},
 {title:"Madera · Un mosaico de mesa",lessons:[
  {title:"Ordena un patrón antes de pegar",demo:"madera-patron",materials:"Ocho palitos lisos de manualidades, cartón, lápiz y regla. Pueden sustituirse por tiras de cartón listas para colocar.",steps:["Alínea los extremos de los palitos sobre una línea recta.","Marca un punto arriba del primero, abajo del segundo y repite.","Míralos de lejos y corrige la separación antes de pegar."],check:"Se distinguen dos repeticiones de cuatro palitos y los extremos están alineados."},
  {title:"Fija y decora tu mosaico",demo:"madera-mosaico",materials:"El montaje anterior, cola escolar al agua y dos colores lavables.",steps:["Pega los palitos de nuevo sobre la línea. Deja secar conforme al envase.","Convierte los puntos en dos formas simples y usa un color para cada forma.","Ponle un título y úsalo como decoración, no como salvamanteles."],check:"Los palitos no se sueltan al levantar el cartón; el patrón se lee de izquierda a derecha."}]},
 {title:"Cuero · Un marcapáginas con cordón",lessons:[
  {title:"Diseña un marcapáginas en papel",demo:"cuero-diseno-papel",materials:"Tira de papel doblada de unos 3 × 12 cm, lápiz, regla y dos colores.",steps:["Deja 2 cm libres arriba, donde iría el agujero.","Prueba una inicial en una cara y tres símbolos en la otra.","Pruébalo en un libro dejando solo el extremo superior fuera."],check:"Puedes encontrar y sacar la tira sin que el libro abulte."},
  {title:"Acaba el marcapáginas con un lazo",demo:"cuero-marcapaginas",materials:"Pieza fina de cuero o cuero sintético ya recortada y perforada, y cordón corto de algodón. Si no tienes la pieza, termina con papel.",steps:["Dobla el cordón y pasa el doblez por el agujero.","Introduce sus extremos por el lazo y tira suavemente para ajustarlo.","Abre y cierra el libro con el lazo hacia fuera."],check:"El lazo no se suelta y el libro cierra sin abultarse."}]}
];
function el(doc,tag,value,cls){const n=doc.createElement(tag);if(value)n.textContent=value;if(cls)n.className=cls;return n;}
export function mountStarterEditorial(host){
 if(!host?.isConnected)return false;const d=host.ownerDocument;
 const fragments=editorialEntries.map(p=>{
  const card=el(d,"article","","post");card.setAttribute("data-gyste-starter-editorial","");
  card.append(el(d,"small","Equipo GYSTE · "+p.topic,"muted"),el(d,"h3",p.title),el(d,"p",p.body,"bodytext"));
  if(p.href){const source=el(d,"a","Fuente: "+p.source);source.href=p.href;source.target="_blank";source.rel="noopener noreferrer";card.append(source);}
  return card;
 });
 host.replaceChildren(...fragments);return true;
}
export function mountStarterAcademy(host,{memberId=""}={}){
 if(!host?.isConnected)return false;const d=host.ownerDocument;
 const section=el(d,"section","","panel");
 section.append(el(d,"h2","Taller Abierto GYSTE"),mountDrawingCourse(d,memberId));
 const practice=el(d,"details","","gyste-leather-media");practice.setAttribute("data-gyste-practice","");
 practice.append(el(d,"summary","Guías ilustradas de práctica"),el(d,"p","Son apoyos visuales, no grabaciones de una clase. Conservan los ejercicios y los materiales publicados anteriormente.","muted"));
 for(const c of starterCourses){
  const course=el(d,"details","","lesson");course.append(el(d,"summary",c.title+" · 2 lecciones"));
  for(const l of c.lessons){
   const lesson=el(d,"article");lesson.setAttribute("data-taller-lesson","");
   lesson.append(el(d,"h3",l.title),el(d,"p","Materiales: "+l.materials));
   const list=el(d,"ol");list.append(...l.steps.map(x=>el(d,"li",x)));
   lesson.append(list,el(d,"p","Comprueba: "+l.check));
   if(l.demo==="cuero-marcapaginas")lesson.append(leatherLessonMedia(d));
   else if(l.demo){
    lesson.append(demoControl(d,l.demo,l.title));
    if(l.demo.startsWith("dibujo-"))lesson.append(drawingSheet(d,l.demo,l.title));
   }
   course.append(lesson);
  }
  course.addEventListener("toggle",()=>{if(!course.open)for(const v of course.querySelectorAll("video"))v.pause();});
  practice.append(course);
 }
 practice.addEventListener("toggle",()=>{if(!practice.open)for(const v of practice.querySelectorAll("video"))v.pause();});
 section.append(practice);host.replaceChildren(section);return true;
}

export function mountStarterShowcase(host,{goLearn=()=>{}}={}){
 if(!host?.isConnected)return false;const d=host.ownerDocument;
 const section=el(d,"section","","gyste-home-showcase");
 section.setAttribute("aria-label","Creaciones del Equipo GYSTE");
 const label=el(d,"div","","gyste-home-showcase-title");
 label.append(el(d,"small","PARA EMPEZAR","gyste-home-eyebrow"),el(d,"h2","Creaciones de GYSTE"));
 const row=el(d,"div","","gyste-showcase-row");
 const clip=el(d,"div","","gyste-showcase-tile");
 clip.append(el(d,"small","CLASE REAL · AUDIO EN ESPAÑOL","gyste-home-eyebrow"),el(d,"strong","Del boceto al trazo final"),el(d,"p","Una mano repasa un dibujo a lápiz. Escucha cómo controlar el trazo."));
 const player=el(d,"div","","gyste-workshop-player");
 clip.append(realDrawingVideo(d,realDrawingLessons[0],{buttonText:"Ver vídeo de dibujo",target:player}));
 const workshop=el(d,"div","","gyste-showcase-tile");
 workshop.append(el(d,"small","TALLER ABIERTO","gyste-home-eyebrow"),el(d,"strong","Aprende haciendo"),el(d,"p","Dibujo, pintura, madera y cuero"));
 const learn=el(d,"button","Ver las lecciones","gyste-showcase-button");learn.type="button";learn.onclick=()=>{if(host.isConnected)goLearn();};workshop.append(learn);
 row.append(clip,workshop);section.append(label,row,player);host.replaceChildren(section);return true;
}

export const starterGallery=[
 {image:"/galeria-gyste/modelaje.webp",title:"Modelaje: azul y terracota",alt:"Modelo ficticia con ropa azul frente a una pared terracota",label:"Editorial visual · Imagen creada con IA"},
 {image:"/galeria-gyste/ciudad.webp",title:"Así imaginamos una calle antigua",alt:"Recreación de una calle de piedra con escalones y un arco al fondo",label:"Recreación histórica · Imagen creada con IA"}
];
export function mountStarterGallery(host){
 if(!host?.isConnected)return false;const d=host.ownerDocument,section=el(d,"section","","gyste-gallery");
 section.append(el(d,"h2","Galería de GYSTE"));
 const row=el(d,"div","","gyste-gallery-row");
 for(const p of starterGallery){
  const card=el(d,"figure","","gyste-gallery-card"),open=el(d,"a");
  open.href=p.image;open.target="_blank";open.rel="noopener noreferrer";open.setAttribute("aria-label","Ampliar "+p.title);
  const img=el(d,"img");img.loading="lazy";img.decoding="async";img.width=384;img.height=480;img.alt=p.alt;img.src=p.image;open.append(img);
  const caption=el(d,"figcaption");
  caption.append(el(d,"strong",p.title),el(d,"small",p.label,"muted"));
  card.append(open,caption);row.append(card);
 }
 section.append(row,memoriaDelMundo(d));host.replaceChildren(section);return true;
}

export const habanaAlbear={title:"La plaza de Albear en 1903",location:"La Habana Vieja, Cuba",year:1903,asset:"/galeria-gyste/habana-plaza-albear-1903.webp",source:"https://www.loc.gov/pictures/item/90711079/",record:"90711079",rights:"https://creativecommons.org/publicdomain/mark/1.0/"};
function memoriaDelMundo(d){
 const p=habanaAlbear,root=el(d,"details","","gyste-leather-media");root.setAttribute("data-gyste-memoria","");
 root.append(el(d,"summary","Memoria del Mundo · La Habana antigua"));
 root.addEventListener("toggle",()=>{
  if(!root.open||root.dataset.loaded)return;root.dataset.loaded="1";
  const fig=el(d,"figure","","gyste-leather-figure"),img=el(d,"img"),cap=el(d,"figcaption");
  img.alt="Fotografía en blanco y negro de la plaza de Albear, con el monumento rodeado de palmeras y gente en la calle.";
  img.width=850;img.height=679;img.loading="lazy";img.decoding="async";img.style.height="auto";img.src=p.asset;
  cap.append(el(d,"strong",p.title),el(d,"p",p.location+" · Fotografía histórica de archivo"),el(d,"p","La imagen muestra una escena cotidiana alrededor del monumento a Francisco de Albear, en la plaza que lleva su nombre."),el(d,"p","Library of Congress, Prints and Photographs Division · LCCN "+p.record,"muted"));
  const credit=el(d,"a","Ficha de archivo"),rights=el(d,"a","Dominio público");credit.href=p.source;rights.href=p.rights;
  for(const a of [credit,rights]){a.target="_blank";a.rel="noopener noreferrer";}cap.append(credit,d.createTextNode(" · "),rights);fig.append(img,cap);root.append(fig);
 });
 return root;
}

export const leatherAngles=[
 ["frente","Vista frontal","Pieza ya recortada y perforada. Dobla el cordón de algodón."],
 ["lazo","Acercamiento al agujero","Pasa el doblez por el agujero, desde el reverso al frente."],
 ["extremos","Detalle del nudo","Pasa ambas puntas por el lazo y tira suavemente."],
 ["reverso","Vista por detrás","Los dos ramales quedan juntos. Comprueba que el cordón no se suelte."]
];
function leatherLessonMedia(d){
 const root=el(d,"details","","gyste-leather-media");root.setAttribute("data-leather-media","");
 root.append(el(d,"summary","Ver los pasos ilustrados y el vídeo"));
 root.addEventListener("toggle",()=>{
  if(!root.open){root.querySelector("video")?.pause();return;}
  if(root.dataset.loaded)return;root.dataset.loaded="1";
  const grid=el(d,"div","","gyste-gallery-row");
  for(const [name,title,step] of leatherAngles){
   const f=el(d,"figure","","gyste-leather-figure"),img=el(d,"img");
   img.loading="lazy";img.decoding="async";img.alt=title+": "+step;img.src="/taller-gyste/cuero-"+name+".svg";
   const c=el(d,"figcaption");c.append(el(d,"strong",title),el(d,"small",step,"muted"));f.append(img,c);grid.append(f);
  }
  root.append(grid,demoControl(d,"cuero-marcapaginas","Acaba el marcapáginas con un lazo",{buttonText:"Ver demostración de 16 s"}));
 });
 return root;
}

export function workshopVideoPath(key){
 return starterCourses.some(c=>c.lessons.some(l=>l.demo===key))?"/taller-gyste/"+key+".mp4":null;
}
function demoControl(d,key,title,{buttonText="Ver demostración",target}={}){
 const root=el(d,"div","","gyste-workshop-control");
 root.setAttribute("data-workshop-demo",key);
 const b=el(d,"button",buttonText,target?"gyste-showcase-button":"secondary");
 b.type="button";b.setAttribute("aria-label",buttonText+": "+title);
 const area=target??el(d,"div","","gyste-workshop-player");
 const status=el(d,"p","","muted");status.setAttribute("role","status");
 b.onclick=()=>{
  const src=workshopVideoPath(key);
  if(!src||!b.isConnected||!area.isConnected||area.querySelector("video"))return;
  const scope=b.closest("[data-taller-lesson]")?.closest("section")??b.closest("section");
  for(const old of scope?.querySelectorAll("video")??[])old.pause();
  const v=el(d,"video","","gyste-seed-video");
  v.controls=true;v.playsInline=true;v.preload="none";
  v.setAttribute("aria-label","Demostración ilustrada: "+title);
  const close=el(d,"button","Cerrar vídeo","secondary");close.type="button";
  const reset=()=>{
   v.pause();v.removeAttribute("src");v.load();area.replaceChildren();b.hidden=false;
  };
  close.onclick=()=>{reset();status.textContent="";b.focus();};
  v.addEventListener("error",()=>{
   if(!v.isConnected)return;
   v.remove();close.remove();b.hidden=false;
   status.textContent="No se pudo cargar el vídeo. Puedes volver a intentarlo.";
  },{once:true});
  status.textContent="";b.hidden=true;v.src=src;area.append(v,close);
  void v.play().catch(()=>{});
 };
 root.append(b);if(!target)root.append(area);root.append(status);
 return root;
}

function drawingSheet(d,key,title){
 const box=el(d,"details","","gyste-leather-media");box.setAttribute("data-drawing-sheet","");
 box.append(el(d,"summary","Ver lámina de dibujo"));
 box.addEventListener("toggle",()=>{
  if(!box.open||box.dataset.loaded)return;box.dataset.loaded="1";
  const f=el(d,"figure","","gyste-leather-figure"),img=el(d,"img");
  img.alt="Lámina ilustrada: "+title;img.loading="lazy";img.decoding="async";img.src="/taller-gyste/"+key+".svg";
  f.append(img);box.append(f);
 });
 return box;
}


export const realDrawingLessons=[
 {id:"trazo",title:"Del boceto al trazo final",level:"1 · Control del lápiz",seconds:20,author:"DAV Grup 1",source:"https://www.pexels.com/video/person-drawing-1085986/",
 theory:"Separa dos tareas: primero haz líneas guía apenas visibles; después elige pocos bordes para reforzar. Así el dibujo no queda rodeado por un contorno igualmente oscuro.",
 alt:"En la grabación, una mano sostiene el papel y otra usa el lápiz junto al ojo de un bulldog dibujado.",caption:"Observa la mano que sostiene el papel y la punta del lápiz junto al ojo.",
 exercise:["Dibuja una forma sencilla con líneas tenues. Si prefieres, usa el dibujo de la taza de las guías ilustradas.","Sujeta el papel y repasa solo dos detalles con trazos cortos. Deja una parte del contorno con la presión inicial.","Aléjate del papel y comprueba que los detalles reforzados sean lo primero que ves."],
 transcript:"Primero, sujeta el papel con la otra mano. Fíjate en las líneas azules del boceto. Con el lápiz, repasa el borde del ojo con trazos cortos. No aprietes todavía. Luego refuerza solamente los pliegues que quieras destacar. Practica con cualquier dibujo sencillo."},
 {id:"sombra",title:"Del trazo suave a la sombra",level:"2 · Volumen y contraste",seconds:22,author:"Jay Kixs",source:"https://www.pexels.com/video/a-person-drawing-a-face-with-a-pencil-18551072/",
 theory:"Puedes oscurecer una zona acumulando trazos cortos en lugar de apretar el lápiz desde el primer momento. Reserva el blanco del papel para la zona clara.",
 alt:"En la grabación, una mano añade grafito cerca del párpado en un retrato hecho a lápiz.",caption:"Compara el grafito alrededor del párpado con las zonas claras que conserva el papel.",
 exercise:["Dibuja tres cuadros y crea un tono claro, uno intermedio y uno oscuro. Para oscurecer, añade otra capa de trazos.","Elige una dirección imaginaria para la luz y úsalos para sombrear un detalle del dibujo de la primera lección.","Entrecierra los ojos: deberías distinguir una zona clara y una oscura sin confundirlas."],
 transcript:"Mira los ojos del retrato: al principio, las líneas son ligeras. Con trazos cortos y juntos, añade grafito alrededor del párpado. Oscurece poco a poco donde quieras sombra y deja las partes claras sin cubrir."}
];
const drawingMedia=(lesson,ext)=>"/taller-gyste/dibujo-real/"+lesson.id+"."+ext;
const pexelsRights="https://www.pexels.com/license/";
function attribLink(d,label,href){
 const a=el(d,"a",label);a.href=href;a.target="_blank";a.rel="noopener noreferrer";return a;
}
function drawingCredit(d,l){
 const credit=el(d,"p","","muted");
 credit.append(d.createTextNode("Grabación: "+l.author+" · "),attribLink(d,"Ficha en Pexels",l.source),d.createTextNode(" · "),attribLink(d,"Licencia",pexelsRights));
 return credit;
}
function realDrawingVideo(d,l,{buttonText="Ver vídeo de la lección",target}={}){
 const root=el(d,"div","","gyste-workshop-control");root.setAttribute("data-real-drawing-video",l.id);
 const play=el(d,"button",buttonText,target?"gyste-showcase-button":"secondary");
 play.type="button";play.setAttribute("aria-label",buttonText+": "+l.title);
 const area=target??el(d,"div","","gyste-workshop-player");
 const status=el(d,"p","","muted");status.setAttribute("role","status");
 const help=el(d,"p","Grabación real · Narración sintética en español · Subtítulos incluidos","muted");
 play.onclick=()=>{
  if(!play.isConnected||!area.isConnected||area.querySelector("video"))return;
  for(const other of play.closest("section")?.querySelectorAll("video")??[])other.pause();
  const v=el(d,"video","","gyste-seed-video");v.controls=true;v.playsInline=true;v.preload="none";
  v.setAttribute("aria-label","Clase de dibujo: "+l.title);
  const controls=el(d,"div","","gyste-drawing-controls");
  const toggle=el(d,"button","Reproducir","secondary"),fs=el(d,"button","Pantalla completa","secondary"),close=el(d,"button","Cerrar vídeo","secondary");
  for(const btn of [toggle,fs,close])btn.type="button";
  const volume=el(d,"input");volume.type="range";volume.min="0";volume.max="1";volume.step=".05";volume.value="1";volume.setAttribute("aria-label","Volumen");
  const lv=el(d,"label","Volumen");lv.append(volume);
  const controlStatus=el(d,"p","","muted");controlStatus.setAttribute("role","status");
  v.onplay=()=>{toggle.textContent="Pausar";};v.onpause=()=>{toggle.textContent="Reproducir";};v.onended=()=>{toggle.textContent="Volver a reproducir";};
  toggle.onclick=()=>{if(v.paused){void v.play().catch(()=>{controlStatus.textContent="No se pudo reproducir. Vuelve a pulsar Reproducir.";});}else v.pause();};
  volume.oninput=()=>{const value=Number(volume.value);v.muted=value===0;v.volume=value;
   controlStatus.textContent=v.volume!==value&&value!==0?"Si no cambia el nivel, usa el botón de volumen del teléfono.":"";};
  v.onvolumechange=()=>{volume.value=String(v.muted?0:v.volume);};
  fs.onclick=async()=>{try{if(typeof v.webkitEnterFullscreen==="function")v.webkitEnterFullscreen();else if(v.requestFullscreen)await v.requestFullscreen();else controlStatus.textContent="Usa el control de pantalla completa del reproductor.";}catch{controlStatus.textContent="Usa el control de pantalla completa del reproductor."; }};
  const reset=()=>{
   v.pause();v.removeAttribute("src");v.load();area.replaceChildren();play.hidden=false;play.focus();
  };
  close.onclick=reset;
  v.addEventListener("error",()=>{if(v.isConnected){reset();status.textContent="No se pudo cargar el vídeo. Puedes volver a intentarlo."; }},{once:true});
  controls.append(toggle,lv,fs,close);status.textContent="";play.hidden=true;v.src=drawingMedia(l,"mp4");
  const transcript=el(d,"details","","gyste-leather-media");transcript.append(el(d,"summary","Leer la explicación"),el(d,"p",l.transcript));
  area.append(v,controls,controlStatus,help,transcript,drawingCredit(d,l));
  toggle.focus({preventScroll:true});
  void v.play().catch(()=>{if(v.isConnected)controlStatus.textContent="Pulsa Reproducir para iniciar el vídeo con audio.";});
 };
 root.append(play);if(!target)root.append(area);root.append(status);return root;
}
function mountDrawingCourse(d,memberId){
 const root=el(d,"section","","gyste-drawing-course");root.setAttribute("data-gyste-real-course","");
 const key=memberId?"gyste-dibujo-basico-v1:"+memberId:null;
 let storage,done=[];
 if(key)try{storage=d.defaultView.localStorage;const saved=JSON.parse(storage.getItem(key));if(Array.isArray(saved))done=realDrawingLessons.filter(l=>saved.includes(l.id)).map(l=>l.id);}catch{}
 const count=el(d,"p","","muted"),progress=el(d,"progress");progress.max=realDrawingLessons.length;progress.setAttribute("aria-label","Progreso del taller de dibujo");
 const savedStatus=el(d,"p","","muted");savedStatus.setAttribute("role","status");
 const sync=()=>{count.textContent=done.length+" de "+realDrawingLessons.length+" lecciones practicadas";progress.value=done.length;};sync();
 root.append(el(d,"small","DIBUJO · INICIACIÓN","gyste-home-eyebrow"),el(d,"h3","Del boceto a la sombra"),el(d,"p","Un taller inicial en dos pasos: controla el lápiz y luego da volumen con capas de grafito. Necesitas papel, lápiz y unos diez minutos para cada ejercicio."),count,progress,el(d,"p","El progreso de este taller se guarda solo en este navegador para tu cuenta.","muted"),savedStatus);
 for(const l of realDrawingLessons){
  const lesson=el(d,"details","","lesson");lesson.setAttribute("data-real-drawing-lesson",l.id);
  lesson.append(el(d,"summary",l.level+": "+l.title),el(d,"h4","Qué debes observar"),el(d,"p",l.theory),realDrawingVideo(d,l),drawingCredit(d,l));
  const figure=el(d,"figure","","gyste-leather-figure"),cap=el(d,"figcaption","Fotograma de la demostración. "+l.caption);
  figure.append(cap);
  lesson.addEventListener("toggle",()=>{
   if(!lesson.open){lesson.querySelector("video")?.pause();return;}
   if(figure.querySelector("img"))return;
   const img=el(d,"img");img.alt=l.alt;img.loading="lazy";img.decoding="async";img.src=drawingMedia(l,"webp");figure.prepend(img);
  });
  const practice=el(d,"ol");practice.append(...l.exercise.map(step=>el(d,"li",step)));
  const label=el(d,"label","","gyste-drawing-done"),box=el(d,"input");box.type="checkbox";box.checked=done.includes(l.id);box.disabled=!key;
  label.append(box,d.createTextNode("He hecho el ejercicio"));
  box.onchange=()=>{
   const revised=box.checked?[...new Set([...done,l.id])]:done.filter(id=>id!==l.id);
   try{if(!storage)throw new Error();storage.setItem(key,JSON.stringify(revised));done=revised;savedStatus.textContent="";sync();}
   catch{box.checked=done.includes(l.id);savedStatus.textContent="El navegador no permitió guardar el progreso.";}
  };
  lesson.append(figure,el(d,"h4","Practica"),practice,label);root.append(lesson);
 }
 return root;
}
