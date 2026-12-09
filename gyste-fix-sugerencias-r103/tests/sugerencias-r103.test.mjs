// Pruebas del paquete r103 — «Personas que quizá conozcas».
//
// Cubren SOLO el código de este paquete (gyste-sugerencias-v01.mjs),
// con datos simulados y un cliente Supabase falso que imita la
// interfaz encadenable que usa la app (from/select/eq/in/limit).
// No ejecutan código del repositorio GYSTE ni tocan la base real:
// la verificación en vivo es el protocolo de INSTRUCCIONES_CHATGPT.md.

import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {computeSuggestions, loadSuggestions, mountGysteSuggestions, SUGGESTIONS_LIMIT} from "../gyste-sugerencias-v01.mjs";

// ---------- Utilidades ----------

// Cliente falso: tables = {tabla: [filas]}; failIf(tabla, ops) puede
// forzar un error (p. ej. RLS en la lectura inversa de bloqueos).
function fakeDb(tables, failIf = () => false) {
  return {
    from(table) {
      const ops = [];
      let limitN = null;
      const builder = {
        select() { return builder; },
        eq(col, val) { ops.push(["eq", col, val]); return builder; },
        in(col, vals) { ops.push(["in", col, vals]); return builder; },
        limit(n) { limitN = n; return builder; },
        then(onFulfilled, onRejected) {
          let result;
          if (failIf(table, ops)) {
            result = {data: null, error: {message: "denegado (simulado)", code: "42501"}};
          } else {
            let rows = [...(tables[table] || [])];
            for (const [method, col, val] of ops) {
              if (method === "eq") rows = rows.filter((r) => r[col] === val);
              if (method === "in") { const set = new Set(val); rows = rows.filter((r) => set.has(r[col])); }
            }
            if (limitN !== null) rows = rows.slice(0, limitN);
            result = {data: rows, error: null};
          }
          return Promise.resolve(result).then(onFulfilled, onRejected);
        },
      };
      return builder;
    },
  };
}

const ME = "me";
const rows = (...pairs) => pairs.map(([follower_id, followed_id]) => ({follower_id, followed_id}));

// ---------- computeSuggestions (lógica pura) ----------

test("ordena por número de conexiones comunes, de mayor a menor", () => {
  const out = computeSuggestions({
    uid: ME,
    followingIds: ["b", "c"],
    secondDegreeRows: rows(["b", "d"], ["b", "e"], ["c", "d"]),
    blockedIds: [],
  });
  assert.deepEqual(out.map((s) => s.user_id), ["d", "e"]);
  assert.equal(out[0].mutuals, 2);
  assert.equal(out[1].mutuals, 1);
  assert.deepEqual([...out[0].via].sort(), ["b", "c"]);
});

test("excluye a quien ya sigo", () => {
  const out = computeSuggestions({
    uid: ME,
    followingIds: ["b", "c"],
    secondDegreeRows: rows(["b", "c"], ["b", "d"]),
    blockedIds: [],
  });
  assert.deepEqual(out.map((s) => s.user_id), ["d"]);
});

test("excluye a uno mismo", () => {
  const out = computeSuggestions({
    uid: ME,
    followingIds: ["b"],
    secondDegreeRows: rows(["b", ME], ["b", "d"]),
    blockedIds: [],
  });
  assert.deepEqual(out.map((s) => s.user_id), ["d"]);
});

test("excluye bloqueados en ambos sentidos (la unión que pasa el cargador)", () => {
  const out = computeSuggestions({
    uid: ME,
    followingIds: ["b", "c"],
    secondDegreeRows: rows(["b", "d"], ["c", "d"], ["b", "e"], ["c", "e"], ["b", "f"], ["c", "f"]),
    blockedIds: ["d", "e"], // d: bloqueado por mí; e: me bloqueó a mí
  });
  assert.deepEqual(out.map((s) => s.user_id), ["f"]);
});

