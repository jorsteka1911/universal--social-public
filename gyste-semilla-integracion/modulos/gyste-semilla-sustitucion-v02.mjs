// SEMILLA SOCIAL GYSTE — Sustitución reversible, módulo v02.
//
// v02 EXTIENDE la v01 sin cambiar su semántica: importa y reexporta
// planSustitucion / aplicarPlan / objetivoPersonalesActivos de la v01
// (incluida en este mismo paquete, byte a byte la de la semilla) y
// añade lo que el encargo de Jorge (2026-12-09) pedía verificar:
//
//   1. La definición operativa de «usuario real activo» como función
//      pura y contable (contarRealesActivos), no como un número que
//      alguien trae de fuera sin origen.
//   2. El plan calculado directamente desde las cuentas
//      (planSustitucionDesdeCuentas), en AMBAS direcciones: la v01 ya
//      calculaba desactivar (suben los reales) y reactivar (bajan los
//      reales); v02 lo deja probado extremo a extremo.
//   3. Un verificador de invariantes del plan
//      (verificarInvariantesPlan): el plan solo puede contener cambios
//      de estado de perfiles personales demo — jamás oficiales, jamás
//      perfiles reales, jamás borrados ni toques a publicaciones o
//      fotografías (el plan ni siquiera tiene campos para eso).
//
// Reglas de Jorge que gobiernan todo el módulo:
//   - Por cada usuario real ACTIVO, se desactiva UN personaje virtual
//     personal: personalesActivos = max(88 − realesActivos, 0).
//   - Si los reales activos bajan, se REINCORPORA un personaje
//     previamente desactivado (la operación es simétrica y reversible).
//   - NUNCA se elimina el personaje ni sus publicaciones ni sus fotos:
//     solo cambia su estado activo/inactivo.
//   - Las 12 cuentas temáticas oficiales permanecen siempre activas.
//   - Las estadísticas reales y virtuales permanecen separadas (panel
//     v01: estadisticasSeparadas, sin cambios).
//   - La sustitución es un cálculo por lotes AJENO al registro: jamás
//     bloquea, retrasa ni condiciona un alta real.
//
// ORDEN DETERMINISTA (el de la v01, aquí documentado como contrato):
//   - Desactivación: primero los personales MENOS activos
//     (actividad ascendente; desempates: última actividad más antigua
//     primero, y por id). Son los que menos se notan al desaparecer.
//   - Reincorporación: el orden INVERSO (los más activos primero):
//     vuelven antes los personajes con más vida, que son los últimos
//     que un observador echaría en falta... y, en un recorrido
//     subida→bajada por el mismo camino, el conjunto reincorporado es
//     exactamente el conjunto que se desactivó al subir.
//
// Compatibilidad: el panel del motor de interacción importa
// planSustitucion de la v01 de la semilla y sigue funcionando igual;
// v02 es la versión a usar para el trabajo periódico de sustitución.

import {
  planSustitucion,
  aplicarPlan,
  objetivoPersonalesActivos,
  CODIGO_SALVAGUARDA,
} from "./gyste-semilla-sustitucion-v01.mjs";

export {
  planSustitucion,
  aplicarPlan,
  objetivoPersonalesActivos,
  CODIGO_SALVAGUARDA,
};

// Ventana de actividad de la definición operativa (ver abajo).
export const VENTANA_ACTIVO_DIAS = 30;

const MS_DIA = 24 * 60 * 60 * 1000;

function aMs(valor) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  const ms = Date.parse(valor);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Definición operativa PROPUESTA de «usuario real activo»
 * (a confirmar por ChatGPT si en producción usa otra; es la misma
 * propuesta que ya constaba en el DISENO.md de la semilla):
 *   cuenta NO demo cuya última actividad —la mayor entre
 *   ultima_actividad y creado_en, para que un recién registrado cuente
 *   como activo desde su alta— está dentro de los últimos
 *   `ventanaDias` días respecto a `ahora`.
 * Una cuenta demo NUNCA cuenta como real activa, tenga la actividad
 * que tenga. Sin ninguna marca temporal, la cuenta no cuenta como
 * activa (conservador: no retira personajes sin evidencia).
 *
 * @param {{is_demo?:boolean, ultima_actividad?:string|number,
 *          creado_en?:string|number}} cuenta
 * @param {string|number} ahora instante de referencia (ISO o ms).
 * @param {number} [ventanaDias=30]
 */
