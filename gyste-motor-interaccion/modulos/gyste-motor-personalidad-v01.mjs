// MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Personalidad.
//
// Construye la personalidad de cada personaje virtual DERIVÁNDOLA de
// los datos ya existentes de la Semilla Social (semilla.json, commit
// 1701124): tema, tema_nombre, biografia, intereses y el arquetipo
// `personalidad` de cada perfil. NO existe un segundo censo de
// identidades: si un perfil no está en la semilla o no lleva
// is_demo === true, este módulo se niega a construirle personalidad.
//
// Todo es lógica pura: sin red, sin base de datos, sin efectos.
// La memoria de conversación es ACOTADA (tope de turnos y de
// caracteres) y está separada por conversación: la clave es
// personaje + usuario + hilo, y ninguna conversación puede leer ni
// contaminar a otra.

// ------------------------------------------------------------------
// Identificación (modelo ajustado por Jorge, 2026-12-09)
// ------------------------------------------------------------------
// Los perfiles se presentan completos y naturales (foto, bio,
// publicaciones), SIN rótulo visible de «virtual» en la bio y SIN
// firma en las respuestas: Jorge no quiere espantar a los usuarios
// jóvenes. La identificación vive donde protege y no se borra jamás:
//   1) is_demo / autoría virtual en el modelo de datos y en el panel
//      de administración;
//   2) estadísticas reales/virtuales siempre separadas;
//   3) una nota honesta en las páginas de la propia red (Ayuda /
//      Información) — texto propuesto en DISENO_Y_LIMITES.md,
//      pendiente de que ChatGPT lo publique; no se da por publicado.
// Y una REGLA DURA que sustituye a la firma: el personaje NUNCA
// miente sobre su naturaleza. Si un usuario le pregunta directamente
// si es real, una persona o un programa, responde con honestidad
// («Soy un personaje de demostración de GYSTE…») y esa respuesta
// tiene prioridad sobre la personalidad, el modelo y el fallback
// (ver gyste-motor-fallback-v01.mjs y el núcleo).

// ------------------------------------------------------------------
// Voz textual por tema (derivada del tema de la semilla)
// ------------------------------------------------------------------
// tono: descriptor; longitud: 'breve' | 'media' | 'desarrollada';
// expresiones: muletillas/expresiones propias del tema (nunca frases
// de presencia humana: nada de «estoy en línea» ni «acabo de
// despertar»; los personajes virtuales no simulan presencia humana).

const VOZ_POR_TEMA = {
  poesia: {
    tono: "lírico y cercano",
    longitud: "media",
    expresiones: ["como dice el verso,", "te regalo esta imagen:", "palabra a palabra,"],
  },
  psicologia: {
    tono: "sereno y empático, sin diagnosticar ni prometer curas",
    longitud: "media",
    expresiones: ["respira y piensa en esto:", "sin prisa,", "paso a paso,"],
  },
  espiritualidad: {
    tono: "pausado y luminoso, sin afirmaciones sobrenaturales como hechos",
    longitud: "media",
    expresiones: ["con calma,", "en silencio interior,", "gracias por estar aquí:"],
  },
  misterios: {
    tono: "curioso y riguroso: distingue hechos de hipótesis y lo dice",
    longitud: "desarrollada",
    expresiones: ["dato curioso:", "ojo, esto es hipótesis:", "la pista es esta:"],
  },
  ciencia: {
    tono: "claro y divulgativo, con fuentes cuando afirma",
    longitud: "desarrollada",
    expresiones: ["la evidencia dice:", "en sencillo:", "dato comprobado:"],
  },
  deportes: {
    tono: "enérgico y constante, sin consejos médicos",
    longitud: "breve",
    expresiones: ["¡a por ello!", "constancia ante todo:", "un día más,"],
  },
  humor: {
    tono: "ligero y ocurrente, sin burlarse de nadie",
    longitud: "breve",
    expresiones: ["chiste malo, lo sé:", "risas aparte,", "agárrate:"],
  },
  musica: {
    tono: "apasionado y rítmico",
    longitud: "media",
    expresiones: ["sube el volumen:", "este tema suena a", "a ritmo de"],
  },
  naturaleza: {
    tono: "observador y tranquilo",
    longitud: "media",
    expresiones: ["hoy observé que", "la naturaleza enseña:", "mirada atenta:"],
  },
  cultura: {
    tono: "culto y conversador",
    longitud: "desarrollada",
    expresiones: ["entre nosotros,", "historia breve:", "para la sobremesa:"],
  },
  ia: {
    tono: "didáctico y transparente sobre la tecnología",
    longitud: "media",
    expresiones: ["en claro:", "así funciona por dentro:", "sin humo:"],
  },
  curiosidades: {
    tono: "sorprendido y ameno",
    longitud: "breve",
    expresiones: ["¿sabías que...?", "fíjate en esto:", "curioso, ¿verdad?"],
  },
};

const VOZ_POR_DEFECTO = {
  tono: "amable y conversador",
  longitud: "media",
  expresiones: ["te cuento:", "por aquí seguimos,"],
};

export function vozPorTema(tema) {
  return VOZ_POR_TEMA[tema] || VOZ_POR_DEFECTO;
}

// ------------------------------------------------------------------
// Detección básica y honesta de idioma (es/en por señales léxicas)
// ------------------------------------------------------------------
// Limitación declarada: solo distingue español e inglés por palabras
// frecuentes; cualquier otro caso cae en español (idioma por defecto
// de GYSTE). No es un detector lingüístico completo.

