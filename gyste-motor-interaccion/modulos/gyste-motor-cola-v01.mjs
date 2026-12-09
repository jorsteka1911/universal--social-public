// MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Cola de
// trabajos IDEMPOTENTE (lógica pura, reloj inyectable).
//
// Cada evento produce como máximo UN trabajo: la clave de
// idempotencia se deriva del evento (tipo + id del evento +
// personaje), y encolar dos veces el mismo evento devuelve el
// trabajo existente marcado como duplicado, sin crear otro.
// Estados: pendiente → en_curso → hecho | fallido → (reintento)
// pendiente … → muerto (tras agotar los reintentos, máx. 3, con
// espera creciente). Ningún trabajo se pierde en silencio: el estado
// final y el último error quedan en el propio trabajo.

export const MAX_REINTENTOS_DEFECTO = 3;
export const ESPERA_BASE_MS_DEFECTO = 30_000; // 30 s, luego 60 s, 120 s

export function crearCola() {
  return { trabajos: {} };
}

/** Clave de idempotencia derivada del evento. */
export function claveIdempotencia(evento) {
  if (!evento || !evento.tipo || !evento.id || !evento.personajeId) {
    throw new Error("evento incompleto para la clave de idempotencia "
      + "(se requieren tipo, id y personajeId)");
  }
  return String(evento.tipo) + ":" + String(evento.id) + ":" + String(evento.personajeId);
}

/**
 * Encola un evento. Si ya existe un trabajo con su clave, lo
 * devuelve con duplicado=true y NO crea otro (idempotencia).
 * @returns {{cola:object, trabajo:object, duplicado:boolean}}
 */
export function encolar(cola, evento, ahora) {
  const clave = claveIdempotencia(evento);
  const base = cola && cola.trabajos ? cola : crearCola();
  const existente = base.trabajos[clave];
  if (existente) return { cola: base, trabajo: existente, duplicado: true };
  const trabajo = {
    clave,
    evento: { ...evento },
    estado: "pendiente",
    intentos: 0,
    creadoEn: ahora,
    proximoIntentoEn: ahora,
    ultimoError: null,
    terminadoEn: null,
  };
  return {
    cola: { trabajos: { ...base.trabajos, [clave]: trabajo } },
    trabajo,
    duplicado: false,
  };
}

/**
 * Toma el siguiente trabajo listo (pendiente y con su hora de
 * intento alcanzada) y lo pasa a en_curso. Devuelve null si no hay.
 */
export function tomarSiguiente(cola, ahora) {
  const lista = Object.values(cola.trabajos)
    .filter((t) => t.estado === "pendiente" && t.proximoIntentoEn <= ahora)
    .sort((a, b) => a.creadoEn - b.creadoEn || (a.clave < b.clave ? -1 : 1));
  if (!lista.length) return { cola, trabajo: null };
  const elegido = { ...lista[0], estado: "en_curso" };
  return {
    cola: { trabajos: { ...cola.trabajos, [elegido.clave]: elegido } },
    trabajo: elegido,
  };
}

export function marcarHecho(cola, clave, ahora) {
  const t = cola.trabajos[clave];
  if (!t) throw new Error("trabajo inexistente: " + clave);
  const hecho = { ...t, estado: "hecho", terminadoEn: ahora, ultimoError: null };
  return { trabajos: { ...cola.trabajos, [clave]: hecho } };
}

/**
 * Registra un fallo: incrementa intentos; si se agotan los
 * reintentos el trabajo pasa a «muerto» (descartado, pero visible);
 * si no, vuelve a pendiente con espera creciente (base × 2^(n-1)).
 */
export function marcarFallo(cola, clave, error, ahora, opciones = {}) {
  const maxReintentos = opciones.maxReintentos ?? MAX_REINTENTOS_DEFECTO;
  const esperaBase = opciones.esperaBaseMs ?? ESPERA_BASE_MS_DEFECTO;
  const t = cola.trabajos[clave];
  if (!t) throw new Error("trabajo inexistente: " + clave);
  const intentos = t.intentos + 1;
  const muerto = intentos > maxReintentos;
  const actualizado = {
    ...t,
    intentos,
    ultimoError: String(error?.message || error || "error desconocido"),
    estado: muerto ? "muerto" : "pendiente",
    proximoIntentoEn: muerto ? t.proximoIntentoEn : ahora + esperaBase * 2 ** (intentos - 1),
    terminadoEn: muerto ? ahora : null,
  };
  return { trabajos: { ...cola.trabajos, [clave]: actualizado } };
}

/** Resumen de estados para el panel. */
export function resumenCola(cola) {
  const r = { pendiente: 0, en_curso: 0, hecho: 0, muerto: 0, total: 0 };
  for (const t of Object.values(cola?.trabajos || {})) {
    if (Object.hasOwn(r, t.estado)) r[t.estado]++;
    r.total++;
  }
  return r;
}
