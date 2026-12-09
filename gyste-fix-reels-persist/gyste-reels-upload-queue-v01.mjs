// gyste-reels-upload-queue-v01.mjs — Cola robusta de subida de Reels (GYSTE).
//
// Problema que endurece: al publicar un segundo Reel, el primero desaparece
// (síntoma sin reproducir en código en main r87). Este módulo NO corrige una
// causa concreta — esa causa la debe identificar el protocolo de diagnóstico
// (PROTOCOLO_DIAGNOSTICO.md) —, sino que hace la publicación robusta para que
// ninguna de las causas posibles pueda volver a ocurrir:
//
//   1. La fila de la publicación SOLO se inserta DESPUÉS de verificar que el
//      objeto existe en Storage (y que su tamaño coincide, si se conoce).
//      Así nunca queda una publicación que apunte a un vídeo inexistente.
//   2. Identificadores únicos por publicación y por archivo: el id de la
//      publicación es un UUID generado en el cliente y la ruta del archivo
//      deriva de ese UUID. Dos publicaciones nunca comparten ruta.
//   3. Idempotencia: publicar dos veces el mismo intento (reintento, doble
//      toque, reanudación) NO duplica ni borra. El id de la publicación es la
//      clave de idempotencia: si la fila ya existe, se reutiliza.
//   4. Reanudación: cada intento queda guardado en una bandeja de salida
//      (outbox) persistente ANTES de subir nada. Si la subida se interrumpe
//      (cierre de la app, corte de conexión), el intento queda en «pendiente»
//      y se reanuda con resumePending(), sin tocar las publicaciones que ya
//      existen.
//   5. Reintentos con espera creciente (backoff exponencial) y verificación
//      de integridad tras cada subida.
//
// El módulo es AUTÓNOMO: no importa nada del repositorio, no depende de
// index.html ni de ninguna función de GYSTE. Todo lo que necesita (Storage,
// base de datos, bandeja de salida) se inyecta como dependencias, así se
// puede probar con simulaciones (ver tests/reels-upload-queue.test.mjs).
//
// Uso básico (ver INSTRUCCIONES_CHATGPT.md para el cableado completo):
//
//   import { createReelUploadQueue, createSupabaseAdapters } from './gyste-reels-upload-queue-v01.mjs';
//   const { storage, db } = createSupabaseAdapters(supabase, '<bucket>');
//   const queue = createReelUploadQueue({ storage, db, outbox, userId });
//   const r = await queue.publish({ file, caption: 'Mi Reel' });
//   if (!r.ok) { /* mostrar r.reason; el intento queda pendiente para reanudar */ }
//
// ¡IMPORTANTE! La columna de la tabla `posts` que guarda el vídeo NO está
// documentada en el código de main r87. El mapeo por defecto usa `media_path`.
// ChatGPT DEBE ajustarlo con `rowMapper` al nombre real de la columna, que se
// obtiene en el paso 4.2 del protocolo de diagnóstico (select * de la fila).
// Si el nombre es distinto y no se ajusta, la inserción fallará y el módulo
// devolverá el error sin crear la publicación (no se pierde nada, pero el
// Reel no se publica).

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** Genera un UUID v4. Usa crypto.randomUUID() cuando existe. */
export function newUUID(randomUUID) {
  if (typeof randomUUID === 'function') return randomUUID();
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Alternativa sin crypto (solo si no hay otra opción; no usar en producción).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Extrae la extensión del nombre del archivo (solo letras y números). */
export function fileExtension(fileName, fallback = 'mp4') {
  const m = String(fileName || '').match(/\.([A-Za-z0-9]{1,10})$/);
  return m ? m[1].toLowerCase() : fallback;
}

/**
 * Ruta de Storage para un Reel. Única por publicación: el intento 0 usa
 * `<userId>/<postId>.<ext>`; los reintentos usan `<userId>/<postId>-r<intento>.<ext>`
 * para que un objeto parcial de un intento fallido nunca bloquee ni sobrescriba
 * el siguiente intento.
 */
export function buildFilePath(userId, postId, ext, attempt = 0) {
  const suffix = attempt > 0 ? `-r${attempt}` : '';
  return `${userId}/${postId}${suffix}.${ext}`;
}

/**
 * Espera entre reintentos: base * 2^intento, con tope. Ejemplos con base 1000 ms
 * y tope 30000 ms: intento 0 → 1000 ms, 1 → 2000 ms, 2 → 4000 ms, 5 → 30000 ms.
 */
export function backoffDelayMs(attempt, baseMs = 1000, capMs = 30000) {
  return Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
}

/**
 * ¿Merece la pena reintentar este error? NO se reintentan los errores de
 * autenticación/autorización (401/403), los de validación (400) ni el conflicto
 * de clave única (23505: la fila ya existe, que es el camino idempotente).
 * Todo lo demás (red, tiempo agotado, 5xx, fallo de verificación) sí.
 */
export function isRetryable(error) {
  if (!error) return true;
  const code = String(error.code || '');
  const status = Number(error.status || 0);
  if (code === '23505') return false;
  if (status === 401 || status === 403 || status === 400) return false;
  return true;
}

function sleepDefault(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Bandeja de salida (outbox) en memoria y en localStorage
// ---------------------------------------------------------------------------

/** Outbox en memoria (para pruebas y como alternativa si no hay persistencia). */
export function createMemoryOutbox() {
  const entries = new Map();
  return {
    async load() { return [...entries.values()]; },
    async save(entry) { entries.set(entry.idempotencyKey, { ...entry }); },
    async remove(idempotencyKey) { entries.delete(idempotencyKey); },
  };
}

/**
 * Outbox persistente en localStorage (clave JSON). La app debería usar su
 * bandeja de IndexedDB («Archivos pendientes») adaptada a esta misma interfaz
 * { load, save, remove }; este adaptador es una alternativa válida.
 */
export function createLocalStorageOutbox(storageKey = 'gyste-reels-outbox-v01') {
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || '[]');
    } catch {
      return [];
    }
  };
  const write = (list) => {
    localStorage.setItem(storageKey, JSON.stringify(list));
  };
  return {
    async load() { return read(); },
    async save(entry) {
      const list = read().filter((e) => e.idempotencyKey !== entry.idempotencyKey);
      list.push({ ...entry });
      write(list);
    },
    async remove(idempotencyKey) {
      write(read().filter((e) => e.idempotencyKey !== idempotencyKey));
    },
  };
}