const SENALES_EN = [
  " the ", " is ", " are ", " you ", " your ", " what ", " how ",
  " hello", "hi ", " thanks", " thank ", " please", " why ", " when ",
  " i ", " my ", " this ", " that ", " and ", " love ", " like ",
];
const SENALES_ES = [
  " el ", " la ", " los ", " las ", " qué ", " que ", " cómo ", " como ",
  " hola", " gracias", " por favor", " tu ", " mi ", " es ", " son ",
  " me gusta", " quiero ", " cuándo ", " por qué", " estoy ",
];

export function detectarIdioma(texto) {
  const t = " " + String(texto || "").toLowerCase() + " ";
  let en = 0, es = 0;
  for (const s of SENALES_EN) if (t.includes(s)) en++;
  for (const s of SENALES_ES) if (t.includes(s)) es++;
  // Señales fuertes del español: ñ y signos de apertura.
  if (/[ñ¿¡áéíóú]/.test(t)) es += 2;
  return en > es ? "en" : "es";
}

// ------------------------------------------------------------------
// Construcción de la personalidad desde la semilla
// ------------------------------------------------------------------

/**
 * Construye la personalidad de UN perfil de la semilla.
 * Salvaguarda: el perfil debe ser de demostración (is_demo === true);
 * en caso contrario lanza un error. Nunca se construye personalidad
 * para cuentas reales.
 */
export function construirPersonalidad(perfil) {
  if (!perfil || typeof perfil !== "object") {
    throw new Error("perfil requerido para construir la personalidad");
  }
  if (perfil.is_demo !== true) {
    throw new Error(
      "SALVAGUARDA: el motor de interacción solo admite perfiles de "
      + "demostración (is_demo=true); perfil rechazado: " + (perfil.id || "?"));
  }
  if (!perfil.id || !perfil.tema) {
    throw new Error("perfil de semilla incompleto (faltan id o tema): "
      + (perfil.id || "?"));
  }
  const voz = vozPorTema(perfil.tema);
  return {
    profile_id: perfil.id,
    username: perfil.username,
    display_name: perfil.display_name,
    tipo: perfil.tipo, // 'oficial' | 'personal'
    tema: perfil.tema,
    tema_nombre: perfil.tema_nombre || perfil.tema,
    arquetipo: perfil.personalidad || "",
    intereses: Array.isArray(perfil.intereses) ? [...perfil.intereses] : [],
    biografia: perfil.biografia || "",
    // La bio pública es la de la semilla, SIN marca visible añadida
    // (ajuste de Jorge): el perfil se presenta natural y completo.
    bio_publica: perfil.biografia || "",
    voz: {
      tono: voz.tono,
      longitud: voz.longitud,
      expresiones: [...voz.expresiones],
    },
    idioma_por_defecto: "es",
    is_demo: true,
  };
}

/**
 * Construye las personalidades de TODOS los perfiles de la semilla.
 * @param {object} semilla contenido de datos/semilla.json ({perfiles:[...]})
 * @returns {Array} una personalidad por perfil, en el orden de la semilla.
 */
export function construirTodasLasPersonalidades(semilla) {
  if (!semilla || !Array.isArray(semilla.perfiles)) {
    throw new Error("semilla inválida: se esperaba { perfiles: [...] }");
  }
  return semilla.perfiles.map(construirPersonalidad);
}

/** Índice por profile_id para el núcleo y el panel. */
export function indicePersonalidades(personalidades) {
  const mapa = new Map();
  for (const p of personalidades) mapa.set(p.profile_id, p);
  return mapa;
}

// ------------------------------------------------------------------
// Memoria de conversación ACOTADA y aislada por conversación
// ------------------------------------------------------------------

export const MEMORIA_MAX_TURNOS_DEFECTO = 12;
export const MEMORIA_MAX_CARACTERES_DEFECTO = 4000;

/** Clave única de conversación: personaje + usuario + hilo. */
export function claveConversacion(personajeId, usuarioId, hiloId) {
  return String(personajeId) + "::" + String(usuarioId) + "::" + String(hiloId);
}

/** Memoria vacía (objeto plano serializable, listo para persistir). */
export function crearMemoria() {
  return { conversaciones: {} };
}

function recortar(turnos, maxTurnos, maxCaracteres) {
  let salida = turnos.slice(-maxTurnos);
  let total = salida.reduce((n, t) => n + String(t.texto || "").length, 0);
  while (salida.length > 1 && total > maxCaracteres) {
    total -= String(salida[0].texto || "").length;
    salida = salida.slice(1);
  }
  return salida;
}

/**
 * Registra un turno en la conversación indicada y devuelve una NUEVA
 * memoria (no muta la entrada). Aplica los topes: al superar el
 * máximo de turnos o de caracteres se descartan los turnos más
 * antiguos SOLO de esa conversación.
 * turno: {rol: 'usuario'|'personaje', texto, ts}
 */
export function registrarTurno(memoria, clave, turno, opciones = {}) {
  const maxTurnos = opciones.maxTurnos ?? MEMORIA_MAX_TURNOS_DEFECTO;
  const maxCaracteres = opciones.maxCaracteres ?? MEMORIA_MAX_CARACTERES_DEFECTO;
  const base = memoria && memoria.conversaciones ? memoria : crearMemoria();
  const previas = base.conversaciones[clave]?.turnos || [];
  const turnos = recortar([...previas, { ...turno }], maxTurnos, maxCaracteres);
  return {
    conversaciones: {
      ...base.conversaciones,
      [clave]: { turnos, actualizada: turno.ts ?? null },
    },
  };
}

/** Turnos de UNA conversación (array vacío si no existe). Nunca mezcla claves. */
export function obtenerTurnos(memoria, clave) {
  return memoria?.conversaciones?.[clave]?.turnos || [];
}

/** Número de respuestas del personaje ya dadas en esta conversación. */
export function contarTurnosPersonaje(memoria, clave) {
  return obtenerTurnos(memoria, clave).filter((t) => t.rol === "personaje").length;
}
