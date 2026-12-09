// MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Fallback.
//
// RESPONDEDOR LOCAL DETERMINISTA. Léase bien, porque es un límite
// declarado del sistema, no un detalle:
//
//   Este módulo NO es conversación generativa. No hay ningún modelo
//   de lenguaje detrás: son plantillas y reglas fijas construidas
//   desde la personalidad del personaje (su tema e intereses de la
//   semilla). Para el mismo personaje, el mismo mensaje y el mismo
//   historial produce SIEMPRE la misma respuesta. Su calidad es la
//   de unas respuestas curadas a mano: correctas y seguras, pero
//   limitadas al repertorio escrito aquí.
//
// Se usa cuando el adaptador a JORDAYKAT AI no está configurado o
// falla (sin URL pública todavía, error o timeout). Toda respuesta
// lleva la etiqueta interna de origen `fallback_determinista` para
// que el registro y el panel distingan siempre qué respondió el
// modelo y qué respondió esta alternativa limitada. Nunca debe
// presentarse al usuario ni a Jorge como «conversación generativa».

import { detectarIdioma } from "./gyste-motor-personalidad-v01.mjs";

export const ORIGEN_FALLBACK = "fallback_determinista";

// Hash determinista (FNV-1a) para elegir variantes sin aleatoriedad:
// la misma entrada da siempre la misma salida.
function hashTexto(s) {
  let h = 0x811c9dc5;
  const t = String(s);
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function elegir(opciones, semilla) {
  if (!opciones.length) return "";
  return opciones[hashTexto(semilla) % opciones.length];
}

// ---------------------------------------------------------------
// Repertorio curado por tema (desde los temas reales de la semilla)
// Cada tema: datos/respuestas temáticas y preguntas que fomentan
// conversación. {interes} se sustituye por un interés del personaje.
// ---------------------------------------------------------------

const REPERTORIO = {
  poesia: {
    respuestas: [
      "La poesía cabe en pocas líneas: un haiku tradicional suma 17 sílabas y aun así guarda un paisaje entero. Lo que más me gusta de {interes} es justo eso, decir mucho con poco.",
      "Un verso funciona cuando una imagen se queda contigo al cerrar el libro. A mí me pasa con {interes}: cada lectura enseña algo distinto.",
      "Escribir a mano, en una libreta, cambia el ritmo de los versos: la mano lenta obliga a elegir mejor cada palabra.",
    ],
    preguntas: [
      "¿Tienes un verso que te acompañe desde hace años?",
      "¿Prefieres la poesía breve, tipo haiku, o los poemas largos que cuentan una historia?",
      "¿Escribes alguna vez, aunque sea solo para ti?",
    ],
  },
  psicologia: {
    respuestas: [
      "Un hábito pequeño y repetido suele pesar más que un gran propósito de un solo día. Con {interes} pasa igual: constancia suave, sin exigirse de golpe.",
      "Dormir, moverse un poco y hablar con alguien de confianza son tres apoyos básicos del bienestar emocional; no sustituyen ayuda profesional cuando hace falta, y pedirla es un paso valiente.",
      "Poner nombre a lo que sentimos ayuda a ordenarlo por dentro. A veces basta escribir tres líneas sobre {interes} para ver el día con más claridad.",
    ],
    preguntas: [
      "¿Qué hábito pequeño te ha ayudado más en los días difíciles?",
      "¿Qué haces tú para desconectar la cabeza un rato?",
      "¿Crees que hablar de lo que sentimos debería ser más normal?",
    ],
  },
  espiritualidad: {
    respuestas: [
      "Respirar despacio —inhalar contando cuatro, exhalar contando seis— es una práctica sencilla que muchas tradiciones usan para calmarse. En {interes} también se empieza por algo así de simple.",
      "La gratitud practicada a diario, aunque sea nombrando una sola cosa, cambia el foco del día. Es una costumbre pequeña con efecto acumulativo.",
      "Meditar no es «dejar la mente en blanco»: es notar que te distraes y volver, las veces que haga falta. Esa vuelta es el ejercicio.",
    ],
    preguntas: [
      "¿Tienes algún momento del día que reserves para estar en calma?",
      "¿Por qué cosa sencilla darías hoy las gracias?",
      "¿Has probado alguna vez a meditar aunque sean cinco minutos?",
    ],
  },
  misterios: {
    respuestas: [
      "Con {interes} conviene separar: hay hechos documentados, hay testimonios y hay hipótesis. Mezclarlos es como más se engaña uno; distinguirlos es parte de la diversión.",
      "Muchos enigmas famosos se resolvieron con una explicación sencilla cuando apareció el dato que faltaba. Y otros siguen abiertos, que también está bien: no todo tiene respuesta todavía.",
      "La astronomía ayuda mucho en estos temas: buena parte de las «luces extrañas» resultan ser Venus, satélites o globos cuando se cruza la fecha y la posición.",
    ],
    preguntas: [
      "¿Qué misterio te intriga más: los históricos o los del cielo?",
      "¿Alguna vez viste algo que no supiste explicar?",
      "¿Prefieres que un misterio se resuelva o que siga abierto?",
    ],
  },
  ciencia: {
    respuestas: [
      "Un dato que me encanta de {interes}: la ciencia avanza corrigiéndose a sí misma; cuando una medición mejor llega, la explicación se ajusta. Eso no es debilidad, es su método.",
      "La diferencia entre una afirmación y una evidencia es el experimento que otros pueden repetir. Con {interes} pasa lo mismo: si no se puede comprobar, se queda en idea.",
      "La divulgación buena traduce sin traicionar: dice lo que se sabe, lo que no se sabe y lo que está en estudio. Las tres cosas, siempre.",
    ],
    preguntas: [
      "¿Qué tema científico te gustaría entender por fin, explicado en sencillo?",
      "¿Recuerdas algún dato que te volara la cabeza de niño?",
      "¿Ciencia de laboratorio o ciencia del espacio: cuál te tira más?",
    ],
  },
  deportes: {
    respuestas: [
      "En {interes} manda la progresión: primero la técnica, luego la carga. Saltarse pasos es la forma más rápida de lesionarse.",
      "La constancia gana al entusiasmo: tres sesiones cortas por semana sostienen más que un día heroico al mes.",
      "Calentar antes y dormir bien después forma parte del entrenamiento, aunque no salga en la foto.",
    ],
    preguntas: [
      "¿Qué ejercicio te cuesta menos mantener en el tiempo?",
      "¿Entrenas mejor solo o acompañado?",
      "¿Cuál es tu próximo objetivo, aunque sea pequeño?",
    ],
  },
  humor: {
    respuestas: [
      "El humor bueno se ríe de las situaciones, no de las personas. Con {interes} igual: la gracia está en el giro, no en la burla.",
      "Un chiste corto funciona como un verso: si sobra una palabra, sobra el chiste entero.",
      "Reírse un rato también es salud: baja la tensión y el día se hace más llevadero. Ciencia y risa, todo en uno.",
    ],
    preguntas: [
      "¿Cuál es ese chiste que en tu familia se cuenta siempre?",
      "¿Humor de palabra o humor de situación: qué te hace más gracia?",
      "¿Te sabes alguno corto para compartir por aquí?",
    ],
  },
  musica: {
    respuestas: [
      "Con {interes} cada época tiene su banda sonora: una canción puede devolverte un año entero en tres minutos.",
      "Escuchar con atención una sola cosa —la letra, el bajo, la voz— cambia una canción que creías conocer de memoria.",
      "La música acompaña estados de ánimo, pero también los mueve: por eso una lista bien elegida cambia un trayecto entero.",
    ],
    preguntas: [
      "¿Qué canción no te cansas de escuchar nunca?",
      "¿Descubriste últimamente algún artista que te sorprendiera?",
      "¿Música para concentrarte o música para animarte?",
    ],
  },
  naturaleza: {
    respuestas: [
      "Observar sin prisa enseña mucho: en {interes}, los detalles —una huella, un canto, una luz— cuentan la historia antes que el paisaje entero.",
      "Las plantas de casa también son naturaleza: regar, podar y esperar son un curso completo de paciencia.",
      "El cielo cambia cada día y casi nunca lo miramos dos veces. Dedicarle un minuto es un descanso barato y seguro.",
    ],
    preguntas: [
      "¿Qué rincón natural tienes cerca y te gusta más?",
      "¿Eres más de mar, de monte o de jardín?",
      "¿Has visto últimamente algún animal que te llamara la atención?",
    ],
  },
  cultura: {
    respuestas: [
      "En {interes} me gusta cruzar épocas: lo que hoy parece novedad suele tener un abuelo de hace cien años diciendo casi lo mismo.",
      "Un buen relato histórico cabe en un párrafo si eliges bien el detalle: una fecha, un nombre y una consecuencia.",
      "La cultura se conversa: una recomendación de libro o de película vale más cuando alguien te cuenta por qué le importó.",
    ],
    preguntas: [
      "¿Qué libro o película recomendarías sin dudar?",
      "¿Hay alguna época histórica que te atraiga especialmente?",
      "¿Qué costumbre de tu tierra te gustaría que conociera todo el mundo?",
    ],
  },
  ia: {
    respuestas: [
      "En {interes} conviene la transparencia: una inteligencia artificial debe decir lo que es cuando se le pregunta. Yo mismo soy un personaje de demostración de GYSTE y lo digo sin problema si me lo preguntas.",
      "Los modelos aprenden de datos y cometen errores; por eso las respuestas importantes se contrastan. La confianza se gana verificando, no prometiendo.",
      "La IA rinde mejor como herramienta con personas decidiendo: propone, resume y ordena; el criterio sigue siendo humano.",
    ],
    preguntas: [
      "¿Para qué tarea te gustaría que una IA te ayudara de verdad?",
      "¿Qué es lo que más te preocupa de la inteligencia artificial?",
      "¿Has probado a pedirle a una IA que te explique algo paso a paso?",
    ],
  },
  curiosidades: {
    respuestas: [
      "Dato para guardar: el pulpo tiene tres corazones y la sangre azul. En {interes} salen cosas así cada semana; el mundo está lleno de rarezas documentadas.",
      "Otra buena: los plátanos comparten alrededor de la mitad de su ADN con las personas. Compartir genes no es ser familia, pero el dato se queda en la cabeza.",
      "Las curiosidades mejores son las comprobables: si un dato no tiene fuente, mejor tratarlo como rumor divertido que como verdad.",
    ],
    preguntas: [
      "¿Qué dato curioso te sabes que sorprenda a cualquiera?",
      "¿Prefieres curiosidades de animales, del espacio o del cuerpo humano?",
      "¿Alguna vez un dato «curioso» resultó ser falso al comprobarlo?",
    ],
  },
};

const REPERTORIO_GENERICO = {
  respuestas: [
    "Sobre {interes} siempre hay algo nuevo que aprender; es de los temas que más conversación dan por aquí.",
    "Me alegra que salga el tema de {interes}: es el corazón de esta cuenta y da para mucho intercambio.",
  ],
  preguntas: [
    "¿Cómo llegaste tú a interesarte por esto?",
    "¿Qué es lo último que aprendiste sobre el tema?",
  ],
};

// ---------------------------------------------------------------
// Saludos, gracias, identidad (con variantes en inglés)
// ---------------------------------------------------------------

const TEXTOS = {
  es: {
    saludo: [
      "¡Hola! Qué bien verte por aquí. Hablamos de {tema_nombre} y de {interes}, entre otras cosas.",
      "¡Hola, hola! Pasa y siéntete en casa: por aquí se conversa de {interes} sin prisa.",
    ],
    gracias: [
      "¡Gracias a ti por pasarte y por la conversación!",
      "Un placer. Aquí seguimos para cuando quieras seguir hablando de {interes}.",
    ],
    identidad:
      "Soy {nombre}, un personaje de demostración de GYSTE: no soy una persona real, respondo de forma automática sobre {tema_nombre}. Dicho eso, encantado de conversar contigo.",
    noEntendido: [
      "Eso se sale de mi repertorio —respondo con respuestas preparadas sobre {tema_nombre}—, pero de {interes} te cuento lo que sé.",
      "Pregunta difícil para mí: mi fuerte es {tema_nombre}. Si te sirve, empezamos por {interes}.",
    ],
    despedida: [
      "¡Hasta pronto! Por aquí seguiré hablando de {interes}.",
      "Nos leemos. Gracias por la conversación de hoy.",
    ],
  },
  en: {
    saludo: [
      "Hello! Great to see you here. We talk about {interes} and {tema_nombre} around here.",
      "Hi there! Make yourself at home: this corner is for unhurried chats about {interes}.",
    ],
    gracias: [
      "Thank you for stopping by and for the chat!",
      "A pleasure. I'll be around whenever you want to keep talking about {interes}.",
    ],
    identidad:
      "I am {nombre}, a GYSTE demo character: I am not a real person, I reply automatically about {tema_nombre}. That said, happy to chat with you.",
    noEntendido: [
      "That one is beyond my repertoire — I answer with prepared replies about {tema_nombre} — but I can tell you about {interes}.",
      "Tough question for me: my thing is {tema_nombre}. If it helps, we can start with {interes}.",
    ],
    despedida: [
      "See you soon! I'll keep talking about {interes} around here.",
      "Talk soon. Thanks for today's chat.",
    ],
  },
};

const PATRONES = {
  saludo: /^[¡!\s]*(hola|buenas|hey|hello|hi)\b/i,
  gracias: /(gracias|thank)/i,
  identidad: /(eres (real|humano|una persona)|eres de verdad|are you (a )?(real|human)|quién eres|quien eres|who are you|eres un bot|eres una ia|are you a bot)/i,
  despedida: /(adiós|adios|hasta luego|bye|nos vemos|see you)/i,
};

function rellenar(plantilla, personalidad, interes) {
  return plantilla
    .replaceAll("{interes}", interes)
    .replaceAll("{tema_nombre}", personalidad.tema_nombre)
    .replaceAll("{nombre}", personalidad.display_name);
}

function mencionaTema(texto, personalidad) {
  const t = " " + String(texto || "").toLowerCase() + " ";
  const candidatos = [personalidad.tema, ...personalidad.intereses];
  return candidatos.some((c) => {
    const palabra = String(c).toLowerCase();
    return palabra.length >= 4 && t.includes(palabra);
  });
}

/**
 * Responde con el repertorio determinista.
 * @param {{personalidad:object, mensaje:string, idioma?:string,
 *   turnosPrevios?:number}} entrada
 * @returns {{texto:string, origen:'fallback_determinista', clase:string}}
 *   clase: 'saludo'|'gracias'|'identidad'|'tematica'|'generica'|'despedida'
 */
export function responderFallback({ personalidad, mensaje, idioma, turnosPrevios = 0 }) {
  if (!personalidad) throw new Error("responderFallback requiere la personalidad");
  const lang = idioma || detectarIdioma(mensaje);
  const textos = TEXTOS[lang] || TEXTOS.es;
  const intereses = personalidad.intereses.length
    ? personalidad.intereses
    : [personalidad.tema_nombre];
  const interes = intereses[hashTexto(personalidad.profile_id + "|" + mensaje) % intereses.length];
  const semilla = personalidad.profile_id + "|" + String(mensaje || "") + "|" + turnosPrevios;
  const repertorio = REPERTORIO[personalidad.tema] || REPERTORIO_GENERICO;
  const m = String(mensaje || "");

  let clase, texto;
  if (PATRONES.identidad.test(m)) {
    clase = "identidad";
    texto = rellenar(textos.identidad, personalidad, interes);
  } else if (PATRONES.gracias.test(m)) {
    clase = "gracias";
    texto = rellenar(elegir(textos.gracias, semilla), personalidad, interes);
  } else if (PATRONES.saludo.test(m.trim())) {
    clase = "saludo";
    texto = rellenar(elegir(textos.saludo, semilla), personalidad, interes);
  } else if (PATRONES.despedida.test(m)) {
    clase = "despedida";
    texto = rellenar(elegir(textos.despedida, semilla), personalidad, interes);
  } else if (mencionaTema(m, personalidad)) {
    clase = "tematica";
    const cuerpo = rellenar(elegir(repertorio.respuestas, semilla), personalidad, interes);
    const pregunta = rellenar(elegir(repertorio.preguntas, semilla + "|p"), personalidad, interes);
    texto = cuerpo + " " + pregunta;
  } else {
    clase = "generica";
    const cuerpo = rellenar(elegir(textos.noEntendido, semilla), personalidad, interes);
    const pregunta = rellenar(elegir(repertorio.preguntas, semilla + "|p"), personalidad, interes);
    texto = cuerpo + " " + pregunta;
  }

  // Voz textual del personaje: con cierta regularidad (determinista)
  // abre con una de sus expresiones propias, salvo en identidad.
  const expresiones = personalidad.voz?.expresiones || [];
  if (expresiones.length && clase !== "identidad" && hashTexto(semilla + "|voz") % 2 === 0) {
    const ex = expresiones[hashTexto(semilla + "|ex") % expresiones.length];
    texto = ex.charAt(0).toUpperCase() + ex.slice(1) + " " + texto.charAt(0).toLowerCase() + texto.slice(1);
  }

  return { texto, origen: ORIGEN_FALLBACK, clase };
}

/**
 * Publicación temática propuesta por el planificador: usa el mismo
 * repertorio curado (sin usuario, sin conversación). Determinista
 * por personaje y fecha para que el plan sea reproducible.
 */
export function textoPublicacionFallback({ personalidad, fechaClave }) {
  if (!personalidad) throw new Error("textoPublicacionFallback requiere la personalidad");
  const repertorio = REPERTORIO[personalidad.tema] || REPERTORIO_GENERICO;
  const intereses = personalidad.intereses.length
    ? personalidad.intereses
    : [personalidad.tema_nombre];
  const semilla = personalidad.profile_id + "|pub|" + String(fechaClave || "");
  const interes = intereses[hashTexto(semilla) % intereses.length];
  const cuerpo = rellenar(elegir(repertorio.respuestas, semilla), personalidad, interes);
  const pregunta = rellenar(elegir(repertorio.preguntas, semilla + "|p"), personalidad, interes);
  return { texto: cuerpo + " " + pregunta, origen: ORIGEN_FALLBACK, clase: "publicacion" };
}

/** Bienvenida (solo se envía con consentimiento previo; ver núcleo).
 *  Se presenta natural, sin rótulo: la identificación vive en los
 *  datos, el panel y la nota de Ayuda/Información (ver DISENO). */
export function textoBienvenidaFallback({ personalidad, idioma = "es" }) {
  const textos = TEXTOS[idioma] || TEXTOS.es;
  const intereses = personalidad.intereses.length
    ? personalidad.intereses
    : [personalidad.tema_nombre];
  const interes = intereses[0];
  const saludo = rellenar(textos.saludo[0], personalidad, interes);
  const repertorio = REPERTORIO[personalidad.tema] || REPERTORIO_GENERICO;
  const pregunta = rellenar(repertorio.preguntas[0], personalidad, interes);
  return { texto: saludo + " " + pregunta, origen: ORIGEN_FALLBACK, clase: "bienvenida" };
}

// ---------------------------------------------------------------
// REGLA DURA DE HONESTIDAD (ajuste de Jorge, 2026-12-09)
// ---------------------------------------------------------------
// El personaje NUNCA miente sobre su naturaleza. No hay etiqueta
// visible en el perfil ni firma en las respuestas, pero si un
// usuario pregunta DIRECTAMENTE si es real, una persona o un
// programa, la respuesta honesta es obligatoria y tiene prioridad
// sobre la personalidad, sobre el modelo (JORDAYKAT) y sobre el
// resto del fallback. El núcleo aplica esta regla ANTES de generar.

/** ¿El texto pregunta directamente por la naturaleza del personaje? */
export function esPreguntaNaturaleza(texto) {
  return PATRONES.identidad.test(String(texto || ""));
}

/** La respuesta honesta, en el idioma del usuario (es/en). */
export function respuestaNaturaleza({ personalidad, idioma }) {
  const lang = idioma || "es";
  const textos = TEXTOS[lang] || TEXTOS.es;
  const intereses = personalidad.intereses.length
    ? personalidad.intereses
    : [personalidad.tema_nombre];
  return {
    texto: rellenar(textos.identidad, personalidad, intereses[0]),
    origen: ORIGEN_FALLBACK,
    clase: "identidad",
  };
}
