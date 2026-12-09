// Pruebas del módulo gyste-story-polls-v02.mjs (paquete r104).
// Cubren el módulo de Muse: funciones puras y, con un cliente db
// SIMULADO, la idempotencia de createPoll y la lectura de resultados
// desde la vista agregada. No tocan Supabase ni código de GYSTE.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validatePoll, createPoll, votePoll, tallyVotes, tallyCounts, pollResults, pollHTML } from "../gyste-story-polls-v02.mjs";

test("validatePoll: casos de la v01 se mantienen", () => {
  assert.equal(validatePoll({ question: "¿Sí o no?", options: ["Sí", "No"] }), null);
  assert.match(validatePoll({ question: " ", options: ["Sí", "No"] }), /vacía/);
  assert.match(validatePoll({ question: "¿?", options: ["Sí"] }), /al menos 2/);
  assert.match(validatePoll({ question: "¿?", options: ["a", "b", "c", "d", "e"] }), /como mucho 4/);
  assert.match(validatePoll({ question: "¿?", options: ["Sí", ""] }), /necesitan texto/);
  assert.match(validatePoll({ question: "¿?", options: ["Sí", "sí"] }), /repetirse/);
});

test("tallyCounts: suma la vista agregada e ignora filas imposibles", () => {
  const r = tallyCounts(["A", "B", "C"], [
    { option_index: 0, votes: 3 },
    { option_index: 1, votes: 1 },
    { option_index: 7, votes: 10 },   // fuera de rango: se ignora
    { option_index: 2, votes: 0 },    // cero: no suma
    { option_index: -1, votes: 5 },   // negativo: se ignora
  ]);
  assert.equal(r.total, 4);
  assert.deepEqual(r.options.map((o) => o.votes), [3, 1, 0]);
  assert.deepEqual(r.options.map((o) => o.pct), [75, 25, 0]);
});

test("tallyVotes (compatibilidad v01) sigue funcionando", () => {
  const r = tallyVotes(["A", "B"], [{ option_index: 1 }, { option_index: 1 }, { option_index: 0 }]);
  assert.equal(r.total, 3);
  assert.deepEqual(r.options.map((o) => o.votes), [1, 2]);
});

// db simulado con las cadenas exactas que usa el módulo.
function fakeDb({ insertResult, existingPoll, poll, counts }) {
  return {
    from(table) {
      if (table === "gyste_story_polls") {
        return {
          insert: () => ({ select: () => ({ single: async () => insertResult }) }),
          select: () => ({
            eq: () => ({
              limit: async () => ({ data: existingPoll ? [existingPoll] : [], error: null }),
              single: async () => ({ data: poll || null, error: poll ? null : { code: "PGRST116" } }),
            }),
          }),
        };
      }
      if (table === "gyste_story_poll_counts") {
        return { select: () => ({ eq: async () => ({ data: counts || [], error: null }) }) };
      }
      if (table === "gyste_story_poll_votes") {
        return { upsert: async () => ({ error: null }) };
      }
      throw new Error("tabla inesperada: " + table);
    },
  };
}

test("createPoll: éxito normal", async () => {
  const db = fakeDb({ insertResult: { data: { id: "p1" }, error: null } });
  const r = await createPoll(db, { storyId: "s1", question: "¿A o B?", options: ["A", "B"] });
  assert.deepEqual(r, { ok: true, pollId: "p1" });
});

test("createPoll: idempotente ante UNIQUE story_id (23505) — devuelve la existente", async () => {
  const db = fakeDb({
    insertResult: { data: null, error: { code: "23505" } },
    existingPoll: { id: "p-previa" },
  });
  const r = await createPoll(db, { storyId: "s1", question: "¿A o B?", options: ["A", "B"] });
  assert.equal(r.ok, true);
  assert.equal(r.pollId, "p-previa");
  assert.equal(r.existing, true);
});

test("createPoll: otro error de servidor no se maquilla", async () => {
  const db = fakeDb({ insertResult: { data: null, error: { code: "42501" } } });
  const r = await createPoll(db, { storyId: "s1", question: "¿A o B?", options: ["A", "B"] });
  assert.equal(r.ok, false);
});

test("pollResults: lee los conteos de la vista, no los votos", async () => {
  const db = fakeDb({
    poll: { id: "p1", question: "¿A o B?", options: ["A", "B"] },
    counts: [{ option_index: 0, votes: 2 }, { option_index: 1, votes: 6 }],
  });
  const r = await pollResults(db, "p1");
  assert.equal(r.ok, true);
  assert.equal(r.total, 8);
  assert.deepEqual(r.options.map((o) => o.pct), [25, 75]);
});

test("votePoll: opción inválida se rechaza en el cliente; válida pasa por upsert", async () => {
  const db = fakeDb({});
  assert.equal((await votePoll(db, { pollId: "p1", optionIndex: -1 })).ok, false);
  assert.equal((await votePoll(db, { pollId: "p1", optionIndex: 1.5 })).ok, false);
  assert.equal((await votePoll(db, { pollId: "p1", optionIndex: 1 })).ok, true);
});

test("pollHTML: escapa la pregunta y marca el voto propio", () => {
  const html = pollHTML({ id: "p1", question: "¿<b>A</b> o B?", options: ["A", "B"], votes: [{ option_index: 0 }] }, 0);
  assert.ok(!html.includes("<b>A</b>"));
  assert.ok(html.includes("gyste-poll-option voted"));
  assert.ok(html.includes("1 votos"));
});
