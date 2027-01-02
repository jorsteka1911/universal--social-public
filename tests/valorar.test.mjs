// r192 · Valorar GYSTE con estrellas, sin cambios en la base de datos.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
test("estrellas 1–5 en Opiniones, guardadas en el mensaje privado de siempre", () => {
  assert.match(html, /⭐ ¿Cuántas estrellas le das a GYSTE\?/);
  assert.match(html, /data-star="\$\{n\}"/);
  assert.match(html, /"Mi valoración: "\+"★"\.repeat\(n\)\+"☆"\.repeat\(5-n\)/);
  assert.match(html, /from\("gyste_feedback"\)\.insert\(\{user_id:uid,category,body\}\)/, "misma tabla y columnas");
  assert.match(html, /\.gyste-star\{min-width:48px;min-height:48px/, "botones grandes para el dedo");
  assert.match(html, /<meta name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}-/);
});
