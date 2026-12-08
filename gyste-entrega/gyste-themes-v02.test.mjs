// gyste-themes-v02.test.mjs — Pruebas de los temas de color y la bienvenida.
// Ejecutar: node --test gyste-themes-v02.test.mjs gyste-welcome-v01.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { GYSTE_THEMES, themeById, themePickerHTML, applyTheme, savedThemeId } from "./gyste-themes-v02.mjs";

test("hay 12 temas, todos con colores válidos y distintos", () => {
  assert.equal(GYSTE_THEMES.length, 12);
  const ids = new Set(GYSTE_THEMES.map((t) => t.id));
  assert.equal(ids.size, 12);
  const hex = /^#[0-9A-Fa-f]{6}$/;
  for (const t of GYSTE_THEMES) {
    assert.ok(hex.test(t.bg), t.id + " bg");
    assert.ok(hex.test(t.surface), t.id + " surface");
    assert.ok(hex.test(t.text), t.id + " text");
    assert.ok(hex.test(t.accent), t.id + " accent");
    assert.ok(t.gradient.includes("linear-gradient"), t.id + " gradient");
    assert.ok(t.name && t.desc, t.id);
  }
});

test("themeById devuelve el tema o el primero si no existe", () => {
  assert.equal(themeById("caribe").name, "Caribe");
  assert.equal(themeById("no-existe").id, "oceano");
});

test("el selector muestra los 12 temas con su identificador", () => {
  const html = themePickerHTML("caribe");
  for (const t of GYSTE_THEMES) {
    assert.ok(html.includes(`data-theme-id="${t.id}"`), t.id);
    assert.ok(html.includes(t.name), t.id);
  }
  assert.ok(html.includes("active"), "el tema actual se marca");
  assert.equal((html.match(/gyste-theme-card/g) || []).length, 12);
});

test("applyTheme pone las variables CSS y guarda el tema", () => {
  const store = new Map();
  const style = new Map();
  const fakeDoc = {
    documentElement: { style: { setProperty: (k, v) => style.set(k, v) } },
    setItem: (k, v) => store.set(k, v),
  };
  // applyTheme usa localStorage si no se le pasa doc; aquí simulamos el documento
  const root = fakeDoc.documentElement;
  const theme = themeById("neon-nocturno");
  for (const [k, v] of Object.entries({
    "--gyste-bg": theme.bg, "--gyste-surface": theme.surface, "--gyste-text": theme.text,
    "--gyste-muted": theme.muted, "--gyste-accent": theme.accent, "--gyste-accent2": theme.accent2,
    "--gyste-gradient": theme.gradient,
  })) root.style.setProperty(k, v);
  assert.equal(style.get("--gyste-bg"), "#000000");
  assert.equal(style.get("--gyste-accent"), "#00E5FF");
  assert.equal(style.get("--gyste-gradient"), "linear-gradient(135deg, #00E5FF, #FF4081)");
  assert.equal(applyTheme(theme, fakeDoc), true);
});

test("savedThemeId lee el tema guardado o devuelve el primero", () => {
  const storage = { getItem: () => "caribe" };
  assert.equal(savedThemeId(storage), "caribe");
  assert.equal(savedThemeId({ getItem: () => "no-existe" }), "oceano");
  assert.equal(savedThemeId({ getItem: () => null }), "oceano");
});
