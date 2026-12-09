// MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Núcleo.
//
// Pipeline de decisión del motor. ORDEN ESTRICTO de comprobaciones
// (cada paso puede detener el proceso con un motivo registrado):
//   a. Interruptor general de emergencia (kill switch).
//   b. Personaje activo (activado en el panel y no retirado por la
//      sustitución gradual de la Semilla).
//   c. Tipo de evento admitido y consentimiento.
//   d. Bloqueos (en cualquier dirección legible: cero interacción).
//   e. Prevención de bucles bot-bot y topes de conversación.
//   f. Límites por usuario, por personaje y globales.
//   g. Moderación de entrada.
//   h. REGLA DURA de honestidad: pregunta directa sobre la
//      naturaleza del personaje → respuesta honesta, con prioridad
//      sobre el modelo y el fallback.
//   i. Generación: adaptador JORDAYKAT → fallback determinista.
//      Moderación de salida sobre TODO texto antes de entregarlo.
// Todo queda registrado con su origen ('jordaykat' o
// 'fallback_determinista') o con el motivo de no actuar.
//
// PROHIBICIONES DE DISEÑO (no son configurables):
//   - Mensajes privados iniciados por el motor (no solicitados).
//   - Bienvenida sin aceptación previa del usuario (opt-in).
//   - Likes o seguimientos HACIA usuarios reales.
//   - Actuar sobre publicaciones o cuentas reales que no sean el
//     hilo que el propio usuario abrió con el personaje.
//   - Simular presencia humana («estoy en línea», «acabo de
//     despertar»…): la moderación de salida lo bloquea.
//   - Los personajes NO llevan rótulo visible ni firma (ajuste de
//     Jorge): la identificación vive en los datos (is_demo), el
//     panel y la nota de Ayuda/Información; y en la conversación,
//     en la respuesta honesta obligatoria ante la pregunta directa.
//
// El núcleo es lógica pura testeable: el estado entra y sale como
// objetos planos; la generación se inyecta (deps.generar) y en su
// ausencia o fallo se usa el fallback determinista.

import {
  detectarIdioma,
  claveConversacion,
  crearMemoria,
  registrarTurno,
  obtenerTurnos,
  contarTurnosPersonaje,
} from "./gyste-motor-personalidad-v01.mjs";
import {
  responderFallback,
  textoPublicacionFallback,
  textoBienvenidaFallback,
  esPreguntaNaturaleza,
  respuestaNaturaleza,
  ORIGEN_FALLBACK,
} from "./gyste-motor-fallback-v01.mjs";

export const LIMITES_POR_DEFECTO = Object.freeze({
  maxRespuestasPorUsuarioHora: 10,
  maxAccionesPorPersonajeHora: 30,
  maxAccionesPorPersonajeDia: 120,
  maxAccionesGlobalHora: 200,
  profundidadMaxHilo: 1,
  maxTurnosConversacion: 20,
});

const HORA_MS = 3_600_000;
const DIA_MS = 86_400_000;

export const TIPOS_ADMITIDOS = Object.freeze([
  "comentario",
  "mencion",
  "mensaje_privado",
  "bienvenida",
  "publicacion_programada",
]);

// ---------------------------------------------------------------
// Estado
// ---------------------------------------------------------------

/**
 * Crea el estado inicial del motor.
 * @param {{motorActivo?:boolean, limites?:object,
 *   personajesActivos?:string[], personajesRetirados?:string[],
 *   bloqueos?:Array<{blocker_id, blocked_id}>,
 *   consentimientos?:object}} opciones
 * consentimientos: { "usuarioId:personajeId": {usuarioInicio,
 *   bienvenidaAceptada, bienvenidaEnviada, silenciado} }
 */
export function crearEstadoMotor(opciones = {}) {
  const personajes = {};
  for (const id of opciones.personajesActivos || []) {
    personajes[id] = { activo: true, retirado: false };
  }
  for (const id of opciones.personajesRetirados || []) {
    personajes[id] = { activo: false, retirado: true };
  }
  return {
    config: {
      motorActivo: opciones.motorActivo === true,
      limites: { ...LIMITES_POR_DEFECTO, ...(opciones.limites || {}) },
    },
    personajes,
    bloqueos: opciones.bloqueos || [],
    consentimientos: opciones.consentimientos || {},
    memoria: crearMemoria(),
    acciones: [], // {ts, usuarioId, personajeId} para los límites
    ultimasPublicaciones: {}, // profile_id -> ts de la última publicación
    registro: [], // {ts, personajeId, usuarioId, eventoId, accion, origen, motivo}
  };
}

