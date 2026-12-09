// Pruebas del ERROR 010 (paquete gyste-fix-polls-r105).
// La política gyste_story_poll_votes_select_own de la v02 solo
// comprobaba la identidad (user_id = auth.uid()): el voto propio
// seguía consultable aunque la historia ya no estuviera disponible.
// Se comprueba: (a) la reproducción estructural en la v02, (b) la
// corrección en la v03, (c) el alcance quirúrgico — las demás
// políticas quedan textualmente idénticas entre v02 y v03 — y
// (d) una simulación lógica de la política antigua y la nueva.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const strip = (raw) => raw.split("\n").map((l) => {
  const i = l.indexOf("--");
  return i >= 0 ? l.slice(0, i) : l;
}).join("\n").toLowerCase();

const sql03 = strip(readFileSync(new URL("../gyste-story-polls-v03.sql", import.meta.url), "utf8"));
const sql02 = strip(readFileSync(new URL("../../gyste-fix-polls-r104/gyste-story-polls-v02.sql", import.meta.url), "utf8"));

function policyBlock(sql, name) {
  const i = sql.indexOf(`create policy "${name}"`);
  assert.ok(i >= 0, `no se encuentra la política ${name}`);
  return sql.slice(i, sql.indexOf(";", i) + 1);
}

test("010 reproducción: en la v02 la política solo comprobaba la identidad", () => {
  const block = policyBlock(sql02, "gyste_story_poll_votes_select_own");
  assert.ok(block.includes("using (user_id = auth.uid())"));
  assert.ok(!block.includes("gyste_story_visible"), "la v02 no miraba la visibilidad de la historia");
});

test("010 corrección: la v03 exige identidad Y historia visible", () => {
  const block = policyBlock(sql03, "gyste_story_poll_votes_select_own");
  assert.ok(block.includes("user_id = auth.uid()"), "se mantiene la identidad");
  assert.ok(block.includes("public.gyste_story_visible(p.story_id)"), "se añade la visibilidad de la historia");
  assert.ok(block.includes("p.id = poll_id"), "la visibilidad se evalúa sobre la encuesta del voto");
});

test("010 alcance quirúrgico: las demás políticas no cambian entre v02 y v03", () => {
  for (const name of [
    "gyste_story_polls_select_visible",
    "gyste_story_polls_insert_own_story",
    "gyste_story_poll_votes_insert_visible",
    "gyste_story_poll_votes_update_own_visible",
  ]) {
    assert.equal(policyBlock(sql03, name), policyBlock(sql02, name), `la política ${name} no debía cambiar`);
  }
});

// ---------- Simulación lógica de la política ----------
const oldPolicy = (vote, viewer, _storyVisible) => vote.user_id === viewer;
const newPolicy = (vote, viewer, storyVisible) => vote.user_id === viewer && storyVisible;

test("010 simulación: el voto propio de una historia ya no disponible", () => {
  const myVote = { user_id: "lector" };
  assert.equal(oldPolicy(myVote, "lector", false), true, "v02: consultable aunque la historia ya no esté (fallo)");
  assert.equal(newPolicy(myVote, "lector", false), false, "v03: deja de ser consultable");
  assert.equal(newPolicy(myVote, "lector", true), true, "v03: con la historia visible, se sigue leyendo");
  assert.equal(oldPolicy(myVote, "otro", true), false, "el voto ajeno nunca se lee (v02)");
  assert.equal(newPolicy(myVote, "otro", true), false, "el voto ajeno nunca se lee (v03)");
});
