// GYSTE r211 · Biblioteca de contenido real mientras llegan los vídeos con IA.
// Cada tarjeta está marcada como lo que es: texto escrito con IA por el equipo GYSTE, con su tema y, cuando existe, su fuente.
// No son publicaciones de usuarios ni de personas reales.
export const LABEL="📝 Escrito con IA · Equipo GYSTE";
const WHO="https://www.who.int/news-room/fact-sheets/detail/physical-activity",NHS_F="https://www.nhs.uk/live-well/exercise/strength-exercises/",NHS_M="https://www.nhs.uk/mental-health/self-help/tips-and-support/mindfulness/",NASA_V="https://science.nasa.gov/venus/";
export const library={
 calistenia:{name:"💪 Calistenia",items:[
  {title:"¿Cuánto ejercicio necesita de verdad un adulto?",body:"La Organización Mundial de la Salud recomienda a los adultos entre 150 y 300 minutos a la semana de actividad moderada (como caminar rápido) y ejercicios de fuerza al menos dos días por semana. Son unos 20 a 40 minutos al día. ¿Cuántos haces tú?",source:"OMS",href:WHO},
  {title:"De la pared al suelo: la escalera de las flexiones",body:"Si todavía no puedes hacer una flexión, empieza contra la pared. Cuando hagas 15 seguidas, pasa a una mesa firme; después, con las rodillas en el suelo; y al final, la flexión completa. Cada escalón dura semanas, no días. ¿En qué escalón estás?",source:"Progresión clásica de entrenamiento con el propio peso"},
  {title:"La sentadilla que protege tus rodillas",body:"Pies a la anchura de los hombros, peso en los talones, pecho arriba y baja como si te sentaras en una silla. Las rodillas siguen la dirección de las puntas de los pies. Empieza con una silla detrás: toca y sube. 3 series de 10.",source:"NHS",href:NHS_F},
  {title:"Plancha: menos tiempo, mejor postura",body:"Una plancha de 20 segundos con el cuerpo recto vale más que un minuto con la cadera caída. Aprieta el abdomen y los glúteos, mira al suelo y respira. Cuando aguantes 30 segundos perfectos, añade 10 más.",source:"Técnica básica de entrenamiento"},
  {title:"¿Por qué no hay que entrenar fuerza todos los días igual?",body:"El músculo se hace más fuerte mientras descansa, no mientras entrenas. Por eso muchos entrenadores alternan: un día tren superior, otro piernas, otro descanso activo (caminar). Dormir bien también es entrenar.",source:"Principio de recuperación"},
  {title:"Tu primera dominada empieza colgado",body:"Cuélgate de una barra con los brazos estirados 10 a 20 segundos. Después prueba la dominada australiana: una barra baja, los pies en el suelo y tira del pecho hacia la barra. Con semanas de constancia llega la primera dominada completa.",source:"Progresión clásica de calistenia"},
  {title:"Fondos en una silla: tríceps sin gimnasio",body:"Manos en el borde de una silla firme, piernas dobladas y baja despacio doblando los codos hacia atrás, sin bajar más de lo cómodo para tus hombros. 3 series de 8. Si te duele el hombro, para.",source:"Ejercicio básico con el propio peso"},
  {title:"Circuito de 10 minutos sin material",body:"Un minuto de cada, descansando 30 segundos: sentadillas, flexiones (en el escalón que te toque), zancadas, plancha y marcha en el sitio levantando rodillas. Repite el circuito dos veces. Sirve en casa, en un parque o en una azotea.",source:"Entrenamiento en circuito"},
  {title:"El calentamiento que casi todos se saltan",body:"Antes de entrenar: 2 minutos de marcha en el sitio, círculos de hombros, de cadera y de tobillos, y 10 sentadillas suaves. El cuerpo caliente se mueve mejor y se lesiona menos.",source:"Recomendación general de calentamiento"},
  {title:"Mayores de 60: la fuerza también es para ti",body:"La OMS recomienda a las personas mayores ejercicios de equilibrio y fuerza varios días a la semana para prevenir caídas. Levantarse de una silla sin manos, ponerse de puntillas agarrado a una mesa y caminar en línea recta son un gran comienzo.",source:"OMS",href:WHO},
  {title:"La vertical contra la pared, paso a paso",body:"Primero aguanta en posición de flexión con los pies en la pared a la altura de las rodillas. Sube poco a poco los pies y acerca las manos a la pared. Hazlo sobre una superficie blanda y nunca sin haber dominado la plancha.",source:"Progresión de equilibrio invertido"},
  {title:"Respira bien al hacer fuerza",body:"Suelta el aire en el esfuerzo (al subir de la sentadilla, al empujar en la flexión) y tómalo al bajar. Aguantar la respiración en cada repetición sube la tensión y cansa antes.",source:"Técnica básica de respiración en el ejercicio"}]},
 calma:{name:"🌅 Calma y espiritualidad",items:[
  {title:"Un minuto para volver a ti",body:"Siéntate, apoya los pies y nota cinco respiraciones sin cambiarlas. Solo míralas pasar. La atención plena consiste en darse cuenta de lo que ocurre ahora, sin juzgarlo. ¿Qué has notado?",source:"NHS",href:NHS_M},
  {title:"Respiración en caja: 4-4-4-4",body:"Toma aire en 4 segundos, aguanta 4, suelta en 4 y espera 4. Repite cuatro veces. Es una forma sencilla de bajar el ritmo cuando estás nervioso.",source:"Técnica de respiración pausada"},
  {title:"Tres cosas buenas de hoy",body:"Antes de dormir escribe tres cosas buenas que te pasaron, aunque sean pequeñas: un café, un mensaje, el sol. Hay estudios que relacionan escribir lo que agradeces con sentirse mejor. ¿Cuáles son las tuyas hoy?",source:"Investigación sobre gratitud (Emmons y McCullough, 2003)"},
  {title:"Perdonar no es olvidar",body:"Muchas tradiciones espirituales enseñan que perdonar es soltar un peso que llevas tú, no darle la razón al otro. No hace falta decirlo en voz alta: empieza por no repetir la herida cada día en tu cabeza.",source:"Reflexión de distintas tradiciones espirituales"},
  {title:"Lo que depende de ti y lo que no",body:"Los filósofos estoicos dividían la vida en dos cajas: lo que depende de ti (tus actos, tus palabras) y lo que no (el tiempo, lo que otros piensan). Pon hoy tu energía solo en la primera caja.",source:"Filosofía estoica (Epicteto)"},
  {title:"La ceiba: el árbol que en Cuba se respeta",body:"En la tradición popular cubana la ceiba es un árbol sagrado; muchas personas le piden protección o le dan tres vueltas en silencio. Sea cual sea tu fe, sentarse a la sombra de un árbol grande invita a la calma.",source:"Tradición popular cubana"},
  {title:"Caminar en silencio diez minutos",body:"Sal a caminar sin auriculares. Fíjate en tres sonidos, tres colores y cómo apoyas los pies. Caminar al aire libre combina movimiento y pausa mental.",source:"Práctica de atención plena al caminar"},
  {title:"Sol y luna: el equilibrio del día",body:"Por la mañana, como el sol: una intención para el día. Por la noche, como la luna: una cosa que sueltas. Dos frases al día bastan para ordenar la cabeza.",source:"Ejercicio de reflexión de GYSTE"},
  {title:"Una carta a quien extrañas",body:"Escribe una carta a una persona que echas de menos, aunque no la vayas a enviar. Ponerle palabras a lo que sientes ayuda a ordenar la tristeza. Puedes guardarla o leerla en voz alta.",source:"Escritura expresiva"},
  {title:"El cuerpo también guarda la tensión",body:"Recorre tu cuerpo de los pies a la cabeza y pregúntate dónde aprietas: mandíbula, hombros, manos. Suelta cada zona al soltar el aire. Dos minutos antes de dormir.",source:"Escaneo corporal (atención plena)"},
  {title:"El «yo superior» como guía",body:"Para algunas personas es una realidad espiritual; para otras, una imagen. En los dos casos sirve la misma pregunta: ¿qué haría hoy la versión más serena y sabia de mí?",source:"Creencia espiritual, no un hecho demostrado"},
  {title:"Si la tristeza no se va",body:"Las prácticas de calma ayudan, pero no sustituyen a un profesional. Si llevas semanas sintiéndote mal, hablar con tu médico de cabecera es un paso valiente, no una debilidad.",source:"Recomendación de salud"}]},
 curiosidades:{name:"🔭 Curiosidades reales",items:[
  {title:"En Venus un día dura más que un año",body:"Venus tarda unos 243 días terrestres en girar sobre sí mismo y unos 225 en dar la vuelta al Sol. Además gira al revés que casi todos los planetas: allí el Sol sale por el oeste.",source:"NASA",href:NASA_V},
  {title:"El pulpo tiene tres corazones",body:"Dos bombean sangre a las branquias y uno al resto del cuerpo. Y su sangre es azul, porque transporta el oxígeno con cobre en lugar de hierro.",source:"Biología marina"},
  {title:"El ave más pequeña del mundo es cubana",body:"El zunzuncito (Mellisuga helenae) vive solo en Cuba y mide unos 5 a 6 centímetros. Sus alas baten decenas de veces por segundo.",source:"Ornitología"},
  {title:"La luz del Sol que ves ya es del pasado",body:"La luz tarda unos 8 minutos y 20 segundos en llegar del Sol a la Tierra. Si el Sol se apagara, tardaríamos ese tiempo en enterarnos.",source:"Astronomía"},
  {title:"El plátano es una baya; la fresa, no",body:"Para la botánica, una baya nace de una sola flor con un solo ovario y lleva las semillas dentro. El plátano cumple; la fresa lleva las semillas por fuera.",source:"Botánica"},
  {title:"Un bebé tiene más huesos que un adulto",body:"Al nacer tenemos alrededor de 270 a 300 piezas óseas. Muchas se van uniendo al crecer, y un adulto tiene 206 huesos.",source:"Anatomía humana"},
  {title:"Las tortugas marinas vuelven a su playa",body:"Muchas hembras de tortuga marina regresan, años después, a poner huevos en la misma zona de costa donde nacieron. Se cree que se orientan con el campo magnético de la Tierra.",source:"Biología marina"},
  {title:"La miel bien guardada casi no se estropea",body:"Tiene muy poca agua y es ácida, así que a las bacterias les cuesta vivir en ella. Si cristaliza, sigue siendo buena: un baño maría suave la vuelve líquida.",source:"Ciencia de los alimentos"},
  {title:"Dormir también es entrenar",body:"Se recomienda que los adultos duerman al menos 7 horas. Mientras dormimos, el cuerpo repara tejidos y el cerebro ordena lo aprendido durante el día.",source:"Recomendaciones de sueño para adultos"},
  {title:"Las olas viajan miles de kilómetros",body:"Una ola puede nacer con una tormenta en medio del océano y llegar días después a una playa lejana. Lo que viaja es la energía, no el agua.",source:"NOAA",href:"https://oceanservice.noaa.gov/facts/wavesinocean.html"},
  {title:"El corazón late unas 100.000 veces al día",body:"A unas 70 pulsaciones por minuto, el corazón de un adulto en reposo late unas 100.000 veces al día, sin descanso, toda la vida.",source:"Fisiología humana"},
  {title:"Los árboles se avisan entre sí",body:"Algunas plantas, cuando un insecto las ataca, liberan sustancias en el aire que hacen que plantas cercanas preparen sus defensas. Los científicos lo siguen estudiando.",source:"Botánica (investigación en curso)"}]}
};
export const STYLE=`.gyste-biblioteca .gyste-bib-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
.gyste-biblioteca .gyste-bib-tabs button[aria-pressed=true]{border-color:#5de1c3;color:#a6f2df}
.gyste-biblioteca article{margin:8px 0}.gyste-bib-label{display:inline-block;font-size:12px;padding:2px 8px;border-radius:10px;background:#1b2b3a;color:#ffe6a6;border:1px solid #ffd76a55}`;
export function dayIndex(date=new Date()){return Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/864e5);}
// Orden que cambia cada día, para que quien vuelva vea primero otras tarjetas.
export function rotate(items,day=dayIndex()){const n=items.length;if(!n)return [];const k=((day%n)+n)%n;return [...items.slice(k),...items.slice(0,k)];}
function el(d,tag,text,cls){const n=d.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;}
export function card(d,item,cat){const a=el(d,"article","","post");a.setAttribute("data-gyste-biblioteca","");a.append(el(d,"small",LABEL+" · "+cat,"gyste-bib-label"),el(d,"h3",item.title),el(d,"p",item.body,"bodytext"));
 if(item.href){const s=el(d,"a","Fuente: "+item.source);s.href=item.href;s.target="_blank";s.rel="noopener noreferrer";a.append(s);}else if(item.source)a.append(el(d,"small","Fuente: "+item.source,"muted"));return a;}
