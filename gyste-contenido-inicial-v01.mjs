export const editorialEntries=[
 {topic:"Ciencia costera",title:"¿Por qué el agua de mar no quita la sed?",body:"El agua de mar tiene tanta sal que el cuerpo pierde más agua al eliminar el exceso. Beberla puede empeorar la deshidratación. Para hidratarte, elige agua potable. ¿Qué pregunta sobre el océano quieres que respondamos después?",source:"NOAA",href:"https://oceanservice.noaa.gov/facts/drinksw.html"},
 {topic:"Calistenia desde cero",title:"Fuerza sin saltos: sentarse y levantarse",body:"Usa una silla firme, sin ruedas. Con los pies apoyados, levántate despacio y vuelve a sentarte con control. Empieza con pocas repeticiones, sin forzarte. ¿Qué movimiento te gustaría aprender después?",source:"NHS",href:"https://www.nhs.uk/live-well/exercise/strength-exercises/"},
 {topic:"Espiritualidad",title:"¿Qué significa para ti el «yo superior»?",body:"Para algunas personas, los ángeles y arcángeles son figuras de su fe. Otras usan «yo superior» como una metáfora. Podemos hablar del llamado «doble cuántico» como creencia espiritual, no como hecho demostrado por la física. Para hoy: ¿qué decisión tomaría la versión más serena de ti?"}
];
export const starterCourses=[
 {title:"Dibujo · De una forma a un objeto",lessons:[
  {title:"Dibuja una taza con tres formas",materials:"Papel, lápiz, goma y una taza.",steps:["Mira la taza de frente. Dibuja un óvalo para la boca, dos líneas para los lados y una curva para la base.","Forma el asa con dos curvas. Borra las líneas que quedarían detrás de la taza.","Repite mirando un poco desde arriba. Cambia primero el óvalo, no los detalles."],check:"En el segundo dibujo se ve más del interior. Si tapas el asa, ¿todavía se reconoce la taza?"},
  {title:"Da volumen con luz y sombra",materials:"El dibujo anterior, un lápiz y luz de ventana.",steps:["Pon la taza cerca de una ventana y mira cuál lado recibe más luz.","Separa zona clara, media y oscura. Deja el papel sin colorear en la más clara y aplica dos presiones de lápiz en las otras.","Añade la sombra sobre la mesa, más oscura junto a la base."],check:"A distancia se deben distinguir tres tonos y de dónde viene la luz."}]},
 {title:"Pintura · Tu primer paisaje",lessons:[
  {title:"Crea cinco tonos con un solo color",materials:"Papel grueso, pincel y témperas escolares azul y blanca.",steps:["Pinta cinco cuadros. En el primero usa azul puro y en el quinto, blanco.","Mezcla 4 partes de azul y 1 de blanco en el segundo, partes iguales en el tercero y 1 parte de azul y 4 de blanco en el cuarto.","Deja secar y ajusta los dos que más se parezcan."],check:"La escala pasa de oscuro a claro sin saltos hacia atrás."},
  {title:"Pinta montañas cercanas y lejanas",materials:"Tu escala de tonos, papel grueso y las mismas témperas.",steps:["Pinta el cielo con el tono más claro y deja secar.","Pinta una silueta lejana clara y otra más oscura delante, ocultando parte de la primera.","Usa el tono más oscuro para una loma al pie del dibujo."],check:"El tono y la superposición indican cuál montaña parece más lejana."}]},
 {title:"Madera · Un mosaico de mesa",lessons:[
  {title:"Ordena un patrón antes de pegar",materials:"Ocho palitos lisos de manualidades, cartón, lápiz y regla. Pueden sustituirse por tiras de cartón listas para colocar.",steps:["Alínea los extremos de los palitos sobre una línea recta.","Marca un punto arriba del primero, abajo del segundo y repite.","Míralos de lejos y corrige la separación antes de pegar."],check:"Se distinguen dos repeticiones de cuatro palitos y los extremos están alineados."},
  {title:"Fija y decora tu mosaico",materials:"El montaje anterior, cola escolar al agua y dos colores lavables.",steps:["Pega los palitos de nuevo sobre la línea. Deja secar conforme al envase.","Convierte los puntos en dos formas simples y usa un color para cada forma.","Ponle un título y úsalo como decoración, no como salvamanteles."],check:"Los palitos no se sueltan al levantar el cartón; el patrón se lee de izquierda a derecha."}]},
 {title:"Cuero · Un marcapáginas con cordón",lessons:[
  {title:"Diseña un marcapáginas en papel",materials:"Tira de papel doblada de unos 3 × 12 cm, lápiz, regla y dos colores.",steps:["Deja 2 cm libres arriba, donde iría el agujero.","Prueba una inicial en una cara y tres símbolos en la otra.","Pruébalo en un libro dejando solo el extremo superior fuera."],check:"Puedes encontrar y sacar la tira sin que el libro abulte."},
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
export function mountStarterAcademy(host){
 if(!host?.isConnected)return false;const d=host.ownerDocument;
 const section=el(d,"section","","panel");
 section.append(el(d,"h2","Taller Abierto GYSTE"),el(d,"p","Ocho lecciones de 10 a 15 minutos. Empieza con materiales sencillos y comprueba el resultado de cada ejercicio."));
 for(const c of starterCourses){
  const course=el(d,"details","","lesson");course.append(el(d,"summary",c.title+" · 2 lecciones"));
  for(const l of c.lessons){
   const lesson=el(d,"article");lesson.setAttribute("data-taller-lesson","");
   lesson.append(el(d,"h3",l.title),el(d,"p","Materiales: "+l.materials));
   const list=el(d,"ol");list.append(...l.steps.map(x=>el(d,"li",x)));
   lesson.append(list,el(d,"p","Comprueba: "+l.check));
   if(l.demo==="cuero-marcapaginas")lesson.append(leatherLessonMedia(d));
   course.append(lesson);
  }
  section.append(course);
 }
 host.replaceChildren(section);return true;
}

export function mountStarterShowcase(host,{goLearn=()=>{}}={}){
 if(!host?.isConnected)return false;const d=host.ownerDocument;
 const section=el(d,"section","","gyste-home-showcase");
 section.setAttribute("aria-label","Creaciones del Equipo GYSTE");
 const label=el(d,"div","","gyste-home-showcase-title");
 label.append(el(d,"small","PARA EMPEZAR","gyste-home-eyebrow"),el(d,"h2","Creaciones de GYSTE"));
 const row=el(d,"div","","gyste-showcase-row");
 const clip=el(d,"div","","gyste-showcase-tile");
 clip.append(el(d,"small","VÍDEO CORTO","gyste-home-eyebrow"),el(d,"strong","Una historia en seis segundos"),el(d,"p","Retrato animado · personaje ficticio"));
 const play=el(d,"button","Ver clip","gyste-showcase-button");play.type="button";
 play.onclick=()=>{if(!host.isConnected)return;const v=el(d,"video","","gyste-seed-video");v.controls=true;v.playsInline=true;v.preload="none";v.setAttribute("aria-label","Presentación animada de un personaje ficticio");v.src="/semilla-demo-media/clip-0.mp4";section.append(v);play.disabled=true;void v.play().catch(()=>{});};
 clip.append(play);
 const workshop=el(d,"div","","gyste-showcase-tile");
 workshop.append(el(d,"small","TALLER ABIERTO","gyste-home-eyebrow"),el(d,"strong","Aprende haciendo"),el(d,"p","Dibujo, pintura, madera y cuero"));
 const learn=el(d,"button","Ver las lecciones","gyste-showcase-button");learn.type="button";learn.onclick=()=>{if(host.isConnected)goLearn();};workshop.append(learn);
 row.append(clip,workshop);section.append(label,row);host.replaceChildren(section);return true;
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
  if(!root.open||root.dataset.loaded)return;root.dataset.loaded="1";
  const grid=el(d,"div","","gyste-gallery-row");
  for(const [name,title,step] of leatherAngles){
   const f=el(d,"figure","","gyste-leather-figure"),img=el(d,"img");
   img.loading="lazy";img.decoding="async";img.alt=title+": "+step;img.src="/taller-gyste/cuero-"+name+".svg";
   const c=el(d,"figcaption");c.append(el(d,"strong",title),el(d,"small",step,"muted"));f.append(img,c);grid.append(f);
  }
  const b=el(d,"button","Ver demostración de 16 s","secondary");
  b.type="button";b.onclick=()=>{
   if(!b.isConnected)return;const v=el(d,"video","","gyste-seed-video");v.controls=true;v.playsInline=true;v.preload="none";v.setAttribute("aria-label","Demostración ilustrada del marcapáginas con instrucciones escritas");v.src="/taller-gyste/cuero-marcapaginas.mp4";b.replaceWith(v);void v.play().catch(()=>{});
  };
  root.append(grid,b);
 });
 return root;
}