// ---------------------------------------------------------------------------
// Adaptadores para Supabase (cliente JS de supabase-js)
// ---------------------------------------------------------------------------

/**
 * Adapta el cliente de Supabase a las interfaces { storage, db } que espera
 * la cola. `supabase` es el cliente ya inicializado de la app y `bucket` el
 * bucket público de publicaciones (identificado en el protocolo, paso 0).
 */
export function createSupabaseAdapters(supabase, bucket) {
  const storage = {
    async upload(path, file, { onProgress } = {}) {
      const { data, error } = await supabase.storage
        .from(bucket)
        .upload(path, file, { upsert: false, contentType: file.type || 'video/mp4' });
      if (onProgress && data) onProgress(file.size || 0);
      return error ? { ok: false, error } : { ok: true, data };
    },
    async exists(path) {
      const dir = path.split('/').slice(0, -1).join('/');
      const name = path.split('/').pop();
      const { data, error } = await supabase.storage.from(bucket).list(dir, { search: name });
      if (error || !data) return false;
      return data.some((f) => f.name === name);
    },
    async sizeOf(path) {
      const dir = path.split('/').slice(0, -1).join('/');
      const name = path.split('/').pop();
      const { data, error } = await supabase.storage.from(bucket).list(dir, { search: name });
      if (error || !data) return null;
      const found = data.find((f) => f.name === name);
      const size = found && found.metadata ? Number(found.metadata.size) : NaN;
      return Number.isFinite(size) ? size : null;
    },
    async remove(path) {
      await supabase.storage.from(bucket).remove([path]);
    },
  };

  const db = {
    async insertPost(row) {
      const { data, error } = await supabase.from('posts').insert(row).select().single();
      return error ? { ok: false, error } : { ok: true, data };
    },
    async findPostById(id) {
      const { data, error } = await supabase.from('posts').select('*').eq('id', id).maybeSingle();
      if (error || !data) return null;
      return data;
    },
  };

  return { storage, db };
}

// ---------------------------------------------------------------------------
// La cola de subida
// ---------------------------------------------------------------------------

/**
 * Crea la cola de subida de Reels.
 *
 * Dependencias (todas inyectadas; ninguna se importa del repositorio):
 * - storage: { upload(path, file, {onProgress}) -> {ok, error?},
 *              exists(path) -> boolean,
 *              sizeOf(path) -> number|null,
 *              remove(path) -> void }
 * - db:      { insertPost(row) -> {ok, data?, error?},
 *              findPostById(id) -> row|null }
 * - outbox:  { load() -> entries[], save(entry), remove(idempotencyKey) }
 * - userId:  UUID del usuario que publica.
 * - rowMapper (opcional): ({ postId, userId, path, caption, extra }) -> fila de
 *              `posts`. Por defecto usa la columna `media_path`; AJUSTAR al
 *              nombre real (ver cabecera del archivo).
 * - maxAttempts (opcional, por defecto 5), baseDelayMs (1000), capDelayMs (30000).
 * - sleep, now, randomUUID (opcionales; para pruebas).
 */
