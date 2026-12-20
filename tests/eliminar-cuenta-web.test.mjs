import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const r = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
test("r205: página pública para Google Play con pasos, 28 días, contacto y lo que se conserva", () => {
  const h = r("eliminar-cuenta.html");
  assert.match(h, /<html lang="es">/);
  assert.match(h, /Mi perfil<\/b> y baja hasta <b>⚠️ Eliminar mi cuenta/);
  assert.match(h, /28 días para arrepentirte/);
  assert.match(h, /mailto:gyste\.soporte@gmail\.com/);
  assert.match(h, /Usuario eliminado/);
  assert.ok(!/noindex/.test(h), "Google debe poder ver la página");
  assert.ok(!/<script/i.test(h), "página estática, sin código");
});
test("r205: privacidad y condiciones ya no dicen que la eliminación no existe", () => {
  for (const f of ["privacidad.html", "condiciones.html"]) {
    const h = r(f);
    assert.match(h, /\/eliminar-cuenta\.html/, f);
    assert.ok(!/eliminación integral de cuentas (aún no está disponible|está pendiente)/.test(h), f);
  }
});
