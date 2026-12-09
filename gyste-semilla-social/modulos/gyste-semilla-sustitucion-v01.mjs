// SEMILLA SOCIAL GYSTE — Módulo de sustitución progresiva (lógica pura).
//
// Regla de Jorge (forma simple, 1 a 1): cada usuario real activo retira
// UN perfil personal de demostración, hasta llegar a 100 reales activos
// sin perfiles personales demo:
//   0 reales -> 88 personales demo activos (100 demo en total)
//   25 reales -> 63 personales activos (75 demo en total)
//   50 reales -> 38 personales activos (50 demo en total)
//   75 reales -> 13 personales activos (25 demo en total)
//   100 reales -> 0 personales activos (quedan solo los 12 oficiales)
// Las cuentas oficiales temáticas NUNCA se desactivan por sustitución.
// La desactivación es reversible (activo=false), nunca un borrado.
//
// Este módulo SOLO calcula planes: no ejecuta nada, no toca la base de
// datos y no muta sus entradas. Salvaguarda dura: si alguna fila de la
// entrada no es de demostración (is_demo !== true), el cálculo ABORTA
// con un error. Un plan jamás puede tocar un perfil real.

export const CODIGO_SALVAGUARDA = "SALVAGUARDA_NO_DEMO";

function errorSalvaguarda(detalle) {
  const e = new Error("SALVAGUARDA: " + detalle);
  e.code = CODIGO_SALVAGUARDA;
  return e;
}

function validarReales(realesActivos) {
  if (!Number.isInteger(realesActivos) || realesActivos < 0) {
    throw new Error("realesActivos debe ser un entero >= 0");
  }
}

/**
 * Cuántos perfiles personales demo deben estar activos.
 * @param {number} realesActivos usuarios reales activos (ver DISENO.md
 *   para la definición propuesta de «activo», decisión a confirmar).
 * @param {number} totalPersonales total de perfiles personales demo.
 */
export function objetivoPersonalesActivos(realesActivos, totalPersonales) {
  validarReales(realesActivos);
  if (!Number.isInteger(totalPersonales) || totalPersonales < 0) {
    throw new Error("totalPersonales debe ser un entero >= 0");
  }
  return Math.max(0, Math.min(totalPersonales, totalPersonales - realesActivos));
}

function esOficial(p) {
  return p.tipo === "oficial" || p.is_official === true;
}

function claveActividad(p) {
  // Menor actividad primero al desactivar; desempate por última actividad
  // más antigua y por id para un orden determinista.
  return [
    typeof p.actividad === "number" ? p.actividad : 0,
    p.ultima_actividad || "",
    String(p.id),
  ];
}

function compararAsc(a, b) {
  const ka = claveActividad(a), kb = claveActividad(b);
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] < kb[i]) return -1;
    if (ka[i] > kb[i]) return 1;
  }
  return 0;
}

/**
 * Calcula el plan de sustitución sin ejecutarlo.
 * @param {{realesActivos:number, perfiles:Array}} entrada perfiles demo:
 *   {id, is_demo:true, tipo:'personal'|'oficial', activo:boolean,
 *    actividad?:number, ultima_actividad?:string}
 * @returns plan {objetivoPersonalesActivos, personalesActivosAntes,
 *   personalesActivosDespues, desactivar:[ids], reactivar:[ids],
 *   oficiales:{total, activos}}
 */
export function planSustitucion({ realesActivos, perfiles }) {
  validarReales(realesActivos);
  if (!Array.isArray(perfiles)) throw new Error("perfiles debe ser un array");
  for (const p of perfiles) {
    if (!p || p.is_demo !== true) {
      throw errorSalvaguarda(
        "la entrada contiene una fila que no es de demostración (id="
        + (p && p.id) + "); la sustitución solo puede tocar perfiles demo");
    }
  }
  const personales = perfiles.filter((p) => !esOficial(p));
  const oficiales = perfiles.filter(esOficial);
  const objetivo = objetivoPersonalesActivos(realesActivos, personales.length);
  const activos = personales.filter((p) => p.activo);
  const inactivos = personales.filter((p) => !p.activo);

  let desactivar = [];
  let reactivar = [];
  if (activos.length > objetivo) {
    desactivar = [...activos].sort(compararAsc)
      .slice(0, activos.length - objetivo).map((p) => p.id);
  } else if (activos.length < objetivo) {
    reactivar = [...inactivos].sort((a, b) => compararAsc(b, a))
      .slice(0, objetivo - activos.length).map((p) => p.id);
  }

  return {
    realesActivos,
    objetivoPersonalesActivos: objetivo,
    personalesActivosAntes: activos.length,
    personalesActivosDespues: activos.length - desactivar.length + reactivar.length,
    desactivar,
    reactivar,
    oficiales: {
      total: oficiales.length,
      activos: oficiales.filter((p) => p.activo).length,
    },
  };
}

/**
 * Aplica un plan sobre una copia de los perfiles (función pura, para
 * simulación y pruebas; el integrador decide cómo persistirlo).
 * Segunda capa de salvaguarda: aborta si el plan apunta a un perfil que
 * no exista, no sea demo o sea oficial.
 */
export function aplicarPlan(perfiles, plan) {
  const copia = perfiles.map((p) => ({ ...p }));
  const porId = new Map(copia.map((p) => [p.id, p]));
  const tocar = (ids, valor) => {
    for (const id of ids || []) {
      const p = porId.get(id);
      if (!p) throw errorSalvaguarda("el plan apunta a un id inexistente: " + id);
      if (p.is_demo !== true) {
        throw errorSalvaguarda("el plan intenta tocar un perfil NO demo: " + id);
      }
      if (esOficial(p)) {
        throw errorSalvaguarda("el plan intenta tocar una cuenta oficial: " + id);
      }
      p.activo = valor;
    }
  };
  tocar(plan.desactivar, false);
  tocar(plan.reactivar, true);
  return copia;
}
