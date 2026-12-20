// r193 · Ahorro de datos: los vídeos de Historias no se precargan con el ahorro activado.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
test("Historias: preload none con ahorro de datos, metadata sin él", () => {
  const i = html.indexOf("async function storiesView(){"); assert.ok(i > 0);
  const body = html.slice(i, html.indexOf("\nasync function ", i + 10));
  assert.match(body, /preload="\$\{gysteDataSaver\(\)\?"none":"metadata"\}"/);
  assert.ok(!/<video class="media" controls playsinline preload="metadata"/.test(body), "ninguna precarga fija");
});