export function mount(host,{day=dayIndex(),per=3}={}){
 if(!host?.isConnected)return false;const d=host.ownerDocument;
 if(!d.getElementById("gyste-bib-style")){const s=d.createElement("style");s.id="gyste-bib-style";s.textContent=STYLE;d.head.appendChild(s);}
 const keys=Object.keys(library);let cur=keys[day%keys.length],shown=per;
 const sec=el(d,"section","","panel gyste-biblioteca");sec.append(el(d,"h2","Mientras llegan los vídeos"),el(d,"p","Contenido real escrito con IA por el equipo GYSTE. Cada tarjeta indica su fuente.","muted"));
 const tabs=el(d,"div","","gyste-bib-tabs");tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Temas");
 const list=el(d,"div");const more=el(d,"button","Ver más","secondary full");more.type="button";
 const draw=()=>{const items=rotate(library[cur].items,day);list.replaceChildren(...items.slice(0,shown).map(x=>card(d,x,library[cur].name)));more.hidden=shown>=items.length;tabs.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.bib===cur)));};
 for(const k of keys){const b=el(d,"button",library[k].name,"secondary");b.type="button";b.dataset.bib=k;b.onclick=()=>{cur=k;shown=per;draw();};tabs.append(b);}
 more.onclick=()=>{shown+=per;draw();};
 sec.append(tabs,list,more);host.replaceChildren(sec);draw();return true;
}