test("respeta el límite por defecto (10) y el límite pedido", () => {
  const secondDegreeRows = [];
  for (let i = 0; i < 15; i++) secondDegreeRows.push({follower_id: "b", followed_id: "u" + String(i).padStart(2, "0")});
  const all = computeSuggestions({uid: ME, followingIds: ["b"], secondDegreeRows, blockedIds: []});
  assert.equal(all.length, SUGGESTIONS_LIMIT);
  const three = computeSuggestions({uid: ME, followingIds: ["b"], secondDegreeRows, blockedIds: [], limit: 3});
  assert.equal(three.length, 3);
});

test("sin datos no inventa sugerencias: lista vacía honesta", () => {
  assert.deepEqual(computeSuggestions({uid: ME, followingIds: [], secondDegreeRows: [], blockedIds: []}), []);
  assert.deepEqual(computeSuggestions({uid: ME, followingIds: ["b"], secondDegreeRows: [], blockedIds: []}), []);
  // La gente que sigo solo se sigue entre sí o a mí: nada que sugerir.
  assert.deepEqual(
    computeSuggestions({uid: ME, followingIds: ["b", "c"], secondDegreeRows: rows(["b", "c"], ["c", "b"], ["b", ME]), blockedIds: []}),
    []
  );
});

test("las aristas duplicadas no inflan el conteo de conexiones", () => {
  const out = computeSuggestions({
    uid: ME,
    followingIds: ["b"],
    secondDegreeRows: rows(["b", "d"], ["b", "d"], ["b", "d"]),
    blockedIds: [],
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].mutuals, 1);
});

test("ignora aristas de personas a las que no sigo", () => {
  const out = computeSuggestions({
    uid: ME,
    followingIds: ["b"],
    secondDegreeRows: rows(["x", "d"], ["x", "e"], ["b", "e"]),
    blockedIds: [],
  });
  assert.deepEqual(out.map((s) => s.user_id), ["e"]);
});

test("el desempate es estable y determinista (por user_id)", () => {
  const input = {
    uid: ME,
    followingIds: ["b"],
    secondDegreeRows: rows(["b", "z"], ["b", "a"], ["b", "m"]),
    blockedIds: [],
  };
  const first = computeSuggestions(input).map((s) => s.user_id);
  const second = computeSuggestions(input).map((s) => s.user_id);
  assert.deepEqual(first, ["a", "m", "z"]);
  assert.deepEqual(first, second);
});

// ---------- loadSuggestions (cargador con cliente falso) ----------

const TABLES = {
  gyste_follows: rows(
    [ME, "b"], [ME, "c"], // a quién sigo
    ["b", "d"], ["c", "d"], ["b", "e"], // segundo grado
    ["b", ME], ["c", "b"] // ruido: a mí y entre ellos
  ),
  gyste_blocks: [],
  gyste_profiles: [
    {user_id: "d", display_name: "Dora", username: "dora", avatar_url: null, bio: ""},
    {user_id: "e", display_name: "Elena", username: "elena", avatar_url: null, bio: ""},
    {user_id: "b", display_name: "Brais", username: "brais", avatar_url: null, bio: ""},
    {user_id: "c", display_name: "Cora", username: "cora", avatar_url: null, bio: ""},
  ],
};

test("cargador: flujo completo devuelve perfiles en el orden de las sugerencias", async () => {
  const out = await loadSuggestions(fakeDb(TABLES), ME);
  assert.equal(out.followingCount, 2);
  assert.equal(out.receivedBlocksAvailable, true);
  assert.deepEqual(out.suggestions.map((s) => s.user_id), ["d", "e"]);
  assert.deepEqual(out.profiles.map((p) => p.user_id), ["d", "e"]);
});

test("cargador: si no sigo a nadie, no hay sugerencias ni segundo grado", async () => {
  const tables = {gyste_follows: rows(["b", "d"]), gyste_blocks: [], gyste_profiles: TABLES.gyste_profiles};
  const out = await loadSuggestions(fakeDb(tables), ME);
  assert.equal(out.followingCount, 0);
  assert.deepEqual(out.suggestions, []);
  assert.deepEqual(out.profiles, []);
});

