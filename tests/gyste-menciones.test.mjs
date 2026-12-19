import test from "node:test";
import assert from "node:assert/strict";
import { mentionQueryAt, applyMention, rankMentionCandidates } from "../gyste-menciones-v01.mjs";

test("detecta @ al escribir y no dentro de correos", () => {
  assert.deepEqual(mentionQueryAt("Hola @Ana", 9), { start: 5, query: "ana" });
  assert.deepEqual(mentionQueryAt("@", 1), { start: 0, query: "" });
  assert.equal(mentionQueryAt("correo jorge@gmail", 18), null);
  assert.equal(mentionQueryAt("Hola @ana ya", 12), null);
  assert.deepEqual(mentionQueryAt("Hola @ana ya", 9), { start: 5, query: "ana" });
});

test("inserta @usuario y deja el cursor detrás", () => {
  assert.deepEqual(applyMention("Mira @an qué bonito", 8, "ana_perez"), { text: "Mira @ana_perez  qué bonito", caret: 16 });
  assert.equal(applyMention("Mira @an", 8, "x"), null, "usuario demasiado corto");
  assert.equal(applyMention("Mira @an", 8, "<script>"), null, "rechaza caracteres raros");
});

test("ordena y limita sugerencias a 5, ignora perfiles sin usuario válido", () => {
  const gente = [
    { user_id: "1", username: "anabel", display_name: "Anabel Ruiz" },
    { user_id: "2", username: "kat_cuba", display_name: "Katherine Ana" },
    { user_id: "3", username: "", display_name: "Ana sin usuario" },
    { user_id: "4", username: "pepe", display_name: "Pepe" },
    { user_id: "5", username: "juana", display_name: "Juana" },
  ];
  const r = rankMentionCandidates(gente, "ana");
  assert.deepEqual(r.map((p) => p.user_id), ["1", "2", "5"]);
  assert.equal(rankMentionCandidates(Array.from({ length: 9 }, (_, i) => ({ user_id: String(i), username: "user" + i, display_name: "U" + i })), "").length, 5);
  assert.deepEqual(rankMentionCandidates(gente, "José"), []);
  assert.deepEqual(rankMentionCandidates([{ user_id: "9", username: "jose_m", display_name: "José María" }], "jose").map((p) => p.user_id), ["9"]);
});
