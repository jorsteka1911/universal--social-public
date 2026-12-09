// SEMILLA SOCIAL GYSTE — Panel de administración (lógica pura).
//
// Funciones puras sobre datos inyectados; no ejecutan nada ni mutan
// entradas. Garantías:
//  - Las estadísticas de usuarios reales y de demostración se calculan
//    SIEMPRE por separado y nunca se mezclan en una misma cifra.
//  - Toda acción de activación/desactivación exige que el perfil sea de
//    demostración (is_demo === true); si no lo es, ABORTA con error de
//    salvaguarda. El lote es todo-o-nada: valida todos los ids antes de
//    devolver cualquier operación.
//  - La interfaz (ver DISENO.md) consume estas funciones: lista de
//    perfiles demo con su estado, botones individuales y por lote,
//    contador de usuarios reales activos y estado de la sustitución.

import {
  planSustitucion,
  CODIGO_SALVAGUARDA,
} from "./gyste-semilla-sustitucion-v01.mjs";

export { CODIGO_SALVAGUARDA };

function errorSalvaguarda(detalle) {
  const e = new Error("SALVAGUARDA: " + detalle);
  e.code = CODIGO_SALVAGUARDA;
  return e;
}

/**
 * Estadísticas separadas reales/demo. Una fila cuenta como demo si
 * lleva is_demo=true O si su autor es un perfil demo (defensa doble);
 * en caso contrario cuenta como real. Cada fila se clasifica una vez.
 */
export function estadisticasSeparadas({
  perfiles = [],
  publicaciones = [],
  comentarios = [],
  likes = [],
  seguidores = [],
} = {}) {
  const demoPorId = new Map(perfiles.map((p) => [p.id, p.is_demo === true]));
  const esDemo = (fila, autorId) =>
    fila.is_demo === true || demoPorId.get(autorId) === true;

  const stats = {
    reales: { usuarios: 0, publicaciones: 0, comentarios: 0, likes: 0, seguidores: 0 },
    demo: { usuarios: 0, usuariosActivos: 0, publicaciones: 0, comentarios: 0, likes: 0, seguidores: 0 },
  };
  for (const p of perfiles) {
    if (p.is_demo === true) {
      stats.demo.usuarios += 1;
      if (p.activo !== false) stats.demo.usuariosActivos += 1;
    } else {
      stats.reales.usuarios += 1;
    }
  }
  for (const pub of publicaciones) {
    stats[esDemo(pub, pub.author_id) ? "demo" : "reales"].publicaciones += 1;
  }
  for (const c of comentarios) {
    stats[esDemo(c, c.author_id) ? "demo" : "reales"].comentarios += 1;
  }
  for (const l of likes) {
    stats[esDemo(l, l.user_id) ? "demo" : "reales"].likes += 1;
  }
  for (const s of seguidores) {
    stats[esDemo(s, s.follower_id) ? "demo" : "reales"].seguidores += 1;
  }
  return stats;
}

function buscarDemo(perfiles, id) {
  const p = perfiles.find((x) => x.id === id);
  if (!p) throw errorSalvaguarda("perfil inexistente en el panel: " + id);
  if (p.is_demo !== true) {
    throw errorSalvaguarda("el panel solo puede tocar perfiles demo; "
      + id + " es un perfil real");
  }
  return p;
}

/**
 * Acción individual de activación/desactivación de un perfil demo.
 * Devuelve el descriptor de la operación (no la ejecuta).
 */
export function accionPerfilDemo(perfiles, id, activar) {
  const p = buscarDemo(perfiles, id);
  const estaActivo = p.activo !== false;
  if (estaActivo === Boolean(activar)) {
    return { operacion: "sin_cambio", id, activo: estaActivo };
  }
  return {
    operacion: activar ? "reactivar" : "desactivar",
    id,
    activo: Boolean(activar),
    esOficial: p.tipo === "oficial" || p.is_official === true,
    advertencia: (p.tipo === "oficial" || p.is_official === true)
      ? "Es una cuenta oficial temática: la sustitución automática nunca la toca; esta es una acción manual del administrador."
      : null,
  };
}

/**
 * Acción por lote: valida TODOS los ids antes de devolver operaciones
 * (todo-o-nada). Si un solo id no es demo, aborta sin plan parcial.
 */
export function accionLote(perfiles, ids, activar) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new Error("ids debe ser un array no vacío");
  }
  for (const id of ids) buscarDemo(perfiles, id); // validación previa total
  return ids.map((id) => accionPerfilDemo(perfiles, id, activar));
}

/**
 * Estado de la sustitución para el panel: conteos y cambios pendientes
 * según el plan calculado (sin ejecutarlo).
 */
export function estadoSustitucion(realesActivos, perfilesDemo) {
  const plan = planSustitucion({ realesActivos, perfiles: perfilesDemo });
  return {
    realesActivos,
    personalesDemoActivos: plan.personalesActivosAntes,
    objetivoPersonalesActivos: plan.objetivoPersonalesActivos,
    cambiosPendientes: plan.desactivar.length + plan.reactivar.length,
    aDesactivar: plan.desactivar.length,
    aReactivar: plan.reactivar.length,
    oficialesActivos: plan.oficiales.activos,
    oficialesTotal: plan.oficiales.total,
    alDia: plan.desactivar.length + plan.reactivar.length === 0,
  };
}
