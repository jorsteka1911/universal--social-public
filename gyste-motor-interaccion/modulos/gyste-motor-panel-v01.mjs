// MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Panel de
// administración (lógica pura).
//
// Reutiliza SIN duplicar la lógica ya entregada con la Semilla:
//   - planSustitucion (retirada gradual reversible 1 a 1) de
//     gyste-semilla-sustitucion-v01.mjs;
//   - estadisticasSeparadas (reales y demo SIEMPRE por separado) de
//     gyste-semilla-panel-v01.mjs.
// Añade lo propio del motor: interruptor general de emergencia,
// activación individual de personajes para el motor, límites,
// consulta del registro de respuestas y errores, y resumen de
// actividad del motor separado por origen.
//
// Salvaguarda heredada: ninguna acción del panel puede tocar un
// perfil que no sea de demostración (is_demo !== true aborta).

import {
  planSustitucion,
  CODIGO_SALVAGUARDA,
} from "../../gyste-semilla-social/modulos/gyste-semilla-sustitucion-v01.mjs";
import {
  estadisticasSeparadas,
} from "../../gyste-semilla-social/modulos/gyste-semilla-panel-v01.mjs";

export { CODIGO_SALVAGUARDA, planSustitucion, estadisticasSeparadas };
export { LIMITES_POR_DEFECTO } from "./gyste-motor-nucleo-v01.mjs";

function errorSalvaguarda(detalle) {
  const e = new Error("SALVAGUARDA: " + detalle);
  e.code = CODIGO_SALVAGUARDA;
  return e;
}

function buscarDemo(perfiles, id) {
  const p = perfiles.find((x) => x.id === id);
  if (!p) throw errorSalvaguarda("perfil inexistente en el panel: " + id);
  if (p.is_demo !== true) {
    throw errorSalvaguarda("el panel del motor solo puede tocar perfiles "
      + "demo; " + id + " es un perfil real");
  }
  return p;
}

// ---------------------------------------------------------------
// Interruptor general de emergencia
// ---------------------------------------------------------------

/** Devuelve la config con el interruptor en la posición pedida. */
export function fijarInterruptorGeneral(config, activo) {
  return {
    ...config,
    motorActivo: activo === true,
    // Marca temporal de la última conmutación, si se inyecta reloj.
    ultimoCambioInterruptor: null,
  };
}

// ---------------------------------------------------------------
// Activación individual de personajes para el motor
// ---------------------------------------------------------------

/**
 * Descriptor de activación/desactivación de UN personaje en el
 * motor (no lo ejecuta). Aborta si el perfil no es demo.
 * @returns {{operacion:string, id:string, activo:boolean}}
 */
export function accionPersonajeMotor(perfiles, estadoPersonajes, id, activar) {
  buscarDemo(perfiles, id);
  const actual = estadoPersonajes?.[id]?.activo === true;
  if (actual === Boolean(activar)) {
    return { operacion: "sin_cambio", id, activo: actual };
  }
  return {
    operacion: activar ? "activar_en_motor" : "desactivar_en_motor",
    id,
    activo: Boolean(activar),
  };
}

// ---------------------------------------------------------------
// Límites
// ---------------------------------------------------------------

const CLAVES_LIMITES = [
  "maxRespuestasPorUsuarioHora",
  "maxAccionesPorPersonajeHora",
  "maxAccionesPorPersonajeDia",
  "maxAccionesGlobalHora",
  "profundidadMaxHilo",
  "maxTurnosConversacion",
];

/** Valida y fusiona límites nuevos sobre la config (sin mutarla). */
export function fijarLimites(config, parcial) {
  const limites = { ...(config.limites || {}) };
  for (const [clave, valor] of Object.entries(parcial || {})) {
    if (!CLAVES_LIMITES.includes(clave)) {
      throw new Error("límite desconocido: " + clave);
    }
    if (!Number.isInteger(valor) || valor < 0) {
      throw new Error("el límite " + clave + " debe ser un entero >= 0");
    }
    limites[clave] = valor;
  }
  return { ...config, limites };
}

// ---------------------------------------------------------------
// Registro de respuestas y errores
// ---------------------------------------------------------------

