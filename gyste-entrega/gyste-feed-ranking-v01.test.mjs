// gyste-feed-ranking-v01.test.mjs — Pruebas del ranking «Para ti» (módulo aparte).
// Ejecutar: node --test gyste-feed-ranking-v01.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { scorePost, rankFeed } from "./gyste-feed-ranking-v01.mjs";

const now = Date.now();
const hour = 3600000;
const base = (over) => ({
  id: "p1", authorId: "u2", createdAt: new Date(now - 2 * hour).toISOString(),
  views: 10, completions: 5, shares: 0, saves: 0, reactions: 2, reactionTypes: 1, comments: 0,
  ...over,
});
const me = { id: "yo", following: ["u1"] };

test("un gran contenido de un desconocido supera a uno flojo de un seguido", () => {
  const bueno = base({ id: "bueno", authorId: "desconocido", completions: 10, shares: 5, saves: 4, reactions: 20, reactionTypes: 5, comments: 8 });
  const flojo = base({ id: "flojo", authorId: "u1", completions: 1, shares: 0, saves: 0, reactions: 1, reactionTypes: 1, comments: 0 });
  const orden = rankFeed([flojo, bueno], me).map((p) => p.id);
  assert.equal(orden[0], "bueno");
  assert.ok(scorePost(bueno, me) > scorePost(flojo, me));
});

test("los guardados y compartidos pesan más que los likes (reacciones)", () => {
  const conGuardados = base({ saves: 5, shares: 5, reactions: 0, reactionTypes: 0 });
  const soloLikes = base({ saves: 0, shares: 0, reactions: 10, reactionTypes: 1 });
  assert.ok(scorePost(conGuardados, me) > scorePost(soloLikes, me));
});

test("la diversidad de reacciones suma (5 tipos rinden más que 1)", () => {
  const variado = base({ reactions: 10, reactionTypes: 5 });
  const unico = base({ reactions: 10, reactionTypes: 1 });
  assert.ok(scorePost(variado, me) > scorePost(unico, me));
});

test("lo reciente supera a lo viejo con las mismas señales", () => {
  const nuevo = base({ id: "nuevo", createdAt: new Date(now - hour).toISOString() });
  const viejo = base({ id: "viejo", createdAt: new Date(now - 10 * 24 * hour).toISOString() });
  assert.ok(scorePost(nuevo, me) > scorePost(viejo, me));
  assert.equal(rankFeed([viejo, nuevo], me)[0].id, "nuevo");
});

test("sin señales no se rompe y el orden es estable", () => {
  const vacio = base({ views: 0, completions: 0, reactions: 0, reactionTypes: 0 });
  assert.equal(typeof scorePost(vacio, me), "number");
  assert.deepEqual(rankFeed([], me), []);
});
