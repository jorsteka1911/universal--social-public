// Pruebas del ERROR 011 (paquete gyste-fix-polls-r105).
// El r104 guardaba la recuperación de encuestas en UNA sola clave
// por usuario (gyste-pending-story104:<uid>) y el onsubmit la
// BORRABA al empezar cualquier publicación: si una encuesta estaba
// pendiente de confirmación y el usuario publicaba otra historia,
// la recuperación de la primera se perdía.
// Se comprueba el texto del parche y se simula la política de
// almacenamiento antigua y la nueva con un localStorage falso.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const patch = readFileSync(new URL("../gyste-polls-r105.patch", import.meta.url), "utf8");
const added = patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).join("\n");
const removed = patch.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---")).join("\n");

test("011 estructural: desaparece el borrado general al empezar a publicar", () => {
  assert.ok(removed.includes('try{localStorage.removeItem("gyste-pending-story104:"+uid);}catch{}'),
    "el parche debe eliminar la línea que borraba el registro al inicio del onsubmit");
  assert.ok(!added.includes('removeItem("gyste-pending-story104:"'),
    "no debe quedar ningún borrado de la clave única antigua");
});

test("011 estructural: la clave pendiente pasa a ser por usuario E historia", () => {
  assert.ok(added.includes('const pendKey105="gyste-pending-story105:"+uid+":"+id;'),
    "la clave de guardado incluye el id de la historia");
  assert.ok(added.includes('const prefix105="gyste-pending-story105:"+uid+":";'),
    "la recuperación usa el prefijo por usuario");
});

test("011 estructural: la recuperación recorre TODAS las entradas del usuario", () => {
  assert.ok(added.includes("async function gysteRecoverPendingPoll105(uid)"));
  assert.ok(added.includes("localStorage.key(i105)"), "enumera las claves del navegador");
  assert.ok(added.includes("k105.startsWith(prefix105)"), "filtra por el prefijo del usuario");
  assert.ok(added.includes("key105!==prefix105+pend105.id)continue;"),
    "una entrada cuya clave no coincide con su id se ignora, no se borra");
  assert.ok(removed.includes("async function gysteRecoverPendingPoll104(uid)"),
    "la función antigua de una sola entrada desaparece");
});

test("011 alcance: el parche no toca la publicación de Reels ni de fotografías", () => {
  assert.ok(!/reel/i.test(patch), "ninguna línea del parche menciona Reels");
  assert.ok(!added.includes("processPending"), "no se toca la bandeja de publicaciones");
  assert.ok(!removed.includes("STORY_BUCKET).upload"), "no se toca la subida de medios de historias");
});

// ---------- Simulación de la política de almacenamiento ----------
function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    keys: () => [...m.keys()],
  };
}
// Política r104: una clave por usuario; al empezar a publicar se borra.
const oldStore = {
  startPublish(s, uid) { s.removeItem("gyste-pending-story104:" + uid); },
  save(s, uid, rec) { s.setItem("gyste-pending-story104:" + uid, JSON.stringify(rec)); },
  pending(s, uid) { const r = s.getItem("gyste-pending-story104:" + uid); return r ? [JSON.parse(r)] : []; },
};
// Política r105: una entrada por (usuario, historia); publicar no borra nada ajeno.
const newStore = {
  startPublish(_s, _uid) { /* no se borra ninguna entrada */ },
  save(s, uid, rec) { s.setItem("gyste-pending-story105:" + uid + ":" + rec.id, JSON.stringify(rec)); },
  pending(s, uid) {
    return s.keys().filter((k) => k.startsWith("gyste-pending-story105:" + uid + ":"))
      .map((k) => JSON.parse(s.getItem(k)));
  },
  confirm(s, uid, id) { s.removeItem("gyste-pending-story105:" + uid + ":" + id); },
};

const recA = { id: "historia-A", question: "¿A?", attempts: 0 };
const recB = { id: "historia-B", question: "¿B?", attempts: 0 };

test("011 simulación: REPRODUCE la pérdida — publicar otra historia borra la recuperación de la primera (r104)", () => {
  const s = fakeStorage();
  oldStore.save(s, "u1", recA);            // A queda pendiente de confirmación
  oldStore.startPublish(s, "u1");          // el usuario publica B: el onsubmit borra la clave
  oldStore.save(s, "u1", recB);            // y guarda la suya en la misma clave
  assert.deepEqual(oldStore.pending(s, "u1").map((r) => r.id), ["historia-B"],
    "la entrada de A ha desaparecido: su encuesta ya no se puede recuperar");
});

test("011 simulación: con la política nueva, las dos entradas coexisten", () => {
  const s = fakeStorage();
  newStore.save(s, "u1", recA);
  newStore.startPublish(s, "u1");
  newStore.save(s, "u1", recB);
  assert.deepEqual(newStore.pending(s, "u1").map((r) => r.id).sort(), ["historia-A", "historia-B"]);
});

test("011 simulación: confirmar una entrada no toca las demás ni las de otro usuario", () => {
  const s = fakeStorage();
  newStore.save(s, "u1", recA);
  newStore.save(s, "u1", recB);
  newStore.save(s, "u2", recA);
  newStore.confirm(s, "u1", "historia-A");
  assert.deepEqual(newStore.pending(s, "u1").map((r) => r.id), ["historia-B"]);
  assert.deepEqual(newStore.pending(s, "u2").map((r) => r.id), ["historia-A"], "la de otro usuario queda intacta");
});