/**
 * Consulta el registro del motor con filtros opcionales.
 * @param {Array} registro entradas {ts, personajeId, usuarioId,
 *   eventoId, accion, origen, motivo}
 * @param {{personajeId?:string, origen?:string, soloErrores?:boolean,
 *   limite?:number}} filtros soloErrores = acciones 'ninguna' más
 *   entradas con motivo de error/moderación.
 */
export function consultarRegistro(registro, filtros = {}) {
  let salida = [...(registro || [])];
  if (filtros.personajeId) {
    salida = salida.filter((e) => e.personajeId === filtros.personajeId);
  }
  if (filtros.origen) {
    salida = salida.filter((e) => e.origen === filtros.origen);
  }
  if (filtros.soloErrores) {
    salida = salida.filter((e) =>
      e.accion === "ninguna" ||
      (e.motivo && /moderacion|no_disponible|prohibida/.test(e.motivo)));
  }
  if (Number.isInteger(filtros.limite) && filtros.limite > 0) {
    salida = salida.slice(-filtros.limite);
  }
  return salida;
}

// ---------------------------------------------------------------
// Resumen del motor: actividad por origen + estadísticas separadas
// ---------------------------------------------------------------

/**
 * @param {{registro?:Array, perfiles?:Array, publicaciones?:Array,
 *   comentarios?:Array, likes?:Array, seguidores?:Array}} datos
 * @returns {{actividadMotor:object, estadisticas:object}} las
 *   estadísticas reutilizan estadisticasSeparadas de la Semilla:
 *   reales y virtuales NUNCA se mezclan en una misma cifra.
 */
export function resumenMotor(datos = {}) {
  const registro = datos.registro || [];
  const actividadMotor = {
    respuestas: 0,
    publicaciones: 0,
    bienvenidas: 0,
    sinAccion: 0,
    porOrigen: { jordaykat: 0, fallback_determinista: 0 },
    motivosSinAccion: {},
  };
  for (const e of registro) {
    if (e.accion === "responder") actividadMotor.respuestas++;
    else if (e.accion === "publicar") actividadMotor.publicaciones++;
    else if (e.accion === "bienvenida") actividadMotor.bienvenidas++;
    else if (e.accion === "ninguna") {
      actividadMotor.sinAccion++;
      const m = e.motivo || "sin_motivo";
      actividadMotor.motivosSinAccion[m] = (actividadMotor.motivosSinAccion[m] || 0) + 1;
    }
    if (e.origen && Object.hasOwn(actividadMotor.porOrigen, e.origen)) {
      actividadMotor.porOrigen[e.origen]++;
    }
  }
  return {
    actividadMotor,
    estadisticas: estadisticasSeparadas({
      perfiles: datos.perfiles || [],
      publicaciones: datos.publicaciones || [],
      comentarios: datos.comentarios || [],
      likes: datos.likes || [],
      seguidores: datos.seguidores || [],
    }),
  };
}

// ---------------------------------------------------------------
// Retirada gradual reversible (delega en la Semilla, sin duplicar)
// ---------------------------------------------------------------

/**
 * Plan de retirada/reactivación de personajes según los usuarios
 * reales activos. Delega en planSustitucion de la Semilla (regla
 * 1 a 1, reversible, oficiales intocables por esta vía) y lo traduce
 * a fichas del motor: los ids a desactivar quedan marcados como
 * retirados para que el núcleo deje de actuar con ellos.
 */
export function planRetiradaMotor(realesActivos, perfilesDemo, estadoPersonajes) {
  const plan = planSustitucion({ realesActivos, perfiles: perfilesDemo });
  return {
    plan,
    fichas: {
      aRetirar: plan.desactivar,
      aReactivar: plan.reactivar,
      personajesTrasPlan: Object.fromEntries(
        perfilesDemo.map((p) => {
          const previa = estadoPersonajes?.[p.id] || { activo: p.activo !== false };
          if (plan.desactivar.includes(p.id)) {
            return [p.id, { ...previa, activo: false, retirado: true }];
          }
          if (plan.reactivar.includes(p.id)) {
            return [p.id, { ...previa, activo: true, retirado: false }];
          }
          return [p.id, previa];
        })),
    },
  };
}