export function esUsuarioRealActivo(cuenta, ahora, ventanaDias = VENTANA_ACTIVO_DIAS) {
  if (!cuenta || cuenta.is_demo === true) return false;
  const ahoraMs = aMs(ahora);
  if (ahoraMs === null) throw new Error('ahora debe ser una fecha válida (ISO o ms)');
  const marcas = [aMs(cuenta.ultima_actividad), aMs(cuenta.creado_en)]
    .filter((v) => v !== null);
  if (marcas.length === 0) return false;
  const ultima = Math.max(...marcas);
  return ultima <= ahoraMs && (ahoraMs - ultima) <= ventanaDias * MS_DIA;
}

/**
 * Cuenta los usuarios reales activos de una lista de cuentas mixta
 * (reales y demo). Las filas demo se ignoran siempre.
 */
export function contarRealesActivos(cuentas, ahora, ventanaDias = VENTANA_ACTIVO_DIAS) {
  if (!Array.isArray(cuentas)) throw new Error('cuentas debe ser un array');
  return cuentas.filter((c) => esUsuarioRealActivo(c, ahora, ventanaDias)).length;
}

/**
 * Calcula el plan de sustitución contando primero los reales activos
 * desde las cuentas. Devuelve el plan de la v01 más el conteo usado,
 * para que el informe sea auditable.
 *
 * @param {{cuentasReales:Array, perfilesDemo:Array,
 *          ahora:string|number, ventanaDias?:number}} entrada
 *   cuentasReales: cuentas de usuarios (se filtran las demo).
 *   perfilesDemo: perfiles de la semilla (la v01 aborta por
 *   salvaguarda si alguna fila no es is_demo).
 */
export function planSustitucionDesdeCuentas({ cuentasReales, perfilesDemo, ahora, ventanaDias = VENTANA_ACTIVO_DIAS }) {
  const realesActivos = contarRealesActivos(cuentasReales, ahora, ventanaDias);
  const plan = planSustitucion({ realesActivos, perfiles: perfilesDemo });
  return { realesActivos, ventanaDias, plan };
}

/**
 * Verifica los invariantes de un plan ANTES de aplicarlo o de
 * entregarlo a quien lo persista. No lanza: devuelve
 * { ok, motivos[] } para poder registrar el resultado.
 * Invariantes:
 *   - Todo id en desactivar/reactivar existe entre los perfiles demo
 *     dados, es personal (no oficial) y es is_demo.
 *   - Ningún id aparece en ambas listas ni dos veces.
 *   - El plan no declara ninguna otra clase de operación: solo puede
 *     traer cambios de estado (claves desactivar/reactivar); cualquier
 *     clave extraña de «operaciones» (borrar, mover contenido...) lo
 *     invalida. Las publicaciones y las fotografías no son
 *     alcanzables por este mecanismo: no hay campo para ellas.
 */
export function verificarInvariantesPlan(plan, perfilesDemo) {
  const motivos = [];
  if (!plan || typeof plan !== 'object') {
    return { ok: false, motivos: ['el plan no es un objeto'] };
  }
  const porId = new Map((perfilesDemo ?? []).map((p) => [p.id, p]));
  const vistos = new Set();
  for (const lista of ['desactivar', 'reactivar']) {
    if (!Array.isArray(plan[lista])) {
      motivos.push(`el plan no trae la lista «${lista}»`);
      continue;
    }
    for (const id of plan[lista]) {
      if (vistos.has(id)) motivos.push(`id repetido o en ambas listas: ${id}`);
      vistos.add(id);
      const p = porId.get(id);
      if (!p) { motivos.push(`id inexistente entre los perfiles demo: ${id}`); continue; }
      if (p.is_demo !== true) motivos.push(`id NO demo en el plan: ${id}`);
      if (p.tipo === 'oficial' || p.is_official === true) {
        motivos.push(`id de cuenta oficial en el plan: ${id}`);
      }
    }
  }
  for (const clave of ['borrar', 'eliminar', 'publicaciones', 'fotos', 'contenidos']) {
    if (clave in plan) {
      motivos.push(`el plan trae una clave prohibida: «${clave}» (la sustitución solo cambia estados de perfiles)`);
    }
  }
  return { ok: motivos.length === 0, motivos };
}