export function createReelUploadQueue(deps) {
  const {
    storage,
    db,
    outbox,
    userId,
    rowMapper = ({ postId, userId: uid, path, caption, extra }) => ({
      id: postId,
      user_id: uid,
      media_path: path,
      caption: caption || '',
      ...extra,
    }),
    maxAttempts = 5,
    baseDelayMs = 1000,
    capDelayMs = 30000,
    sleep = sleepDefault,
    now = () => new Date().toISOString(),
    randomUUID,
  } = deps;

  if (!storage || !db || !outbox || !userId) {
    throw new Error('createReelUploadQueue: faltan storage, db, outbox o userId.');
  }

  /**
   * Publica un Reel. Garantías:
   * - Si devuelve { ok: true }, la fila existe en `posts` Y el objeto existe
   *   en Storage (verificado). Si devuelve { ok: false }, NO se creó ninguna
   *   fila nueva y el intento quedó en la bandeja para reanudarlo.
   * - Llamar dos veces con el mismo idempotencyKey no duplica: la segunda
   *   llamada devuelve la misma publicación.
   */
  async function publish({ file, caption = '', extra = {}, idempotencyKey = null }) {
    if (!file || !file.name || typeof file.size !== 'number') {
      return { ok: false, reason: 'archivo-invalido' };
    }
    const key = idempotencyKey || newUUID(randomUUID);
    const postId = key; // La clave de idempotencia ES el id de la publicación.
    const ext = fileExtension(file.name);

    // 1. Si este intento ya creó la publicación, devolverla sin duplicar.
    const existing = await db.findPostById(postId);
    if (existing) {
      await outbox.remove(key);
      return { ok: true, postId, path: existing.media_path || existing.video_url || null, duplicate: true };
    }

    // 2. Guardar el intento en la bandeja ANTES de subir nada (si la app se
    //    cierra a mitad, el intento sobrevive y se puede reanudar).
    const entry = {
      idempotencyKey: key,
      postId,
      userId,
      fileName: file.name,
      fileSize: file.size,
      caption,
      extra,
      state: 'pending',
      attempts: 0,
      path: null,
      lastError: null,
      createdAt: now(),
      updatedAt: now(),
    };
    await outbox.save(entry);

    // 3. Subir con reintentos y verificación. La fila NO se inserta hasta que
    //    el objeto esté verificado en Storage.
    const uploaded = await uploadVerified({ file, entry, ext });
    if (!uploaded.ok) {
      entry.state = 'failed';
      entry.lastError = uploaded.reason;
      entry.updatedAt = now();
      await outbox.save(entry);
      return { ok: false, reason: uploaded.reason, postId, attempts: entry.attempts };
    }

    // 4. Insertar la fila (solo ahora, con el objeto ya verificado).
    const row = rowMapper({ postId, userId, path: uploaded.path, caption, extra });
    const inserted = await insertWithRetry(row, postId);
    if (!inserted.ok) {
      entry.state = 'failed';
      entry.lastError = inserted.reason;
      entry.updatedAt = now();
      await outbox.save(entry);
      return { ok: false, reason: inserted.reason, postId, attempts: entry.attempts };
    }

    // 5. Éxito: quitar el intento de la bandeja y devolver la publicación.
    await outbox.remove(key);
    return { ok: true, postId, path: uploaded.path };
  }

  /** Sube el archivo y verifica su integridad, con reintentos. */
  async function uploadVerified({ file, entry, ext }) {
    let lastError = null;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      entry.attempts = attempt + 1;
      entry.state = 'uploading';
      entry.updatedAt = now();
      await outbox.save(entry);

      // Cada intento usa una ruta nueva: un objeto parcial del intento anterior
      // nunca bloquea ni sobrescribe el siguiente.
      const path = buildFilePath(entry.userId, entry.postId, ext, attempt);
      let up;
      try {
        up = await storage.upload(path, file, {});
      } catch (e) {
        up = { ok: false, error: e };
      }
      if (!up.ok) {
        lastError = up.error;
        // Ruta ya ocupada (23505): el siguiente intento usa una ruta nueva,
        // así que sí merece reintentarse.
        const pathTaken = up.error && String(up.error.code || '') === '23505';
        if ((!pathTaken && !isRetryable(up.error)) || attempt === maxAttempts - 1) {
          return { ok: false, reason: errorReason(up.error, 'subida-fallida') };
        }
        await sleep(backoffDelayMs(attempt, baseDelayMs, capDelayMs));
        continue;
      }

      // Verificación de integridad: el objeto debe existir y, si se conoce su
      // tamaño, debe coincidir con el del archivo local.
      let exists = false;
      let size = null;
      try {
        exists = await storage.exists(path);
        if (exists) size = await storage.sizeOf(path);
      } catch (e) {
        exists = false;
        lastError = e;
      }
      if (!exists) {
        lastError = new Error('verificacion-fallida: el objeto no existe tras la subida');
        // Limpiar el objeto no verificado para no dejar huérfanos en Storage.
        try { await storage.remove(path); } catch { /* limpieza opcional */ }
        if (attempt === maxAttempts - 1) {
          return { ok: false, reason: 'verificacion-fallida' };
        }
        await sleep(backoffDelayMs(attempt, baseDelayMs, capDelayMs));
        continue;
      }
      if (size !== null && size !== file.size) {
        lastError = new Error(`verificacion-fallida: tamaño ${size} distinto de ${file.size}`);
        // Limpiar el objeto con tamaño incorrecto para no dejar huérfanos.
        try { await storage.remove(path); } catch { /* limpieza opcional */ }
        if (attempt === maxAttempts - 1) {
          return { ok: false, reason: 'verificacion-fallida' };
        }
        await sleep(backoffDelayMs(attempt, baseDelayMs, capDelayMs));
        continue;
      }

      entry.path = path;
      entry.state = 'uploaded';
      entry.updatedAt = now();
      await outbox.save(entry);
      return { ok: true, path };
    }
    return { ok: false, reason: errorReason(lastError, 'subida-fallida') };
  }

  /** Inserta la fila con reintentos; el conflicto de clave única es éxito. */
  async function insertWithRetry(row, postId) {
    let lastError = null;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      let res;
      try {
        res = await db.insertPost(row);
      } catch (e) {
        res = { ok: false, error: e };
      }
      if (res.ok) return { ok: true, data: res.data };
      lastError = res.error;
      // La fila ya existe (otro intento la creó): éxito idempotente.
      if (res.error && String(res.error.code || '') === '23505') {
        const found = await db.findPostById(postId);
        if (found) return { ok: true, data: found, duplicate: true };
        return { ok: false, reason: 'conflicto-sin-fila' };
      }
      if (!isRetryable(res.error) || attempt === maxAttempts - 1) {
        return { ok: false, reason: errorReason(res.error, 'insercion-fallida') };
      }
      await sleep(backoffDelayMs(attempt, baseDelayMs, capDelayMs));
    }
    return { ok: false, reason: errorReason(lastError, 'insercion-fallida') };
  }

  /**
   * Reanuda los intentos pendientes (estados 'pending', 'failed' y 'uploading'
   * de una sesión anterior). `resolveFile(entry)` debe devolver el archivo
   * local (por ejemplo, desde la copia en IndexedDB de «Archivos pendientes»)
   * o null si ya no está disponible. No toca las publicaciones que ya existen.
   * Devuelve un resumen por intento.
   */
  async function resumePending({ resolveFile }) {
    const entries = await outbox.load();
    const pending = entries.filter((e) => ['pending', 'failed', 'uploading'].includes(e.state));
    const results = [];
    for (const entry of pending) {
      let file = null;
      try {
        file = await resolveFile(entry);
      } catch {
        file = null;
      }
      if (!file) {
        entry.state = 'failed';
        entry.lastError = 'archivo-no-disponible';
        entry.updatedAt = now();
        await outbox.save(entry);
        results.push({ postId: entry.postId, ok: false, reason: 'archivo-no-disponible' });
        continue;
      }
      const r = await publish({
        file,
        caption: entry.caption || '',
        extra: entry.extra || {},
        idempotencyKey: entry.idempotencyKey,
      });
      results.push({ postId: entry.postId, ok: r.ok, reason: r.reason || null, path: r.path || null });
    }
    return results;
  }

  /** Lista los intentos pendientes de la bandeja (para «Archivos pendientes»). */
  async function listPending() {
    const entries = await outbox.load();
    return entries.filter((e) => ['pending', 'failed', 'uploading'].includes(e.state));
  }

  return { publish, resumePending, listPending };
}

function errorReason(error, fallback) {
  if (!error) return fallback;
  if (typeof error === 'string') return error;
  if (error.message && error.message.startsWith('verificacion-fallida')) return 'verificacion-fallida';
  if (error.code) return `${fallback}:${error.code}`;
  if (error.message) return `${fallback}:${error.message}`;
  return fallback;
}
