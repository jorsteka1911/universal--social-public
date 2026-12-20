import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("r202: la pantalla de entrada anuncia la beta abierta sin cambiar el título", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<h1>Gyste<\/h1>\n<p class="gyste-beta-open"><span class="gyste-beta-badge">BETA ABIERTA<\/span> Regístrate gratis\./);
  assert.match(html, /\.gyste-beta-badge\{/);
  assert.equal((html.match(/BETA ABIERTA/g) || []).length, 1);
});
