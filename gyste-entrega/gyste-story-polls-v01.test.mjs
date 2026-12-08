// gyste-story-polls-v01.test.mjs — Pruebas de las encuestas en historias.
// Ejecutar: node --test gyste-story-polls-v01.test.mjs
// Solo prueba las partes puras (validación, recuento, HTML); las llamadas
// a Supabase (createPoll, votePoll, pollResults) las verifica ChatGPT en vivo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validatePoll, tallyVotes, pollHTML } from "./gyste-story-polls-v01.mjs";

test("validatePoll rechaza pregunta vacía, pocas o demasiadas opciones y repetidas", () => {
  assert.ok(validatePoll({ question: "", options: ["Sí", "No"] }));
  assert.ok(validatePoll({ question: "¿Te gusta?", options: ["Sí"] }));
  assert.ok(validatePoll({ question: "¿Te gusta?", options: ["a", "b", "c", "d", "e"] }));
  assert.ok(validatePoll({ question: "¿Te gusta?", options: ["Sí", "sí"] }));
  assert.equal(validatePoll({ question: "¿Te gusta?", options: ["Sí", "No"] }), null);
  assert.equal(validatePoll({ question: "¿Te gusta?", options: ["Sí", "No", "A veces"] }), null);
});

test("tallyVotes cuenta y calcula porcentajes; sin votos todo es 0%", () => {
  const r = tallyVotes(["Sí", "No"], [{ option_index: 0 }, { option_index: 0 }, { option_index: 1 }]);
  assert.equal(r.total, 3);
  assert.deepEqual(r.options[0], { text: "Sí", votes: 2, pct: 67 });
  assert.deepEqual(r.options[1], { text: "No", votes: 1, pct: 33 });
  const vacio = tallyVotes(["Sí", "No"], []);
  assert.equal(vacio.total, 0);
  assert.equal(vacio.options[0].pct, 0);
});

test("tallyVotes ignora votos fuera de rango", () => {
  const r = tallyVotes(["Sí", "No"], [{ option_index: 5 }, { option_index: -1 }, { option_index: 1 }]);
  assert.equal(r.total, 1);
  assert.equal(r.options[1].votes, 1);
});

test("pollHTML muestra pregunta, opciones, porcentajes y marca el voto propio", () => {
  const poll = { id: "poll1", question: "¿Te gusta GYSTE?", options: ["Sí", "No"], votes: [{ option_index: 0 }, { option_index: 0 }, { option_index: 1 }] };
  const html = pollHTML(poll, 0);
  assert.ok(html.includes("¿Te gusta GYSTE?"), html);
  assert.ok(html.includes('data-poll-vote="0"'), html);
  assert.ok(html.includes('data-poll-vote="1"'), html);
  assert.ok(html.includes("67%"), html);
  assert.ok(html.includes("3 votos"), html);
  assert.ok(html.includes("voted"), html); // la opción 0 está marcada
  assert.ok(!pollHTML(poll, null).includes("voted"), "sin voto no hay marca");
});

test("pollHTML escapa el HTML de la pregunta y las opciones", () => {
  const poll = { id: "p", question: "<script>alert(1)</script>", options: ["<b>Sí</b>", "No"], votes: [] };
  const html = pollHTML(poll);
  assert.ok(!html.includes("<script>"), html);
  assert.ok(html.includes("&lt;script&gt;"), html);
});
