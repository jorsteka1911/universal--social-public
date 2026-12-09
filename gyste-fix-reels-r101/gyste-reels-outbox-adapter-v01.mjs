// gyste-reels-outbox-adapter-v01.mjs — Adaptador entre la cola de Reels
// (gyste-reels-upload-queue-v01.mjs) y la bandeja duradera REAL de GYSTE.
//
// La cola espera una bandeja con la interfaz { load, save, remove } y
// entradas con esta forma:
//   { idempotencyKey, postId, userId, fileName, fileSize, content,
//     audience, extra, state, attempts, path, lastError, createdAt,
//     updatedAt }
//
// GYSTE YA tiene una bandeja duradera («Archivos pendientes»): no hay que
// crear una segunda. Hechos verificados leyendo index.html de producción
// r98 (commit a9fb96f; idéntico en r99 para este código):
//
//   - IndexedDB "gyste-pending-v1", almacén "jobs" (keyPath "id",
//     índice "uid") — index.html:3430-3436.
//   - pendingGet(id), pendingList(uid), pendingSave(job) (put),
//     pendingRemove(id) — index.html:3436.
//   - Un trabajo de publicación tiene la forma:
//       { id, uid, kind: "post", bucket, files: [File],
//         transfers: [{ path, url, urlCreatedAt, confirmedBytes,
//                       started, done }],
//         members: [], row: {...}, created }
//     — index.html:3589 (publish()).
//   - El id del trabajo ES el id de la publicación (job.id === row.id),
//     y la fila se confirma en el servidor con confirmPublishedPost
//     (index.html:3534) antes de subir/insertar (runPending,
//     index.html:3411-3425).
//
// Este adaptador guarda las entradas de la cola COMO trabajos de ese
// mismo almacén, marcados con `reelQueue: true`, para que:
//   - load() devuelva SOLO los trabajos de la cola (los trabajos de la
//     app no se devuelven: los reanuda la propia app, no la cola).
//   - save() NO destruya un trabajo existente: conserva files, transfers,
//     row, members y created si el trabajo ya estaba (p. ej. porque la
//     app lo creó o porque un save anterior ya adjuntó el archivo).
//   - remove() borre solo ese trabajo.
//
// LÍMITE CONOCIDO (no ocultarlo): la interfaz de la cola no transporta el
// File; el almacén de la app sí lo guarda (job.files). Para que una
// entrada de la cola se pueda reanudar tras cerrar la app, el cableado
// debe pasar el gancho `attachFile(entry) -> File|null` al crear el
// adaptador: en el primer save de una entrada nueva, el File devuelto
// queda guardado en job.files[0] y createAppResolveFile lo recupera.
// Sin attachFile, la reanudación tras reiniciar la app devolverá
// «archivo-no-disponible» (la cola lo trata como fallo limpio, sin
// inventar nada y sin tocar otras publicaciones).
//
// Este módulo es código NUEVO y autónomo: no importa nada del
// repositorio; las funciones pending* de la app se inyectan.

import { bucketForAudience } from './gyste-reels-upload-queue-v01.mjs';

/** Marca que distingue los trabajos creados por la cola de Reels. */
export const REEL_QUEUE_MARK = 'reelQueue';

/**
 * Convierte un trabajo del almacén de la app en una entrada de la cola.
 * Devuelve null si el trabajo no es de la cola (sin la marca) o no es
 * una publicación.
 */
export function entryFromJob(job) {
  if (!job || job.kind !== 'post' || job[REEL_QUEUE_MARK] !== true) return null;
  const file = Array.isArray(job.files) ? job.files[0] : null;
  const transfer = Array.isArray(job.transfers) ? job.transfers[0] : null;
  const state = typeof job.queueState === 'string'
    ? job.queueState
    : (Array.isArray(job.transfers) && job.transfers.length > 0 && job.transfers.every((t) => t && t.done)
      ? 'uploaded'
      : 'pending');
  return {
    idempotencyKey: job.id,
    postId: job.id,
    userId: job.uid,
    fileName: file ? (file.name || null) : null,
    fileSize: file && typeof file.size === 'number' ? file.size : null,
    content: job.row ? (job.row.content || '') : '',
    audience: job.row ? (job.row.audience || 'public') : 'public',
    extra: {},
    state,
    attempts: Number.isSafeInteger(job.queueAttempts) ? job.queueAttempts : 0,
    path: transfer ? (transfer.path || null) : null,
    lastError: typeof job.queueLastError === 'string' ? job.queueLastError : null,
    createdAt: job.created ? new Date(job.created).toISOString() : null,
    updatedAt: job.queueUpdatedAt ? new Date(job.queueUpdatedAt).toISOString() : null,
  };
}

