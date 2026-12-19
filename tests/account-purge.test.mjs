import test from "node:test";
import assert from "node:assert/strict";
import { ownFiles, purgeOne, purgeDue, PURGE_LIMIT } from "../supabase/functions/gyste-account-purge/purge-core.js";

const U = "a0000000-0000-4000-8000-00000000000a";
const O = "b0000000-0000-4000-8000-00000000000b";

function mockAdmin({ files = [], fail = {}, due = [{ user_id: U, requested_at: "2026-11-19T00:00:00Z" }] } = {}) {
  const log = { removed: [], deleted: [], rpc: [] };
  return {
    log,
    rpc: async (name, args) => {
      log.rpc.push(name);
      if (fail[name]) return { data: null, error: { message: "x" } };
      if (name === "gyste_purge_due_v1") return { data: due, error: null };
      if (name === "gyste_purge_objects_v1") return { data: files, error: null };
      if (name === "gyste_purge_prepare_v1") return { data: { messages_sent_deleted: 1 }, error: null };
      return { data: null, error: null };
    },
    storage: { from: (b) => ({ remove: async (names) => { if (fail.remove) return { error: { message: "x" } }; log.removed.push(...names.map((n) => b + "/" + n)); return { error: null }; } }) },
    auth: { admin: { deleteUser: async (id) => { if (fail.deleteUser) return { error: { message: "x" } }; log.deleted.push(id); return { error: null }; } } },
  };
}

test("solo se borran archivos dentro de la carpeta de la propia cuenta", () => {
  const m = ownFiles(U, [
    { bucket_id: "gyste-media", name: `${U}/foto.jpg` },
    { bucket_id: "gyste-media", name: `${O}/foto.jpg` },
    { bucket_id: "gyste-media", name: `${U}/../${O}/x.jpg` },
    { bucket_id: "gyste-chat-media", name: `${U}x/falso.jpg` },
  ]);
  assert.deepEqual([...m.entries()], [["gyste-media", [`${U}/foto.jpg`]]]);
});

test("purga completa: archivos propios en lotes de 100, usuario y registro", async () => {
  const files = Array.from({ length: 150 }, (_, i) => ({ bucket_id: "gyste-media", name: `${U}/f${i}.jpg` })).concat({ bucket_id: "gyste-media", name: `${O}/ajeno.jpg` });
  const a = mockAdmin({ files });
  const s = await purgeOne(a, { user_id: U });
  assert.equal(s.archivos, 150);
  assert.equal(s.usuario_eliminado, true);
  assert.ok(!a.log.removed.some((n) => n.includes(O)));
  assert.deepEqual(a.log.deleted, [U]);
  assert.ok(a.log.rpc.includes("gyste_purge_log_v1"));
});

test("si falla el borrado de archivos NO se elimina el usuario (se puede reintentar)", async () => {
  const a = mockAdmin({ files: [{ bucket_id: "gyste-media", name: `${U}/f.jpg` }], fail: { remove: true } });
  const s = await purgeOne(a, { user_id: U });
  assert.equal(s.error, "borrar archivos");
  assert.deepEqual(a.log.deleted, []);
});

test("si la base rechaza preparar (fundador o no vencida) no se toca nada", async () => {
  const a = mockAdmin({ fail: { gyste_purge_prepare_v1: true } });
  const s = await purgeOne(a, { user_id: U });
  assert.equal(s.error, "preparar");
  assert.deepEqual(a.log.removed, []);
  assert.deepEqual(a.log.deleted, []);
});

test("interruptor apagado: solo informa, no borra", async () => {
  const a = mockAdmin({ files: [{ bucket_id: "gyste-media", name: `${U}/f.jpg` }] });
  const r = await purgeDue(a, { enabled: false, dryRun: false });
  assert.equal(r.body.prueba, true);
  assert.equal(r.body.pendientes, 1);
  assert.deepEqual(a.log.deleted, []);
  assert.deepEqual(a.log.removed, []);
});

test("máximo 20 cuentas por ejecución", async () => {
  const due = Array.from({ length: 30 }, (_, i) => ({ user_id: `a0000000-0000-4000-8000-${String(i).padStart(12, "0")}` }));
  const a = mockAdmin({ due });
  const r = await purgeDue(a, { enabled: true, dryRun: false });
  assert.equal(PURGE_LIMIT, 20);
  assert.equal(r.body.procesadas, 20);
});
