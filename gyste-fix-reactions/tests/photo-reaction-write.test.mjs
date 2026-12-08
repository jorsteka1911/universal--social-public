// Prueba de regresión de reacciones individuales por foto (incidencia #8).
// Extrae photoReactionWrite de index.html y la prueba contra una base de datos
// simulada (sin Supabase, sin RLS y sin navegador). La lógica y el simulador
// proceden del trabajo de la rama qa/photo-reaction-permissions-20261206
// (commits 47df328 y 28a2e81, nunca consolidados en main), adaptados al estilo
// node:test del repositorio. El flujo en vivo (dos fotos, dos cuentas, quitar
// la reacción, recarga, lista de usuarios, duplicados, acceso privado y
// conexión interrumpida) debe verificarse según INSTRUCCIONES_CHATGPT.md.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");

function extractWrite() {
  const a = source.indexOf("function photoReactionWrite(");
  const b = source.indexOf("function loadPhotoReactionRows(", a);
  assert.ok(a >= 0 && b > a, "photoReactionWrite no está en index.html");
  return vm.runInNewContext("(" + source.slice(a, b).trim() + ")");
}

function mockDb() {
  const rows = new Map(), calls = [];
  let deny = false, miss = false;
  const key = (a, b, c) => JSON.stringify([a, b, c]);
  function builder(op, obj) {
    const f = {};
    const q = {
      eq(k, v) { f[k] = v; return q; },
      select() { return q; },
      async maybeSingle() {
        if (miss) return {data: null, error: null};
        const k = key(f.post_id, f.photo_path, f.user_id);
        if (!rows.has(k)) return {data: null, error: null};
        rows.set(k, obj.reaction_type);
        return {data: {reaction_type: obj.reaction_type}, error: null};
      },
      then(resolve) {
        rows.delete(key(f.post_id, f.photo_path, f.user_id));
        return Promise.resolve({error: null}).then(resolve);
      }
    };
    return q;
  }
  const db = {from(name) {
    if (name !== "photo_reactions") throw Error("table");
    return {
      async insert(row) {
        calls.push(["insert", row]);
        if (deny) return {error: {code: "42501"}};
        const k = key(row.post_id, row.photo_path, row.user_id);
        if (rows.has(k)) return {error: {code: "23505"}};
        rows.set(k, row.reaction_type);
        return {error: null};
      },
      update(obj) { calls.push(["update", obj]); return builder("update", obj); },
      delete() { calls.push(["delete"]); return builder("delete"); }
    };
  }};
  return {db, rows, calls, key, setDeny(v) { deny = v; }, setMiss(v) { miss = v; }};
}

test("la versión del parche es r89", () => {
  assert.match(source, /content="2026-12-08-photo-reactions-r89"/);
});

test("cada foto tiene su barra de reacciones con identidad estable", () => {
  assert.match(source, /photoReactionHTML\(p\.id,m\.path\)/);
  assert.match(source, /data-photo-post=.*data-photo-path=/);
  assert.match(source, /album&&m\.path\?photoReactionHTML/);
});

test("la escritura es por foto y por usuario, sin duplicados", async () => {
  const write = extractWrite();
  const {db, rows, calls, key} = mockDb();
  await write(db, "p", "a", "u", "like", null);
  assert.equal(rows.get(key("p", "a", "u")), "like");
  await write(db, "p", "a", "u", "love", "like");
  assert.equal(JSON.stringify(calls.at(-1)), JSON.stringify(["update", {reaction_type: "love"}]));
  await write(db, "p", "a", "u", "love", null);
  assert.equal(rows.size, 1, "reacción duplicada");
  await write(db, "p", "b", "u", "haha", null);
  assert.equal(rows.get(key("p", "a", "u")), "love", "la foto A cambió al reaccionar a B");
  assert.equal(rows.get(key("p", "b", "u")), "haha");
  await write(db, "p", "a", "v", "like", null);
  assert.equal(rows.size, 3, "otro usuario debe tener su propia reacción");
});

test("quitar la reacción elimina solo la fila propia", async () => {
  const write = extractWrite();
  const {db, rows, key} = mockDb();
  await write(db, "p", "a", "u", "love", null);
  await write(db, "p", "a", "v", "like", null);
  await write(db, "p", "a", "u", "love", "love");
  assert.equal(rows.has(key("p", "a", "u")), false);
  assert.equal(rows.size, 1);
});

test("un fallo de permiso no tiene vía alternativa silenciosa", async () => {
  const write = extractWrite();
  const {db, calls, setDeny} = mockDb();
  setDeny(true);
  const before = calls.length;
  await assert.rejects(write(db, "p", "a", "u", "love", null), (e) => e.code === "42501");
  assert.equal(calls.length, before + 1, "tras denegar no debe reintentarse de otra forma");
  setDeny(false);
});

test("una actualización sin confirmar se rechaza", async () => {
  const write = extractWrite();
  const {db, setMiss} = mockDb();
  // Corrección 2026-12-08: el test original no sembraba la reacción previa.
  // Con mine="haha" el usuario ya reaccionó, así que la fila debe existir
  // antes de probar la vía de actualización; sin ella el insert tenía éxito
  // y el test fallaba aunque el parche estuviera bien aplicado.
  await write(db, "p", "b", "u", "haha", null);
  setMiss(true);
  await assert.rejects(write(db, "p", "b", "u", "love", "haha"));
  setMiss(false);
});

test("dos escrituras simultáneas no duplican la fila", async () => {
  const write = extractWrite();
  const {db, rows, key} = mockDb();
  await Promise.all([
    write(db, "p", "c", "u", "like", null),
    write(db, "p", "c", "u", "like", null)
  ]);
  assert.equal(rows.get(key("p", "c", "u")), "like");
  assert.equal(rows.size, 1);
});

test("las vistas montadas de la misma foto comparten bloqueo y refresco", () => {
  assert.match(source, /photoReactionLocks=new Set\(\),photoReactionViews=new WeakMap\(\)/);
  assert.match(source, /related\(\)\.map\(v=>v\.refresh\(\)\)/);
  assert.match(source, /const ticket=\+\+epoch;const \{data,error\}=await query\(\);if\(error\)throw error;if\(!active\(\)\|\|ticket!==epoch\)return;/);
  assert.doesNotMatch(source, /upsert\(\{post_id:id,photo_path:path,user_id:uid,reaction_type:kind\},\{onConflict:"post_id,photo_path,user_id"\}\)/);
});