/**
 * Convierte una entrada de la cola en el trabajo a guardar, conservando
 * del trabajo existente (si lo hay) files, transfers, row, members y
 * created. `file` (opcional) se adjunta como files[0] SOLO si el
 * trabajo no tenía ya archivos.
 */
export function jobFromEntry(entry, existing = null, file = null) {
  const base = existing && existing.id === entry.idempotencyKey ? existing : null;
  const files = base && Array.isArray(base.files) && base.files.length
    ? base.files
    : (file ? [file] : []);
  const transfers = base && Array.isArray(base.transfers) && base.transfers.length
    ? base.transfers
    : [{
      path: entry.path || null,
      url: null,
      urlCreatedAt: null,
      confirmedBytes: 0,
      started: false,
      done: entry.state === 'uploaded',
    }];
  if (entry.path && transfers[0] && !transfers[0].path) transfers[0] = { ...transfers[0], path: entry.path };
  const row = base && base.row
    ? base.row
    : {
      id: entry.postId,
      content: entry.content || '',
      user_id: entry.userId,
      audience: entry.audience || 'public',
      media_path: entry.path || null,
      media_url: null,
      media_type: null,
      ...(entry.extra || {}),
    };
  return {
    ...(base || {}),
    id: entry.idempotencyKey,
    uid: entry.userId,
    kind: 'post',
    bucket: bucketForAudience(entry.audience || 'public'),
    files,
    transfers,
    members: base && Array.isArray(base.members) ? base.members : [],
    row,
    created: base && Number.isFinite(base.created) ? base.created : Date.now(),
    [REEL_QUEUE_MARK]: true,
    queueState: entry.state || 'pending',
    queueAttempts: Number.isSafeInteger(entry.attempts) ? entry.attempts : 0,
    queueLastError: entry.lastError || null,
    queueUpdatedAt: Date.now(),
  };
}

/**
 * Crea la bandeja { load, save, remove } de la cola sobre el almacén
 * real de la app.
 *
 * Dependencias inyectadas (las funciones reales de index.html):
 * - pendingGet(id) -> job|null
 * - pendingList(uid) -> job[]
 * - pendingSave(job) -> void (put por id)
 * - pendingRemove(id) -> void
 * - uid: el usuario actual (la lista se filtra por uid en la app).
 * - attachFile (opcional): (entry) -> File|null; se consulta en el
 *   primer save de una entrada cuyo trabajo aún no tiene archivos.
 */
export function createAppOutbox({ pendingGet, pendingList, pendingSave, pendingRemove, uid, attachFile = null }) {
  if (!pendingGet || !pendingList || !pendingSave || !pendingRemove || !uid) {
    throw new Error('createAppOutbox: faltan pendingGet, pendingList, pendingSave, pendingRemove o uid.');
  }
  return {
    /** Solo los trabajos de la cola (marcados) del usuario actual. */
    async load() {
      const jobs = await pendingList(uid);
      return (jobs || []).map(entryFromJob).filter(Boolean);
    },
    /** Guarda la entrada como trabajo del almacén, sin destruir datos. */
    async save(entry) {
      const existing = await pendingGet(entry.idempotencyKey);
      let file = null;
      if ((!existing || !(Array.isArray(existing.files) && existing.files.length)) && typeof attachFile === 'function') {
        try { file = await attachFile(entry); } catch { file = null; }
      }
      await pendingSave(jobFromEntry(entry, existing, file));
    },
    /** Borra solo el trabajo de esta entrada. */
    async remove(idempotencyKey) {
      await pendingRemove(idempotencyKey);
    },
  };
}

/**
 * Crea el `resolveFile(entry)` que espera queue.resumePending(): recupera
 * el File guardado en el trabajo del almacén (job.files[0]) o null si ya
 * no está (la cola lo trata como «archivo-no-disponible», sin duplicar).
 */
export function createAppResolveFile({ pendingGet }) {
  if (!pendingGet) throw new Error('createAppResolveFile: falta pendingGet.');
  return async (entry) => {
    const job = await pendingGet(entry.idempotencyKey);
    if (!job || !Array.isArray(job.files) || !job.files.length) return null;
    return job.files[0];
  };
}
