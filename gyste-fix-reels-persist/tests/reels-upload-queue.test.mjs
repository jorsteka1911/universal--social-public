// tests/reels-upload-queue.test.mjs — Pruebas de la cola robusta de Reels.
//
// Estilo node:test del repositorio GYSTE. No necesitan el repositorio ni
// Supabase: el almacenamiento y la base de datos se SIMULAN con fakes en
// memoria. Ejecutar desde la raíz del paquete:
//   node --test tests/reels-upload-queue.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createReelUploadQueue,
  createMemoryOutbox,
  buildFilePath,
  bucketForAudience,
  backoffDelayMs,
  isRetryable,
  fileExtension,
  newUUID,
} from '../gyste-reels-upload-queue-v01.mjs';

// ---------------------------------------------------------------------------
// Fakes (simulan Supabase Storage y la tabla `posts`)
// ---------------------------------------------------------------------------

function makeFakeStorage() {
  const objects = new Map(); // path -> { size, audience }
  return {
    objects,
    uploads: 0,
    lastAudience: null,
    async upload(path, file, { audience = 'public' } = {}) {
      this.uploads += 1;
      this.lastAudience = audience;
      if (objects.has(path)) {
        return { ok: false, error: { code: '23505', message: 'duplicate path', status: 409 } };
      }
      objects.set(path, { size: file.size, audience });
      return { ok: true, data: { path, mediaUrl: `https://ejemplo.test/${path}` } };
    },
    async exists(path) { return objects.has(path); },
    async sizeOf(path) {
      const o = objects.get(path);
      return o ? o.size : null;
    },
    async remove(path) { objects.delete(path); },
  };
}

function makeFakeDb() {
  const rows = new Map(); // id -> row
  return {
    rows,
    inserts: 0,
    async insertPost(row) {
      this.inserts += 1;
      if (rows.has(row.id)) {
        return { ok: false, error: { code: '23505', message: 'duplicate key value', status: 409 } };
      }
      rows.set(row.id, { ...row });
      return { ok: true, data: { ...row } };
    },
    async findPostById(id) {
      const row = rows.get(id);
      return row ? { ...row } : null;
    },
  };
}

/** Envoltorio que hace fallar las N primeras subidas con un error reintentable. */
function makeFlakyStorage(base, { failUploads = 0, failVerify = false, wrongSize = false } = {}) {
  let uploadCalls = 0;
  return {
    get objects() { return base.objects; },
    get uploads() { return base.uploads; },
    async upload(path, file, opts = {}) {
      uploadCalls += 1;
      if (uploadCalls <= failUploads) {
        return { ok: false, error: { message: 'network timeout', status: 0 } };
      }
      return base.upload(path, file, opts);
    },
    async exists(path) {
      if (failVerify) return false;
      return base.exists(path);
    },
    async sizeOf(path) {
      if (wrongSize) {
        const s = await base.sizeOf(path);
        return s === null ? null : s + 1;
      }
      return base.sizeOf(path);
    },
    async remove(path) { return base.remove(path); },
  };
}

function makeQueue({ storage, db, outbox, userId = 'usuario-1', ...opts } = {}) {
  return createReelUploadQueue({
    storage: storage || makeFakeStorage(),
    db: db || makeFakeDb(),
    outbox: outbox || createMemoryOutbox(),
    userId,
    sleep: async () => {}, // Sin espera real en las pruebas.
    randomUUID: (() => {
      let n = 0;
      return () => `uuid-prueba-${(n += 1)}`;
    })(),
    ...opts,
  });
}

const fakeFile = (overrides = {}) => ({
  name: 'reel-1.mp4',
  size: 123456,
  type: 'video/mp4',
  ...overrides,
});

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

test('buildFilePath: única por publicación y por intento', () => {
  const p1 = buildFilePath('u1', 'id-1', 'mp4');
  const p2 = buildFilePath('u1', 'id-2', 'mp4');
  const p1r1 = buildFilePath('u1', 'id-1', 'mp4', 1);
  assert.equal(p1, 'u1/id-1.mp4');
  assert.notEqual(p1, p2);
  assert.equal(p1r1, 'u1/id-1-r1.mp4');
  assert.notEqual(p1, p1r1);
});

test('backoffDelayMs: crece el doble y tiene tope', () => {
  assert.equal(backoffDelayMs(0, 1000, 30000), 1000);
  assert.equal(backoffDelayMs(1, 1000, 30000), 2000);
  assert.equal(backoffDelayMs(2, 1000, 30000), 4000);
  assert.equal(backoffDelayMs(10, 1000, 30000), 30000);
});

test('isRetryable: no reintenta auth, validación ni clave duplicada', () => {
  assert.equal(isRetryable({ code: '23505' }), false);
  assert.equal(isRetryable({ status: 401 }), false);
  assert.equal(isRetryable({ status: 403 }), false);
  assert.equal(isRetryable({ status: 400 }), false);
  assert.equal(isRetryable({ message: 'network timeout' }), true);
  assert.equal(isRetryable({ status: 500 }), true);
  assert.equal(isRetryable(null), true);
});

