// gyste-reaction-picker-v01.test.mjs — Pruebas del desplegable de reacciones.
// Ejecutar: node --test gyste-reaction-picker-v01.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickerButtonHTML, pickerOptionsHTML, reactionPickerHTML, reactionCountsHTML, reactionDiversity, GYSTE_REACTIONS } from "./gyste-reaction-picker-v01.mjs";

test("el botón muestra un solo símbolo (la reacción actual)", () => {
  const html = pickerButtonHTML({ postId: "p1", photoPath: "u1/foto.jpg", current: "love" });
  assert.ok(html.includes("❤️"), html);
  assert.ok(html.includes('data-reaction-picker'), html);
  assert.ok(html.includes('data-post-id="p1"'), html);
  assert.ok(html.includes('data-photo-path="u1/foto.jpg"'), html);
  // Solo un símbolo visible en el botón (las opciones van aparte).
  assert.ok(!html.includes("😂"), html);
});

test("sin reacción previa muestra el pulgar por defecto", () => {
  const html = pickerButtonHTML({ postId: "p1" });
  assert.ok(html.includes("👍"), html);
});

test("las opciones muestran las 7 reacciones, ocultas por defecto", () => {
  const html = pickerOptionsHTML({ postId: "p1", photoPath: "u1/foto.jpg" });
  assert.ok(html.includes("hidden"), html);
  for (const r of GYSTE_REACTIONS) {
    assert.ok(html.includes(`data-reaction-option="${r.id}"`), r.id);
    assert.ok(html.includes(r.emoji), r.id);
  }
});

test("el conjunto botón + opciones lleva los mismos identificadores", () => {
  const html = reactionPickerHTML({ postId: "p9", photoPath: "u2/a.jpg", current: "haha" });
  assert.ok(html.includes("😂"), html);
  assert.ok(html.includes('data-post-id="p9"'), html);
  assert.equal((html.match(/data-post-id="p9"/g) || []).length, 8); // 1 botón + 7 opciones
});

test("el recuento muestra cada tipo y el total; la diversidad cuenta tipos", () => {
  const counts = { like: 3, love: 1, haha: 2 };
  const html = reactionCountsHTML(counts);
  assert.ok(html.includes("👍 3"), html);
  assert.ok(html.includes("❤️ 1"), html);
  assert.ok(html.includes("😂 2"), html);
  assert.ok(html.includes("6"), html); // total
  assert.equal(reactionDiversity(counts), 3);
  assert.equal(reactionDiversity({}), 0);
  assert.equal(reactionCountsHTML({}), "");
});
