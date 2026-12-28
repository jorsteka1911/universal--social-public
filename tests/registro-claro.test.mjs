import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const patio = readFileSync(new URL("../gyste-patio-v01.mjs", import.meta.url), "utf8");
test("r258: el registro no exige una invitación que nadie comprueba", () => {
  assert.doesNotMatch(html, /invitado al piloto|adultas invitadas/);
  assert.match(html, /id="signup-adult" required><span>Confirmo que tengo al menos 18 años\.<\/span>/);
});
test("r258: se conserva la comprobación de edad y de la casilla", () => {
  assert.match(html, /if\(age<18\)return say\(/);
  assert.match(html, /getElementById\("signup-adult"\)\?\.checked\)return say\(/);
});
test("r258: la invitación al Patio avisa de lo que verá quien reciba el enlace", () => {
  assert.match(patio, /podrá entrar y ver todo lo que ya habéis compartido, también si alguien lo reenvía/);
});