test('fileExtension: normaliza y usa mp4 por defecto', () => {
  assert.equal(fileExtension('reel.MP4'), 'mp4');
  assert.equal(fileExtension('video.mov'), 'mov');
  assert.equal(fileExtension('sin-extension'), 'mp4');
  assert.equal(fileExtension('raro.$%&'), 'mp4');
});

test('newUUID: genera UUID con el formato esperado', () => {
  const id = newUUID();
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

// ---------------------------------------------------------------------------
// publish: camino feliz
// ---------------------------------------------------------------------------

test('publish: crea la publicación solo con el objeto verificado', async () => {
  const storage = makeFakeStorage();
  const db = makeFakeDb();
  const outbox = createMemoryOutbox();
  const queue = makeQueue({ storage, db, outbox });

  const r = await queue.publish({ file: fakeFile(), content: 'Mi Reel', audience: 'public' });

  assert.equal(r.ok, true);
  assert.ok(r.postId);
  assert.ok(r.path);
  assert.equal(storage.uploads, 1);
  assert.equal(await storage.exists(r.path), true);
  assert.equal(await storage.sizeOf(r.path), 123456);
  const row = await db.findPostById(r.postId);
  assert.ok(row);
  // Columnas reales de posts (verificadas en el repo): sin `caption`.
  assert.equal(row.media_path, r.path);
  assert.equal(row.media_url, `https://ejemplo.test/${r.path}`);
  assert.equal(row.media_type, 'video/mp4');
  assert.equal(row.content, 'Mi Reel');
  assert.equal(row.audience, 'public');
  assert.equal('caption' in row, false);
  assert.deepEqual(await outbox.load(), []);
  assert.deepEqual(await queue.listPending(), []);
});

test('bucketForAudience: público y privado usan buckets distintos', () => {
  assert.equal(bucketForAudience('public'), 'gyste-media');
  assert.equal(bucketForAudience('friends'), 'gyste-private-media');
  assert.equal(bucketForAudience('private'), 'gyste-private-media');
  assert.equal(bucketForAudience(undefined), 'gyste-private-media');
});

test('publish: la audiencia privada llega a Storage (bucket privado)', async () => {
  const storage = makeFakeStorage();
  const db = makeFakeDb();
  const queue = makeQueue({ storage, db });

  const r = await queue.publish({ file: fakeFile(), content: 'Solo amigos', audience: 'friends' });

  assert.equal(r.ok, true);
  assert.equal(storage.lastAudience, 'friends');
  const row = await db.findPostById(r.postId);
  assert.equal(row.audience, 'friends');
  assert.equal(row.content, 'Solo amigos');
});

test('publish: el segundo Reel no toca el primero', async () => {
  const storage = makeFakeStorage();
  const db = makeFakeDb();
  const queue = makeQueue({ storage, db });

  const r1 = await queue.publish({ file: fakeFile({ name: 'reel-1.mp4' }) });
  const r2 = await queue.publish({ file: fakeFile({ name: 'reel-2.mp4', size: 654321 }) });

  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.notEqual(r1.postId, r2.postId);
  assert.notEqual(r1.path, r2.path);
  assert.equal(db.rows.size, 2);
  assert.equal(storage.objects.size, 2);
  assert.ok(await db.findPostById(r1.postId));
  assert.ok(await db.findPostById(r2.postId));
  assert.equal(await storage.exists(r1.path), true);
  assert.equal(await storage.exists(r2.path), true);
});

// ---------------------------------------------------------------------------
// publish: reintentos y verificación
// ---------------------------------------------------------------------------

test('publish: reintenta la subida y publica igual', async () => {
  const base = makeFakeStorage();
  const storage = makeFlakyStorage(base, { failUploads: 2 });
  const db = makeFakeDb();
  const queue = makeQueue({ storage, db });

  const r = await queue.publish({ file: fakeFile() });

  assert.equal(r.ok, true);
  assert.equal(db.rows.size, 1);
  assert.equal(base.uploads, 1); // Solo el intento que funcionó llegó a Storage.
  assert.equal(await base.exists(r.path), true);
});

test('publish: si la verificación falla, NO crea la publicación', async () => {
  const base = makeFakeStorage();
  const storage = makeFlakyStorage(base, { failVerify: true });
  const db = makeFakeDb();
  const outbox = createMemoryOutbox();
  const queue = makeQueue({ storage, db, outbox, maxAttempts: 2 });

  const r = await queue.publish({ file: fakeFile() });

  assert.equal(r.ok, false);
  assert.equal(r.reason, 'verificacion-fallida');
  assert.equal(db.rows.size, 0); // Ninguna fila creada.
  assert.equal(base.objects.size, 0); // Los objetos no verificados se limpiaron.
  const pending = await queue.listPending();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].state, 'failed');
});

