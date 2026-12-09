// Pruebas del ERROR 013 (paquete gyste-fix-polls-r105).
// El RPC de la v02 hacía «select para ver si existe» y después
// insertaba: dos solicitudes simultáneas con el mismo id pasaban
// las dos la comprobación, y un reintento con datos DIFERENTES
// recibía un éxito aunque lo guardado fuera otra cosa.
// Se comprueba el texto del SQL y se simula la lógica de ambos RPC
// sobre una base de datos falsa, incluida la concurrencia.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const strip = (raw) => raw.split("\n").map((l) => {
  const i = l.indexOf("--");
  return i >= 0 ? l.slice(0, i) : l;
}).join("\n").toLowerCase();

const sql03 = strip(readFileSync(new URL("../gyste-story-polls-v03.sql", import.meta.url), "utf8"));
const sql02 = strip(readFileSync(new URL("../../gyste-fix-polls-r104/gyste-story-polls-v02.sql", import.meta.url), "utf8"));

function rpcBody(sql) {
  const i = sql.indexOf("create or replace function public.gyste_publish_story_with_poll(");
  assert.ok(i >= 0);
  return sql.slice(i, sql.indexOf("$$;", i));
}

test("013 reproducción estructural: la v02 comprobaba primero e insertaba después, sin comparar contenido", () => {
  const rpc = rpcBody(sql02);
  assert.ok(rpc.includes("select user_id into v_owner from public.gyste_stories where id = p_id"),
    "la v02 hacía select previo (ventana de carrera)");
  assert.ok(!rpc.includes("on conflict (id) do nothing"), "la v02 no insertaba la historia atómicamente");
  assert.ok(!rpc.includes("datos diferentes"), "la v02 no comparaba el contenido del reintento");
});

test("013 corrección estructural: inserciones atómicas y verificación de contenido", () => {
  const rpc = rpcBody(sql03);
  assert.ok(!rpc.includes("select user_id into v_owner"), "desaparece el select previo");
  assert.ok(rpc.includes("on conflict (id) do nothing"), "la historia se inserta con ON CONFLICT");
  assert.ok(rpc.includes("returning id into v_new"), "la detección de «ya existía» es por RETURNING");
  assert.ok(rpc.includes("on conflict (story_id) do nothing"), "la encuesta mantiene su inserción atómica");
  assert.ok(rpc.includes("ya existe con datos diferentes"), "error explícito si el id se reutiliza con otros datos");
  assert.ok(rpc.includes("ya tiene una encuesta diferente"), "error explícito si la encuesta guardada difiere");
  assert.ok(rpc.includes("v_story.content is distinct from"), "se compara el contenido de la historia");
  assert.ok(rpc.includes("v_poll_options is distinct from p_options"), "se comparan las opciones de la encuesta");
  assert.equal((rpc.match(/if not found then/g) || []).length, 2, "guardas de «existe pero no es visible» en historia y encuesta");
});

// ---------- Simulación de la lógica de ambos RPC ----------
function fakeDb() { return { stories: new Map(), polls: new Map() }; }
const req = (over = {}) => ({
  id: "s1", uid: "u1", content: "hola", audience: "members",
  media_path: "u1/s1.jpg", media_type: "image/jpeg",
  question: "¿A o B?", options: ["A", "B"], ...over,
});

// Lógica v02: select previo; si existe y es del autor, asegura la
// encuesta con los datos NUEVOS (on conflict: si ya hay encuesta se
// queda la vieja) y devuelve éxito sin comparar nada.
function oldRpc(db, r, bothCheckedFirst = false) {
  const existing = db.stories.get(r.id);
  if (existing && !bothCheckedFirst) {
    if (existing.user_id !== r.uid) throw new Error("otro usuario");
    if (!db.polls.has(r.id)) db.polls.set(r.id, { question: r.question, options: r.options });
    return "ok";
  }
  if (db.stories.has(r.id)) throw new Error("23505 duplicate key"); // la segunda inserción simultánea choca
  db.stories.set(r.id, { user_id: r.uid, content: r.content, audience: r.audience, media_path: r.media_path, media_type: r.media_type });
  if (!db.polls.has(r.id)) db.polls.set(r.id, { question: r.question, options: r.options });
  return "ok";
}

// Lógica v03: insert atómico; si ya existía, autor y contenido
// deben coincidir exactamente; si no, error explícito.
function newRpc(db, r) {
  let inserted = false;
  if (!db.stories.has(r.id)) {
    db.stories.set(r.id, { user_id: r.uid, content: r.content, audience: r.audience, media_path: r.media_path, media_type: r.media_type });
    inserted = true;
  }
  if (!inserted) {
    const s = db.stories.get(r.id);
    if (s.user_id !== r.uid) throw new Error("otro usuario");
    if (s.content !== r.content || s.audience !== r.audience || s.media_path !== r.media_path || s.media_type !== r.media_type) {
      throw new Error("datos diferentes");
    }
  }
  if (!db.polls.has(r.id)) {
    db.polls.set(r.id, { question: r.question, options: r.options });
  } else {
    const pl = db.polls.get(r.id);
    if (pl.question !== r.question || JSON.stringify(pl.options) !== JSON.stringify(r.options)) {
      throw new Error("encuesta diferente");
    }
  }
  return "ok";
}

test("013 simulación: reintento idéntico tras éxito — ambas versiones OK (sin regresión)", () => {
  for (const rpc of [oldRpc, newRpc]) {
    const db = fakeDb();
    assert.equal(rpc(db, req()), "ok");
    assert.equal(rpc(db, req()), "ok");
    assert.equal(db.stories.size, 1);
    assert.equal(db.polls.size, 1);
  }
});

test("013 simulación: REPRODUCE la confirmación incorrecta — mismo id, otra pregunta (v02) / error (v03)", () => {
  const dbOld = fakeDb();
  oldRpc(dbOld, req());
  assert.equal(oldRpc(dbOld, req({ question: "¿C o D?", options: ["C", "D"] })), "ok",
    "la v02 devuelve éxito...");
  assert.equal(dbOld.polls.get("s1").question, "¿A o B?",
    "...pero lo guardado sigue siendo la pregunta original: confirmación incorrecta");
  const dbNew = fakeDb();
  newRpc(dbNew, req());
  assert.throws(() => newRpc(dbNew, req({ question: "¿C o D?", options: ["C", "D"] })), /encuesta diferente/);
});

test("013 simulación: mismo id con otro contenido de historia — error en la v03", () => {
  const db = fakeDb();
  newRpc(db, req());
  assert.throws(() => newRpc(db, req({ content: "otro texto" })), /datos diferentes/);
  assert.throws(() => newRpc(db, req({ uid: "u2" })), /otro usuario/);
});

test("013 simulación: dos solicitudes simultáneas con el mismo id y los mismos datos", () => {
  const dbOld = fakeDb();
  oldRpc(dbOld, req());
  // Ambas pasaron el select antes de insertar (interleaving real):
  assert.throws(() => oldRpc(dbOld, req(), true), /23505/,
    "la v02: la segunda choca con la clave primaria y el reintento falla");
  const dbNew = fakeDb();
  assert.equal(newRpc(dbNew, req()), "ok");
  assert.equal(newRpc(dbNew, req()), "ok", "la v03: la segunda verifica y confirma sin error");
  assert.equal(dbNew.stories.size, 1);
});
