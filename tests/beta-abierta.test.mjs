import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("r202: la pantalla de entrada anuncia la beta abierta sin cambiar el título", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<h1>Gyste<\/h1>\n<p class="gyste-beta-open"><span class="gyste-beta-badge">BETA ABIERTA<\/span> Regístrate gratis\./);
  assert.match(html, /\.gyste-beta-badge\{/);
  assert.equal((html.match(/BETA ABIERTA/g) || []).length, 1);
});
test("r203: aviso para el mundo en 7 idiomas, plegado y con dirección correcta para el árabe", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const box = html.match(/<details class="gyste-world-lang">[\s\S]*?<\/details>/)[0];
  for (const l of ["en", "fr", "pt", "ar", "zh", "hi", "sw"]) assert.match(box, new RegExp(`<li lang="${l}"`));
  assert.match(box, /<li lang="ar" dir="rtl">/);
  assert.ok(!/notranslate|translate="no"/.test(html), "el traductor del navegador no debe bloquearse");
});
