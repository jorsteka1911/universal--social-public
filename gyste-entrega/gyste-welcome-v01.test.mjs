// gyste-welcome-v01.test.mjs — Pruebas de la pantalla de bienvenida.
// Ejecutar: node --test gyste-welcome-v01.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { welcomeHTML, welcomeSteps, welcomeHighlights } from "./gyste-welcome-v01.mjs";

test("la bienvenida saluda por el nombre y muestra los 4 pasos", () => {
  const html = welcomeHTML({ displayName: "María" });
  assert.ok(html.includes("María"), html);
  assert.ok(html.includes("¡Bienvenido a GYSTE"), html);
  assert.equal(welcomeSteps().length, 4);
  for (const s of welcomeSteps()) {
    assert.ok(html.includes(s.title), s.title);
  }
  assert.ok(html.includes("data-welcome-start"), "botón para empezar");
});

test("la bienvenida sin nombre también funciona y no se rompe", () => {
  const html = welcomeHTML({});
  assert.ok(html.includes("¡Bienvenido a GYSTE!"), html);
  assert.ok(!html.includes("undefined"), html);
});

test("los destacados muestran lo mejor de GYSTE (Reels, mensajes, reacciones, color)", () => {
  const highlights = welcomeHighlights();
  assert.equal(highlights.length, 4);
  const titles = highlights.map((h) => h.title).join(" ");
  assert.ok(titles.includes("Reels"), titles);
  assert.ok(titles.includes("Mensajes"), titles);
  assert.ok(titles.includes("Reacciones"), titles);
  assert.ok(titles.includes("color"), titles);
  const html = welcomeHTML({ displayName: "Luis" });
  for (const h of highlights) assert.ok(html.includes(h.title), h.title);
});

test("la bienvenida escapa el HTML del nombre", () => {
  const html = welcomeHTML({ displayName: "<script>alert(1)</script>" });
  assert.ok(!html.includes("<script>"), html);
  assert.ok(html.includes("&lt;script&gt;"), html);
});
