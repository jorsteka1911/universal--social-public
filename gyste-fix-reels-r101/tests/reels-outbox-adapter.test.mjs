// tests/reels-outbox-adapter.test.mjs — Pruebas del adaptador de bandeja
// de Reels (gyste-reels-outbox-adapter-v01.mjs).
//
// Estilo node:test. NO necesitan el repositorio ni IndexedDB: las
// funciones pending* de la app se SIMULAN con un Map en memoria que
// reproduce la interfaz verificada en index.html r98 (línea 3436):
// pendingGet(id), pendingList(uid), pendingSave(job) (put por id),
// pendingRemove(id). Ejecutar desde la raíz del paquete:
//   node --test tests/reels-outbox-adapter.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createAppOutbox,
  createAppResolveFile,
  entryFromJob,
  jobFromEntry,
  REEL_QUEUE_MARK,
} from '../gyste-reels-outbox-adapter-v01.mjs';

// ---------------------------------------------------------------------------
// Fake del almacén de la app (IndexedDB "jobs", keyPath "id", índice "uid")
// ---------------------------------------------------------------------------

function makeFakePending() {
  const jobs = new Map(); // id -> job
  return {
    jobs,
    pendingGet: async (id) => (jobs.has(id) ? jobs.get(id) : null),
    pendingList: async (uid) => [...jobs.values()].filter((j) => j.uid === uid),
    pendingSave: async (job) => { jobs.set(job.id, job); },
    pendingRemove: async (id) => { jobs.delete(id); },
  };
}

const fakeFile = (overrides = {}) => ({
  name: 'reel-1.mp4',
  size: 123456,
  type: 'video/mp4',
  ...overrides,
});

const fakeEntry = (overrides = {}) => ({
  idempotencyKey: 'post-1',
  postId: 'post-1',
  userId: 'usuario-1',
  fileName: 'reel-1.mp4',
  fileSize: 123456,
  content: 'Mi Reel',
  audience: 'public',
  extra: {},
  state: 'pending',
  attempts: 0,
  path: null,
  lastError: null,
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
  ...overrides,
});

/** Trabajo con la forma real de la app (index.html:3589), creado por la app. */
const appJob = (overrides = {}) => ({
  id: 'post-app',
  uid: 'usuario-1',
  kind: 'post',
  bucket: 'gyste-media',
  files: [fakeFile()],
  transfers: [{ path: 'usuario-1/post-app-uuid.mp4', url: null, urlCreatedAt: null, confirmedBytes: 0, started: true, done: false }],
  members: [],
  row: { id: 'post-app', content: 'De la app', user_id: 'usuario-1', audience: 'public', media_path: 'usuario-1/post-app-uuid.mp4', media_url: 'https://ejemplo.test/x', media_type: 'video/mp4' },
  created: 1765230000000,
  ...overrides,
});

// ---------------------------------------------------------------------------
// entryFromJob / jobFromEntry (mapeos puros)
// ---------------------------------------------------------------------------

test('entryFromJob: un trabajo de la app SIN marca no es de la cola', () => {
  assert.equal(entryFromJob(appJob()), null);
  assert.equal(entryFromJob(null), null);
  assert.equal(entryFromJob({ kind: 'chat', [REEL_QUEUE_MARK]: true }), null);
});

test('entryFromJob: mapea un trabajo de la cola a entrada de la cola', () => {
  const job = appJob({ [REEL_QUEUE_MARK]: true, queueState: 'failed', queueAttempts: 3, queueLastError: 'red' });
  const e = entryFromJob(job);
  assert.equal(e.idempotencyKey, 'post-app');
  assert.equal(e.postId, 'post-app');
  assert.equal(e.userId, 'usuario-1');
  assert.equal(e.fileName, 'reel-1.mp4');
  assert.equal(e.fileSize, 123456);
  assert.equal(e.content, 'De la app');
  assert.equal(e.audience, 'public');
  assert.equal(e.state, 'failed');
  assert.equal(e.attempts, 3);
  assert.equal(e.path, 'usuario-1/post-app-uuid.mp4');
  assert.equal(e.lastError, 'red');
});

test('entryFromJob: sin queueState, deriva el estado de los transfers', () => {
  const done = appJob({ [REEL_QUEUE_MARK]: true, transfers: [{ path: 'p', done: true }] });
  assert.equal(entryFromJob(done).state, 'uploaded');
  const notDone = appJob({ [REEL_QUEUE_MARK]: true });
  assert.equal(entryFromJob(notDone).state, 'pending');
});

test('jobFromEntry: crea un trabajo con la forma de la app y la marca', () => {
  const job = jobFromEntry(fakeEntry());
  assert.equal(job.id, 'post-1');
  assert.equal(job.uid, 'usuario-1');
  assert.equal(job.kind, 'post');
  assert.equal(job.bucket, 'gyste-media'); // audience "public"
  assert.equal(job[REEL_QUEUE_MARK], true);
  assert.deepEqual(job.files, []);
  assert.equal(job.transfers.length, 1);
  assert.equal(job.row.id, 'post-1');
  assert.equal(job.row.content, 'Mi Reel');
  assert.equal('caption' in job.row, false); // No existe esa columna.
  const priv = jobFromEntry(fakeEntry({ audience: 'friends' }));
  assert.equal(priv.bucket, 'gyste-private-media');
});