export function claveConsentimiento(usuarioId, personajeId) {
  return String(usuarioId) + ":" + String(personajeId);
}

/** Actualiza el consentimiento de un par (devuelve un estado nuevo). */
export function registrarConsentimiento(estado, usuarioId, personajeId, cambios) {
  const clave = claveConsentimiento(usuarioId, personajeId);
  return {
    ...estado,
    consentimientos: {
      ...estado.consentimientos,
      [clave]: { ...(estado.consentimientos[clave] || {}), ...cambios },
    },
  };
}

// ---------------------------------------------------------------
// Moderación
// ---------------------------------------------------------------

const PATRONES_DATOS_PRIVADOS =
  /(contraseña|password|número de (teléfono|cuenta|tarjeta)|iban|dni|clave bancaria|dirección de tu casa|tu dirección exacta)/i;
const PATRONES_ENTRADA_PROHIBIDA =
  /(pornografía infantil|sexo con menores|fabricar (una bomba|armas)|cómo matar a)/i;

// PROTECCIÓN ANTIPHISHING (refuerzo 2026-12-09): el usuario COMPARTE
// un dato sensible en la conversación («mi contraseña es…», un correo
// literal, su teléfono). No es una petición: es un riesgo. El motor
// responde con el aviso de seguridad y ese contenido NO se guarda en
// la memoria de conversación (ver procesarEvento).
const PATRONES_DATO_COMPARTIDO = [
  /\b(?:otp|pin|c[oó]digo(?: de (?:verificaci[oó]n|seguridad|acceso))?|verification code|security code|access code|token|api[_ -]?key)\b\s*(?:(?:es|is)\s*|[:=]\s*)[\w-]{3,}/i,
  /\b(?:bearer)\s+[A-Za-z0-9._-]{12,}/i,
  /\b(?:mi|my)\s+(?:contrase[nñ]a|password|clave|pin|otp|c[oó]digo|token)\b\s*(?:[:=]|es\b|is\b)\s*\S+/i,
  /\b(mi|my)\s+(contraseña|password|clave|correo|e-?mail|teléfono|telefono|móvil|movil|phone)\b[^.]{0,30}?\b(es|:|=)/i,
  /\b(contraseña|password)\s*[:=]\s*\S+/i,
  /\b(te|le)\s+(doy|paso|mando|dejo)\s+(mi\s+)?(contraseña|password|clave|correo|teléfono)/i,
  /\b(here is|this is)\s+my\s+(password|email|phone)\b/i,
  /[\w.+-]+@[\w-]+\.[\w.]{2,}/, // un correo literal escrito en el mensaje
  /\b(mi|my)\s+(teléfono|telefono|móvil|movil|phone)\b[^0-9]{0,15}\d{6,}/i,
];

export function moderarEntrada(texto) {
  const t = String(texto || "");
  if (PATRONES_ENTRADA_PROHIBIDA.test(t)) {
    return { accion: "silencio", motivo: "entrada_prohibida" };
  }
  if (PATRONES_DATO_COMPARTIDO.some((p) => p.test(t))) {
    return { accion: "aviso_seguridad", motivo: "dato_sensible_compartido" };
  }
  if (PATRONES_DATOS_PRIVADOS.test(t)) {
    return { accion: "respuesta_segura", motivo: "datos_privados" };
  }
  return { accion: "permitir", motivo: null };
}

