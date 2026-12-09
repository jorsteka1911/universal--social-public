import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Pruebas sobre los DATOS REALES de la semilla (datos/semilla.json),
// centradas en la corrección de fechas de las historias (2026-12-09):
// antes las 24 historias llevaban created_at/expires_at ABSOLUTOS
// calculados desde una FECHA_BASE fija (2026-12-08) y nacían ya
// caducadas cuando la semilla se cargaba días después. Ahora llevan
// marcas RELATIVAS (creada_hace_horas + duracion_horas) y quien las
// inserta calcula las fechas contra el instante de inserción.

const aqui = dirname(fileURLToPath(import.meta.url));
const datos = JSON.parse(
  readFileSync(join(aqui, "..", "datos", "semilla.json"), "utf8"));
const historias = datos.historias;

const HORA_MS = 3600_000;

// Simula la inserción de una historia en el instante T (ms epoch),
// tal como debe hacer el integrador según DISENO.md §6.
function fechasAlInsertar(h, T) {
  const created = T - h.creada_hace_horas * HORA_MS;
  const expires = created + h.duracion_horas * HORA_MS;
  return { created, expires };
}

test("hay 24 historias y todas son demo identificadas", () => {
  assert.equal(historias.length, 24);
  for (const h of historias) {
    assert.equal(h.is_demo, true, "historia sin is_demo: " + h.id);
  }
});

test("ninguna historia lleva fechas absolutas (el fallo antiguo)", () => {
  for (const h of historias) {
    assert.ok(!("created_at" in h),
      "created_at absoluto presente en " + h.id);
    assert.ok(!("expires_at" in h),
      "expires_at absoluto presente en " + h.id);
  }
});

test("todas llevan marcas relativas válidas y con vida al nacer", () => {
  for (const h of historias) {
    assert.ok(Number.isInteger(h.creada_hace_horas),
      "creada_hace_horas no entera en " + h.id);
    assert.ok(h.creada_hace_horas >= 1 && h.creada_hace_horas <= 20,
      "desfase fuera de 1..20 en " + h.id);
    assert.equal(h.duracion_horas, 24, "duración distinta de 24 en " + h.id);
    // Al insertar, la historia ya tiene edad pero aún le queda vida:
    assert.ok(h.creada_hace_horas < h.duracion_horas,
      "la historia nacería caducada en " + h.id);
  }
});

test("ninguna historia nace caducada en ningún instante de inserción", () => {
  // Instantes arbitrarios, incluido el día de la corrección y fechas
  // muy posteriores: con marcas relativas el resultado no depende de T.
  const instantes = [
    Date.parse("2026-12-09T15:00:00Z"),
    Date.parse("2027-03-01T08:30:00Z"),
    Date.parse("2030-01-01T00:00:00Z"),
  ];
  for (const T of instantes) {
    for (const h of historias) {
      const { created, expires } = fechasAlInsertar(h, T);
      assert.ok(created <= T, "historia del futuro en " + h.id);
      assert.ok(expires > T, "historia caducada al nacer en " + h.id);
      // Y nace dentro de su ventana de 24 h, repartida en las últimas horas:
      assert.ok(T - created <= 20 * HORA_MS,
        "historia más vieja de lo diseñado en " + h.id);
    }
  }
});