test('jobFromEntry: conserva files, transfers, row y created del trabajo existente', () => {
  const existing = appJob({ id: 'post-1', [REEL_QUEUE_MARK]: true });
  const job = jobFromEntry(fakeEntry({ state: 'failed', attempts: 2, lastError: 'timeout' }), existing);
  assert.equal(job.files, existing.files);
  assert.equal(job.transfers, existing.transfers);
  assert.equal(job.row, existing.row);
  assert.equal(job.created, existing.created);
  assert.equal(job.queueState, 'failed');
  assert.equal(job.queueAttempts, 2);
  assert.equal(job.queueLastError, 'timeout');
});

// ---------------------------------------------------------------------------
// createAppOutbox sobre el fake del almacén
// ---------------------------------------------------------------------------

test('outbox: save + load hacen ida y vuelta con la misma clave y estado', async () => {
  const store = makeFakePending();
  const outbox = createAppOutbox({ ...store, uid: 'usuario-1' });
  await outbox.save(fakeEntry());
  let entries = await outbox.load();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].idempotencyKey, 'post-1');
  assert.equal(entries[0].state, 'pending');
  await outbox.save(fakeEntry({ state: 'failed', attempts: 5, lastError: 'sin-conexion' }));
  entries = await outbox.load();
  assert.equal(entries.length, 1); // Put por id: no duplica el trabajo.
  assert.equal(entries[0].state, 'failed');
  assert.equal(entries[0].attempts, 5);
  assert.equal(entries[0].lastError, 'sin-conexion');
});

test('outbox: load NO devuelve trabajos de la app ni de otro usuario', async () => {
  const store = makeFakePending();
  await store.pendingSave(appJob()); // Trabajo de la app, sin marca.
  await store.pendingSave(appJob({ id: 'otro', uid: 'usuario-2', [REEL_QUEUE_MARK]: true }));
  const outbox = createAppOutbox({ ...store, uid: 'usuario-1' });
  await outbox.save(fakeEntry());
  const entries = await outbox.load();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].idempotencyKey, 'post-1');
});

test('outbox: save sobre un trabajo existente no destruye sus archivos', async () => {
  const store = makeFakePending();
  const existing = appJob({ id: 'post-1', [REEL_QUEUE_MARK]: true, queueState: 'uploading' });
  await store.pendingSave(existing);
  const outbox = createAppOutbox({ ...store, uid: 'usuario-1' });
  await outbox.save(fakeEntry({ state: 'uploaded', path: 'usuario-1/post-1-uuid.mp4' }));
  const job = await store.pendingGet('post-1');
  assert.equal(job.files.length, 1);
  assert.equal(job.files[0].name, 'reel-1.mp4');
  assert.equal(job.transfers[0].path, 'usuario-1/post-app-uuid.mp4'); // Conservado.
  assert.equal(job.row.content, 'De la app'); // La fila original se conserva.
  assert.equal(job.queueState, 'uploaded');
});

test('outbox: remove borra solo ese trabajo', async () => {
  const store = makeFakePending();
  const outbox = createAppOutbox({ ...store, uid: 'usuario-1' });
  await outbox.save(fakeEntry());
  await outbox.save(fakeEntry({ idempotencyKey: 'post-2', postId: 'post-2' }));
  await store.pendingSave(appJob());
  await outbox.remove('post-1');
  assert.equal(await store.pendingGet('post-1'), null);
  assert.ok(await store.pendingGet('post-2'));
  assert.ok(await store.pendingGet('post-app')); // El de la app sigue.
  assert.equal((await outbox.load()).length, 1);
});

test('outbox: attachFile guarda el File en el primer save y resolveFile lo recupera', async () => {
  const store = makeFakePending();
  const file = fakeFile();
  const outbox = createAppOutbox({ ...store, uid: 'usuario-1', attachFile: async () => file });
  await outbox.save(fakeEntry());
  const job = await store.pendingGet('post-1');
  assert.equal(job.files.length, 1);
  assert.equal(job.files[0], file);
  const resolveFile = createAppResolveFile({ pendingGet: store.pendingGet });
  assert.equal(await resolveFile(fakeEntry()), file);
  // Sin trabajo o sin archivo: null (la cola lo trata como no disponible).
  assert.equal(await resolveFile(fakeEntry({ idempotencyKey: 'no-existe' })), null);
  const outbox2 = createAppOutbox({ ...store, uid: 'usuario-1' }); // Sin attachFile.
  await outbox2.save(fakeEntry({ idempotencyKey: 'post-3', postId: 'post-3' }));
  assert.equal(await resolveFile(fakeEntry({ idempotencyKey: 'post-3', postId: 'post-3' })), null);
});