test('publish: si el tamaño no coincide, NO crea la publicación', async () => {
  const base = makeFakeStorage();
  const storage = makeFlakyStorage(base, { wrongSize: true });
  const db = makeFakeDb();
  const queue = makeQueue({ storage, db, maxAttempts: 2 });

  const r = await queue.publish({ file: fakeFile() });

  assert.equal(r.ok, false);
  assert.equal(r.reason, 'verificacion-fallida');
  assert.equal(db.rows.size, 0);
});

test('publish: un error no reintentable (401) no se reintenta', async () => {
  const base = makeFakeStorage();
  let calls = 0;
  const storage = {
    ...base,
    async upload() {
      calls += 1;
      return { ok: false, error: { status: 401, message: 'unauthorized' } };
    },
  };
  const db = makeFakeDb();
  const queue = makeQueue({ storage, db, maxAttempts: 5 });

  const r = await queue.publish({ file: fakeFile() });

  assert.equal(r.ok, false);
  assert.equal(calls, 1); // Solo un intento: no se reintentó.
  assert.equal(db.rows.size, 0);
});

test('publish: archivo inválido no crea nada', async () => {
  const queue = makeQueue({});
  const r1 = await queue.publish({ file: null });
  const r2 = await queue.publish({ file: { name: 'sin-tamano.mp4' } });
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'archivo-invalido');
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'archivo-invalido');
});

// ---------------------------------------------------------------------------
// publish: idempotencia
// ---------------------------------------------------------------------------

test('publish: publicar dos veces el mismo intento no duplica', async () => {
  const storage = makeFakeStorage();
  const db = makeFakeDb();
  const queue = makeQueue({ storage, db });

  const key = 'intento-unico-1';
  const r1 = await queue.publish({ file: fakeFile(), idempotencyKey: key });
  const r2 = await queue.publish({ file: fakeFile(), idempotencyKey: key });

  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(r2.postId, r1.postId);
  assert.equal(r2.duplicate, true);
  assert.equal(db.rows.size, 1);
  assert.equal(storage.objects.size, 1);
  assert.equal(storage.uploads, 1); // La segunda llamada no volvió a subir.
});

test('publish: conflicto 23505 en la inserción se trata como éxito', async () => {
  const storage = makeFakeStorage();
  const db = makeFakeDb();
  // Simula que otra sesión crea la fila entre la comprobación y la inserción.
  let firstInsert = true;
  const racingDb = {
    rows: db.rows,
    async insertPost(row) {
      if (firstInsert) {
        firstInsert = false;
        db.rows.set(row.id, { ...row });
        return { ok: false, error: { code: '23505', message: 'duplicate key value' } };
      }
      return db.insertPost(row);
    },
    async findPostById(id) { return db.findPostById(id); },
  };
  const queue = makeQueue({ storage, db: racingDb });

  const r = await queue.publish({ file: fakeFile(), idempotencyKey: 'carrera-1' });

  assert.equal(r.ok, true);
  assert.equal(db.rows.size, 1);
  assert.equal(storage.objects.size, 1);
});

// ---------------------------------------------------------------------------
// resumePending
// ---------------------------------------------------------------------------

test('resumePending: reanuda un intento fallido y lo completa', async () => {
  const base = makeFakeStorage();
  const failing = makeFlakyStorage(base, { failUploads: 99 });
  const db = makeFakeDb();
  const outbox = createMemoryOutbox();
  const queue = makeQueue({ storage: failing, db, outbox, maxAttempts: 1 });

  const r1 = await queue.publish({ file: fakeFile() });
  assert.equal(r1.ok, false);
  assert.equal((await queue.listPending()).length, 1);

  // La conexión vuelve: la misma cola, ahora con Storage que funciona.
  const working = makeQueue({ storage: base, db, outbox, maxAttempts: 3 });
  const results = await working.resumePending({
    resolveFile: async () => fakeFile(),
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].ok, true);
  assert.equal(db.rows.size, 1);
  assert.deepEqual(await working.listPending(), []);
});

test('resumePending: si el archivo local ya no existe, no inventa nada', async () => {
  const base = makeFakeStorage();
  const failing = makeFlakyStorage(base, { failUploads: 99 });
  const db = makeFakeDb();
  const outbox = createMemoryOutbox();
  const queue = makeQueue({ storage: failing, db, outbox, maxAttempts: 1 });

  await queue.publish({ file: fakeFile() });
  const results = await queue.resumePending({ resolveFile: async () => null });

  assert.equal(results.length, 1);
  assert.equal(results[0].ok, false);
  assert.equal(results[0].reason, 'archivo-no-disponible');
  assert.equal(db.rows.size, 0);
  const pending = await queue.listPending();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].lastError, 'archivo-no-disponible');
});
