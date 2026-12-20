import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ageFrom, errorText, missingFunction, isoToday } from "../gyste-fecha-nacimiento-v01.mjs";

const now = new Date(2026, 11, 20, 12);
test("edad: cumplidos, día imposible, futuro, antes de 1900", () => {
  assert.equal(ageFrom("2008-12-20", now), 18);
  assert.equal(ageFrom("2008-12-21", now), 17);
  assert.equal(ageFrom("1990-02-31", now), null);
  assert.equal(ageFrom("2027-01-01", now), null);
  assert.equal(ageFrom("1899-12-31", now), null);
  assert.equal(ageFrom("20-1-1", now), null);
  assert.equal(ageFrom(null, now), null);
  assert.equal(isoToday(now), "2026-12-20");
});
test("mensajes claros para cada respuesta del servidor", () => {
  assert.match(errorText({ message: "GYSTE_MENOR: x" }), /18 años/);
  assert.match(errorText({ message: "GYSTE_IDENTIFICACION_ANTIGUA: x" }), /contraseña/);
  assert.match(errorText({ message: "GYSTE_CORRECCION_RECIENTE" }), /30 días/);
  assert.match(errorText({ message: "otra cosa" }), /más tarde/);
  assert.ok(missingFunction({ code: "PGRST202" }));
  assert.ok(!missingFunction({ code: "P0001", message: "GYSTE_MENOR" }));
});
test("index envía la fecha al registrarse y explica que es privada", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /options:\{data:\{display_name:name,birth_date:document\.getElementById\("signup-birth"\)\.value\}\}/);
  assert.ok(!html.includes("No guardamos tu fecha de nacimiento"));
  assert.match(html, /Guardamos tu fecha de forma privada/);
  assert.match(html, /id="gyste-fecha-open"/);
  assert.match(html, /gyste-fecha-nacimiento-v01\.mjs\?v=r182/);
  assert.match(html, /database error saving new user/);
});
test("el SQL no borra nada fuera de su propia reversión y protege la tabla", () => {
  const sql = readFileSync(new URL("../supabase/propuestas/20261220_fecha_nacimiento_privada.sql", import.meta.url), "utf8");
  const code = sql.split("\n").filter(l => !l.trim().startsWith("--")).join("\n").toLowerCase();
  for (const bad of ["drop ", "truncate", "delete from"]) assert.ok(!code.includes(bad), bad);
  assert.match(code, /revoke all on gyste_private\.birth_dates from public, anon, authenticated/);
  assert.match(code, /on delete cascade/);
  const priv = readFileSync(new URL("../privacidad.html", import.meta.url), "utf8");
  assert.match(priv, /17\. Fecha de nacimiento/);
});
