// Recuperado de la revisión 33a2f8f (PR #27); material original conservado.
function el(doc,tag,value,cls){const n=doc.createElement(tag);if(value)n.textContent=value;if(cls)n.className=cls;return n;}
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
 const root=el(d,"section","","panel gyste-drawing-course");root.setAttribute("data-gyste-real-course","");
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

export function mountRecoveredDrawing(host,memberId){
 if(!host?.isConnected||!memberId)return false;
 host.replaceChildren(mountDrawingCourse(host.ownerDocument,memberId));return true;
}
