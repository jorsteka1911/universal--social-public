import { test } from "node:test";
import assert from "node:assert/strict";
import {
  objetivoPersonalesActivos,
  planSustitucion,
  aplicarPlan,
  CODIGO_SALVAGUARDA,
} from "../modulos/gyste-semilla-sustitucion-v01.mjs";

// Fixture: 88 personales demo (actividad 1..88) + 12 oficiales demo.
function fixture() {
  const perfiles = [];
  for (let i = 0; i < 12; i++) {
    perfiles.push({
      id: "oficial-" + i, is_demo: true, tipo: "oficial",
      activo: true, actividad: 1, // los oficiales, poco activos a propósito
    });
  }
  for (let i = 0; i < 88; i++) {
    perfiles.push({
      id: "personal-" + i, is_demo: true, tipo: "personal",
      activo: true, actividad: i + 1,
    });
  }
  return perfiles;
}

const personalesActivos = (ps) =>
  ps.filter((p) => p.tipo === "personal" && p.activo).length;
const oficialesActivos = (ps) =>
  ps.filter((p) => p.tipo === "oficial" && p.activo).length;

test("objetivo 1:1 con topes", () => {
  assert.equal(objetivoPersonalesActivos(0, 88), 88);
  assert.equal(objetivoPersonalesActivos(25, 88), 63);
  assert.equal(objetivoPersonalesActivos(50, 88), 38);
  assert.equal(objetivoPersonalesActivos(75, 88), 13);
  assert.equal(objetivoPersonalesActivos(100, 88), 0);
  assert.equal(objetivoPersonalesActivos(140, 88), 0);
});

test("umbrales 0/25/50/75/100 aplicados en cadena", () => {
  let perfiles = fixture();
  let plan = planSustitucion({ realesActivos: 0, perfiles });
  assert.equal(plan.desactivar.length, 0);
  assert.equal(plan.reactivar.length, 0);

  plan = planSustitucion({ realesActivos: 25, perfiles });
  assert.equal(plan.desactivar.length, 25);
  // Se desactivan los MENOS activos primero (actividad 1..25)
  assert.deepEqual(
    new Set(plan.desactivar),
    new Set(Array.from({ length: 25 }, (_, i) => "personal-" + i)));
  perfiles = aplicarPlan(perfiles, plan);
  assert.equal(personalesActivos(perfiles), 63);
  assert.equal(oficialesActivos(perfiles), 12);

  plan = planSustitucion({ realesActivos: 50, perfiles });
  assert.equal(plan.desactivar.length, 25);
  perfiles = aplicarPlan(perfiles, plan);
  assert.equal(personalesActivos(perfiles), 38);

  plan = planSustitucion({ realesActivos: 75, perfiles });
  assert.equal(plan.desactivar.length, 25);
  perfiles = aplicarPlan(perfiles, plan);
  assert.equal(personalesActivos(perfiles), 13);

  plan = planSustitucion({ realesActivos: 100, perfiles });
  assert.equal(plan.desactivar.length, 13);
  perfiles = aplicarPlan(perfiles, plan);
  assert.equal(personalesActivos(perfiles), 0);
  assert.equal(oficialesActivos(perfiles), 12); // oficiales intactos

  // Más reales de los previstos: nada más que retirar, sin errores
  plan = planSustitucion({ realesActivos: 130, perfiles });
  assert.equal(plan.desactivar.length, 0);
});

test("los oficiales nunca aparecen en ningún plan", () => {
  let perfiles = fixture();
  for (const reales of [10, 40, 88, 100, 500]) {
    const plan = planSustitucion({ realesActivos: reales, perfiles });
    for (const id of [...plan.desactivar, ...plan.reactivar]) {
      assert.ok(id.startsWith("personal-"), "id no personal en el plan: " + id);
    }
    perfiles = aplicarPlan(perfiles, plan);
  }
  assert.equal(oficialesActivos(perfiles), 12);
});

test("reversibilidad: si los reales bajan, los demo vuelven", () => {
  let perfiles = fixture();
  perfiles = aplicarPlan(perfiles,
    planSustitucion({ realesActivos: 100, perfiles }));
  assert.equal(personalesActivos(perfiles), 0);
  const plan = planSustitucion({ realesActivos: 10, perfiles });
  assert.equal(plan.reactivar.length, 78); // objetivo 88-10
  // Vuelven primero los más activos
  assert.ok(plan.reactivar.includes("personal-87"));
  assert.ok(!plan.reactivar.includes("personal-0"));
  perfiles = aplicarPlan(perfiles, plan);
  assert.equal(personalesActivos(perfiles), 78);
  // Y el ciclo puede repetirse sin pérdida de perfiles
  perfiles = aplicarPlan(perfiles,
    planSustitucion({ realesActivos: 100, perfiles }));
  assert.equal(perfiles.length, 100);
  assert.equal(personalesActivos(perfiles), 0);
});

test("salvaguarda: una fila no demo en la entrada aborta el cálculo", () => {
  const perfiles = fixture();
  perfiles.push({ id: "real-1", is_demo: false, tipo: "personal", activo: true });
  assert.throws(
    () => planSustitucion({ realesActivos: 10, perfiles }),
    (e) => e.code === CODIGO_SALVAGUARDA);
});

test("salvaguarda: aplicarPlan rechaza tocar reales, oficiales o ids falsos", () => {
  const perfiles = fixture();
  assert.throws(
    () => aplicarPlan(perfiles, { desactivar: ["oficial-0"], reactivar: [] }),
    (e) => e.code === CODIGO_SALVAGUARDA);
  assert.throws(
    () => aplicarPlan(perfiles, { desactivar: ["no-existe"], reactivar: [] }),
    (e) => e.code === CODIGO_SALVAGUARDA);
  const conReal = [...perfiles,
    { id: "real-9", is_demo: false, tipo: "personal", activo: true }];
  assert.throws(
    () => aplicarPlan(conReal, { desactivar: ["real-9"], reactivar: [] }),
    (e) => e.code === CODIGO_SALVAGUARDA);
});

test("entradas inválidas de realesActivos", () => {
  const perfiles = fixture();
  for (const malo of [-1, 2.5, "25", NaN, undefined]) {
    assert.throws(() => planSustitucion({ realesActivos: malo, perfiles }));
  }
});

test("el módulo no muta sus entradas", () => {
  const perfiles = fixture();
  const antes = JSON.stringify(perfiles);
  const plan = planSustitucion({ realesActivos: 60, perfiles });
  aplicarPlan(perfiles, plan);
  assert.equal(JSON.stringify(perfiles), antes);
});