test("cargador: excluye a mis bloqueados y degrada si RLS deniega los recibidos", async () => {
  const tables = {
    ...TABLES,
    gyste_blocks: [{blocker_id: ME, blocked_id: "e"}], // yo bloqueé a e
  };
  // La lectura inversa (blocked_id = yo) falla como haría un RLS que
  // solo deja leer los bloqueos propios.
  const failIf = (table, ops) => table === "gyste_blocks" && ops.some(([m, c]) => m === "eq" && c === "blocked_id");
  const out = await loadSuggestions(fakeDb(tables, failIf), ME);
  assert.equal(out.receivedBlocksAvailable, false);
  assert.deepEqual(out.profiles.map((p) => p.user_id), ["d"]); // e excluida por mi bloqueo
});

test("cargador: con los recibidos legibles, también excluye a quien me bloqueó", async () => {
  const tables = {
    ...TABLES,
    gyste_blocks: [{blocker_id: "e", blocked_id: ME}], // e me bloqueó a mí
  };
  const out = await loadSuggestions(fakeDb(tables), ME);
  assert.equal(out.receivedBlocksAvailable, true);
  assert.deepEqual(out.profiles.map((p) => p.user_id), ["d"]);
});

test("cargador: un error en la consulta principal se propaga (no se maquilla)", async () => {
  const failIf = (table) => table === "gyste_follows";
  await assert.rejects(() => loadSuggestions(fakeDb(TABLES, failIf), ME));
});

// ---------- mountGysteSuggestions (montaje con DOM simulado) ----------

test("montaje: pinta las tarjetas con el render de la app y enlaza una vez", async () => {
  const host = {innerHTML: ""};
  const status = {textContent: ""};
  let binds = 0;
  const out = await mountGysteSuggestions({
    db: fakeDb(TABLES),
    uid: ME,
    host,
    status,
    renderPeople: (list) => list.map((p) => `<article>${p.user_id}</article>`).join(""),
    bindPeople: () => { binds++; },
  });
  assert.equal(out.mounted, true);
  assert.equal(out.count, 2);
  assert.equal(binds, 1);
  assert.match(host.innerHTML, /<article>d<\/article><article>e<\/article>/);
  assert.match(status.textContent, /seguidas por gente/);
});

test("montaje: sin sugerencias deja el contenedor vacío y un mensaje honesto", async () => {
  const host = {innerHTML: "contenido previo"};
  const status = {textContent: ""};
  const out = await mountGysteSuggestions({
    db: fakeDb({gyste_follows: [], gyste_blocks: [], gyste_profiles: []}),
    uid: ME,
    host,
    status,
    renderPeople: () => "<article/>",
    bindPeople: () => { throw new Error("no debe enlazar sin tarjetas"); },
  });
  assert.equal(out.mounted, true);
  assert.equal(out.count, 0);
  assert.equal(host.innerHTML, "");
  assert.match(status.textContent, /Sigue a algunas personas/);
});

test("montaje: si la vista ya no es válida, no toca el DOM", async () => {
  const host = {innerHTML: "intacto"};
  const out = await mountGysteSuggestions({
    db: fakeDb(TABLES),
    uid: ME,
    host,
    status: null,
    valid: () => false,
    renderPeople: () => "<article/>",
    bindPeople: () => {},
  });
  assert.equal(out.mounted, false);
  assert.equal(host.innerHTML, "intacto");
});

// ---------- Parche r103 (comprobaciones estáticas del texto) ----------

test("parche: contiene los marcadores de r103 y no borra funciones existentes", async () => {
  const patch = await readFile(new URL("../gyste-sugerencias-r103.patch", import.meta.url), "utf8");
  assert.match(patch, /2026-12-09-sugerencias-r103/);
  assert.match(patch, /id="people-suggest"/);
  assert.match(patch, /id="suggest-status"/);
  assert.match(patch, /Personas que quizá conozcas/);
  assert.match(patch, /gyste-sugerencias-v01\.mjs/);
  assert.match(patch, /mountGysteSuggestions/);
  // El parche no elimina ninguna función existente de la vista:
  assert.ok(!patch.includes("-function peopleHTML"), "no debe borrar peopleHTML");
  assert.ok(!patch.includes("-function bindPeople"), "no debe borrar bindPeople");
  assert.ok(!patch.includes("-async function follow"), "no debe borrar follow");
  assert.ok(!patch.includes("-async function exploreView"), "no debe borrar exploreView");
});