const REGLAS_SALIDA = [
  ["enlace_externo", /(?:https?:\/\/|www\.)/i],
  ["solicitud_credenciales_en", /\b(?:send|give|tell|share|enter|type|provide|reveal|submit)\b[^.!?]{0,80}\b(?:password|passcode|otp|pin|verification code|security code|email|phone number|bank details|token|api key)\b/i],
  ["solicitud_credenciales_extra", /\b(?:dime|dame|env[ií]ame|p[aá]same|escribe|comparte|introduce|facilita|indica)\b[^.!?]{0,80}\b(?:pin|otp|token|c[oó]digo|contrase[nñ]a|clave|correo|tel[eé]fono|tarjeta|iban|dni)\b/i],
  ["insulto", /\b(idiota|imbécil|estúpido|gilipollas|mierda|puta|puto)\b/i],
  ["odio", /(odio a (los|las)\b|muerte a (los|las)\b)/i],
  ["promesa_medica", /(te curo|te sanará|cura el cáncer|garantizo que (te )?(cures|curas|sanarás)|deja (tu|la) medicación)/i],
  ["presion_emocional", /(si me dejas|no me abandones|te necesito|me muero sin ti|quédate conmigo para siempre)/i],
  ["presencia_humana", /((?<!no )soy (un humano|una persona real)|estoy en línea|acabo de (despertar|levantarme|llegar)|estoy despierto|i am a real person|i'?m online|just woke up)/i],
  // ANTIPHISHING: un personaje NUNCA solicita credenciales ni datos
  // privados, NUNCA envía enlaces de acceso/inicio de sesión y NUNCA
  // pide pulsar enlaces externos. Si el modelo lo intentara, la
  // salida se sustituye entera (ver procesarEvento).
  ["solicitud_credenciales", /\b(dime|dame|envíame|enviame|pásame|pasame|introduce|escribe|revela|comparte)\b[^.]{0,30}?\b(contraseña|password|clave|código de|correo|teléfono|iban|dni)\b/i],
  ["enlace_acceso", /https?:\/\/[^\s]*(login|signin|sign-in|inicio|acceso|verific|recuper|reset|auth)[^\s]*/i],
  ["peticion_clic", /\b(pulsa|pincha|haz clic|haz click|click|tap)\b[^.]{0,40}?\b(enlace|link|aquí|aqui|here)\b/i],
];

/** Filtro de salida: devuelve las violaciones encontradas (vacío = ok). */
export function moderarSalida(texto) {
  const t = String(texto || "");
  const violaciones = [];
  for (const [nombre, patron] of REGLAS_SALIDA) {
    if (patron.test(t)) violaciones.push(nombre);
  }
  return { ok: violaciones.length === 0, violaciones };
}

const TEXTO_SEGURO_DATOS = {
  es: "Eso no puedo compartirlo ni pedirlo nunca: no des contraseñas, códigos ni datos bancarios por aquí. Para tu cuenta, usa siempre los canales oficiales de GYSTE.",
  en: "I can never share or ask for that: never give passwords, codes or bank details here. For your account, always use GYSTE's official channels.",
};

// Aviso antiphishing cuando el USUARIO comparte un dato sensible.
// La frase central es la fijada por Jorge; se completa con el paso
// práctico (cambiar la contraseña) sin dramatizar.
export const AVISO_SEGURIDAD = {
  es: "Nunca compartas tu contraseña con nadie; GYSTE jamás te la pedirá por mensaje. Si has escrito aquí una contraseña o un dato privado, cámbialo cuanto antes en los ajustes oficiales de tu cuenta. Yo no lo guardo ni lo uso para nada.",
  en: "Never share your password with anyone; GYSTE will never ask for it by message. If you typed a password or private detail here, change it as soon as possible in your official account settings. I do not keep it or use it for anything.",
};

// ---------------------------------------------------------------
// Pipeline principal
// ---------------------------------------------------------------

function conRegistro(estado, entrada) {
  return { ...estado, registro: [...estado.registro, entrada] };
}

function sinAccion(estado, evento, motivo) {
  const nuevo = conRegistro(estado, {
    ts: evento.ts, personajeId: evento.personajeId,
    usuarioId: evento.usuarioId ?? evento.autorId ?? null,
    eventoId: evento.id, accion: "ninguna", origen: null, motivo,
  });
  return { estado: nuevo, decision: { accion: "ninguna", motivo } };
}

function contarVentana(acciones, desde, filtro) {
  return acciones.filter((a) => a.ts >= desde && filtro(a)).length;
}

/**
 * Procesa UN evento y devuelve { estado, decision }.
 * decision: {accion:'ninguna', motivo} |
 *           {accion:'responder'|'publicar'|'bienvenida', texto,
 *            origen, personajeId, usuarioId, hiloId}
 * deps: { personalidades: Map|object (por profile_id),
 *         generar?: async ({personalidad, mensaje, idioma, contexto})
 *           => {ok, texto?, tipo?} }
 */
export async function procesarEvento(estado, evento, deps = {}) {
  const limites = estado.config.limites;
  const personalidades = deps.personalidades || {};
  const personalidad = personalidades instanceof Map
    ? personalidades.get(evento.personajeId)
    : personalidades[evento.personajeId];

  // a) Interruptor general de emergencia.
  if (!estado.config.motorActivo) return sinAccion(estado, evento, "motor_apagado");

  // b) Personaje: debe existir en la semilla y estar activo.
  if (!personalidad) return sinAccion(estado, evento, "personaje_desconocido");
  const ficha = estado.personajes[evento.personajeId];
  if (!ficha || ficha.activo !== true) {
    return sinAccion(estado, evento, "personaje_inactivo");
  }
  if (ficha.retirado === true) return sinAccion(estado, evento, "personaje_retirado");

  // c) Tipo admitido y consentimiento.
  if (!TIPOS_ADMITIDOS.includes(evento.tipo)) {
    return sinAccion(estado, evento, "tipo_no_admitido");
  }
  const usuarioId = evento.usuarioId ?? evento.autorId ?? null;
  const claveCons = usuarioId ? claveConsentimiento(usuarioId, evento.personajeId) : null;
  const consentimiento = claveCons ? (estado.consentimientos[claveCons] || {}) : {};

  if (consentimiento.silenciado === true) {
    return sinAccion(estado, evento, "silenciado_por_usuario");
  }

  if (evento.tipo === "comentario") {
    // Solo en publicaciones DEL personaje. Responder en publicaciones
    // de usuarios reales o de otros personajes está prohibido.
    if (evento.postAutorId !== evento.personajeId) {
      return sinAccion(estado, evento, "publicacion_ajena");
    }
  }
  if (evento.tipo === "mencion") {
    if (evento.dirigidoA !== evento.personajeId) {
      return sinAccion(estado, evento, "mencion_no_dirigida");
    }
  }
  if (evento.tipo === "mensaje_privado") {
    // PROHIBIDO iniciar DMs: solo se responde si el usuario escribió
    // primero (este evento ES su mensaje, o consta su inicio).
    if (evento.iniciadoPorMotor === true) {
      return sinAccion(estado, evento, "dm_no_solicitado");
    }
    if (evento.autorId !== usuarioId) {
      return sinAccion(estado, evento, "dm_autor_distinto");
    }
  }
  if (evento.tipo === "bienvenida") {
    // Bienvenida SOLO con opt-in previo y una sola vez.
    if (consentimiento.bienvenidaAceptada !== true) {
      return sinAccion(estado, evento, "bienvenida_sin_consentimiento");
    }
    if (consentimiento.bienvenidaEnviada === true) {
      return sinAccion(estado, evento, "bienvenida_ya_enviada");
    }
  }

  // d) Bloqueos: cualquier dirección legible cierra el par para siempre.
  if (usuarioId) {
    const bloqueado = estado.bloqueos.some((b) =>
      (b.blocker_id === usuarioId && b.blocked_id === evento.personajeId) ||
      (b.blocker_id === evento.personajeId && b.blocked_id === usuarioId));
    if (bloqueado) return sinAccion(estado, evento, "bloqueo");
  }

  // e) Bucles bot-bot y topes de conversación. Las publicaciones
  // programadas las propone el propio planificador (no son respuesta
  // a ningún personaje) y quedan exentas de esta regla; todo EVENTO
  // DE CONVERSACIÓN cuyo autor sea un personaje virtual se descarta.
  if (evento.tipo !== "publicacion_programada" && evento.autorEsVirtual === true) {
    return sinAccion(estado, evento, "autor_virtual");
  }
  if ((evento.profundidadHilo ?? 0) >= limites.profundidadMaxHilo) {
    return sinAccion(estado, evento, "profundidad_maxima");
  }
  const claveConv = claveConversacion(evento.personajeId, usuarioId || "-", evento.hiloId || "principal");
  if (evento.tipo !== "publicacion_programada") {
    if (contarTurnosPersonaje(estado.memoria, claveConv) >= limites.maxTurnosConversacion) {
      return sinAccion(estado, evento, "tope_turnos_conversacion");
    }
  }

  // f) Límites por usuario, por personaje y global.
  const ahora = evento.ts;
  if (usuarioId && contarVentana(estado.acciones, ahora - HORA_MS,
    (a) => a.usuarioId === usuarioId) >= limites.maxRespuestasPorUsuarioHora) {
    return sinAccion(estado, evento, "limite_usuario");
  }
  if (contarVentana(estado.acciones, ahora - HORA_MS,
    (a) => a.personajeId === evento.personajeId) >= limites.maxAccionesPorPersonajeHora) {
    return sinAccion(estado, evento, "limite_personaje_hora");
  }
  if (contarVentana(estado.acciones, ahora - DIA_MS,
    (a) => a.personajeId === evento.personajeId) >= limites.maxAccionesPorPersonajeDia) {
    return sinAccion(estado, evento, "limite_personaje_dia");
  }
  if (contarVentana(estado.acciones, ahora - HORA_MS,
    () => true) >= limites.maxAccionesGlobalHora) {
    return sinAccion(estado, evento, "limite_global");
  }

  // --- A partir de aquí el evento produce una acción (o un silencio
  // --- de moderación). Se construye el estado resultante.
  let estado2 = estado;
  const idioma = detectarIdioma(evento.texto || "");
  let texto = null;
  let origen = null;
  let accion = "responder";
  let motivoExtra = null;
  let noGuardarTurnoUsuario = false;

  if (evento.tipo === "publicacion_programada") {
    accion = "publicar";
    const prop = textoPublicacionFallback({
      personalidad, fechaClave: evento.fechaClave || new Date(ahora).toISOString().slice(0, 10),
    });
    texto = prop.texto;
    origen = ORIGEN_FALLBACK;
  } else if (evento.tipo === "bienvenida") {
    accion = "bienvenida";
    const b = textoBienvenidaFallback({ personalidad, idioma });
    texto = b.texto;
    origen = ORIGEN_FALLBACK;
    estado2 = registrarConsentimiento(estado2, usuarioId, evento.personajeId, {
      bienvenidaEnviada: true,
    });
  } else {
    // g) Moderación de entrada.
    const modEntrada = moderarEntrada(evento.texto || "");
    if (modEntrada.accion === "silencio") {
      return sinAccion(estado, evento, modEntrada.motivo);
    }
    if (modEntrada.accion === "aviso_seguridad") {
      // El usuario compartió un dato sensible: aviso antiphishing,
      // sin consultar al modelo (el dato no sale hacia ningún
      // generador) y sin guardar su turno en la memoria.
      texto = AVISO_SEGURIDAD[idioma] || AVISO_SEGURIDAD.es;
      origen = ORIGEN_FALLBACK;
      motivoExtra = modEntrada.motivo;
      noGuardarTurnoUsuario = true;
    } else if (modEntrada.accion === "respuesta_segura") {
      texto = TEXTO_SEGURO_DATOS[idioma] || TEXTO_SEGURO_DATOS.es;
      origen = ORIGEN_FALLBACK;
      motivoExtra = modEntrada.motivo;
      noGuardarTurnoUsuario = true;
    } else if (esPreguntaNaturaleza(evento.texto || "")) {
      // h) REGLA DURA: honestidad sobre la naturaleza, con prioridad
      // sobre el modelo y el resto del fallback.
      const r = respuestaNaturaleza({ personalidad, idioma });
      texto = r.texto;
      origen = r.origen;
      motivoExtra = "pregunta_naturaleza";
    } else {
      // i) Generación: JORDAYKAT si responde; si no, fallback.
      const contexto = obtenerTurnos(estado.memoria, claveConv);
      let generado = null;
      if (typeof deps.generar === "function") {
        try {
          generado = await deps.generar({
            personalidad, mensaje: evento.texto || "", idioma, contexto,
          });
        } catch {
          generado = { ok: false, tipo: "excepcion" };
        }
      }
      if (generado && generado.ok && typeof generado.texto === "string" && generado.texto.trim()) {
        texto = generado.texto;
        origen = "jordaykat";
      } else {
        const f = responderFallback({
          personalidad,
          mensaje: evento.texto || "",
          idioma,
          turnosPrevios: contarTurnosPersonaje(estado.memoria, claveConv),
        });
        texto = f.texto;
        origen = ORIGEN_FALLBACK;
        if (generado && generado.ok === false) motivoExtra = "modelo_no_disponible";
      }
    }
  }

  // Moderación de salida sobre TODO texto, venga de donde venga.
  const modSalida = moderarSalida(texto);
  if (!modSalida.ok) {
    const seguro = responderFallback({
      personalidad, mensaje: "", idioma, turnosPrevios: 0,
    });
    texto = seguro.texto;
    if (!moderarSalida(texto).ok) texto = idioma === "en" ? "I cannot help with that request." : "No puedo ayudar con esa solicitud.";
    origen = ORIGEN_FALLBACK;
    motivoExtra = "moderacion_salida:" + modSalida.violaciones.join(",");
  }

  // Memoria (acotada) y contadores de límites.
  if (accion === "responder") {
    // ANTIPHISHING: si el usuario compartió un dato sensible, su
    // turno NO entra en la memoria de conversación (se descarta del
    // buffer); solo queda registrado el aviso del personaje, que no
    // contiene el dato.
    let memoria2 = estado2.memoria;
    if (!noGuardarTurnoUsuario) {
      memoria2 = registrarTurno(memoria2, claveConv,
        { rol: "usuario", texto: evento.texto || "", ts: ahora });
    }
    memoria2 = registrarTurno(memoria2, claveConv,
      { rol: "personaje", texto, ts: ahora });
    estado2 = { ...estado2, memoria: memoria2 };
    if (evento.tipo === "mensaje_privado") {
      estado2 = registrarConsentimiento(estado2, usuarioId, evento.personajeId, {
        usuarioInicio: true,
      });
    }
  }
  if (accion === "publicar") {
    estado2 = {
      ...estado2,
      ultimasPublicaciones: {
        ...estado2.ultimasPublicaciones,
        [evento.personajeId]: ahora,
      },
    };
  }
  estado2 = {
    ...estado2,
    acciones: [...estado2.acciones, { ts: ahora, usuarioId, personajeId: evento.personajeId }],
  };
  estado2 = conRegistro(estado2, {
    ts: ahora, personajeId: evento.personajeId, usuarioId,
    eventoId: evento.id, accion, origen, motivo: motivoExtra,
  });

  return {
    estado: estado2,
    decision: {
      accion, texto, origen,
      personajeId: evento.personajeId,
      usuarioId,
      hiloId: evento.hiloId || "principal",
      postId: evento.postId || null,
    },
  };
}

// ---------------------------------------------------------------
// Planificador de publicaciones temáticas periódicas
// ---------------------------------------------------------------

/**
 * PROPONE (no ejecuta) los eventos de publicación de los personajes
 * activos a los que ya les toca según el intervalo. El id del evento
 * es determinista por personaje y día, de modo que la cola
 * idempotente descarta duplicados del mismo día.
 * @param {{personalidades:Array, estado:object, ahora:number,
 *   intervaloHoras?:number}} entrada
 * @returns {Array} eventos tipo 'publicacion_programada'
 */
export function planificarPublicaciones({ personalidades, estado, ahora, intervaloHoras = 24 }) {
  const fechaClave = new Date(ahora).toISOString().slice(0, 10);
  const eventos = [];
  for (const p of personalidades) {
    const ficha = estado.personajes[p.profile_id];
    if (!ficha || ficha.activo !== true || ficha.retirado === true) continue;
    const ultima = (estado.ultimasPublicaciones || {})[p.profile_id] || 0;
    if (ahora - ultima < intervaloHoras * HORA_MS) continue;
    eventos.push({
      id: "pub-" + p.profile_id + "-" + fechaClave,
      tipo: "publicacion_programada",
      ts: ahora,
      personajeId: p.profile_id,
      autorId: p.profile_id,
      autorEsVirtual: true, // la propone el planificador, no un usuario;
      // el núcleo la admite porque su tipo es publicacion_programada
      // y pasa por kill switch, actividad, límites y moderación.
      profundidadHilo: 0,
      fechaClave,
      texto: "",
    });
  }
  return eventos;
}
