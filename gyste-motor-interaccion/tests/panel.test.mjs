import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fijarInterruptorGeneral,
  accionPersonajeMotor,
  fijarLimites,
  consultarRegistro,
  resumenMotor,
  planRetiradaMotor,
  CODIGO_SALVAGUARDA,
} from "../modulos/gyste-motor-panel-v01.mjs";
import { semilla, USUARIO_REAL } from "./fixtures.mjs";

const perfilesDemo = semilla.perfiles.map((p) => ({ ...p, activo: true }));
const POESIA = perfilesDemo.find((p) => p.tema === "poesia" && p.tipo === "personal")
  || perfilesDemo.find((p) => p.tema === "poesia");

test("panel: interruptor general conmuta la config sin mutarla", () => {
  const cfg = { motorActivo: false, limites: {} };
  const on = fijarInterruptorGeneral(cfg, true);
  assert.equal(on.motorActivo, true);
  assert.equal(cfg.motorActivo, false);
  assert.equal(fijarInterruptorGeneral(on, false).motorActivo, false);
});

test("panel: salvaguarda — no puede tocar perfiles reales", () => {
  const real = { id: USUARIO_REAL, is_demo: false, tipo: "personal" };
  assert.throws(
    () => accionPersonajeMotor([real], {}, USUARIO_REAL, true),
    (e) => e.code === CODIGO_SALVAGUARDA);
  assert.throws(
    () => accionPersonajeMotor(perfilesDemo, {}, "id-inexistente", true),
    (e) => e.code === CODIGO_SALVAGUARDA);
});

test("panel: activación individual de un personaje demo", () => {
  const op = accionPersonajeMotor(perfilesDemo, {}, POESIA.id, true);
  assert.equal(op.operacion, "activar_en_motor");
  const sinCambio = accionPersonajeMotor(
    perfilesDemo, { [POESIA.id]: { activo: true } }, POESIA.id, true);
  assert.equal(sinCambio.operacion, "sin_cambio");
});

test("panel: límites validados (claves conocidas, enteros >= 0)", () => {
  const cfg = { limites: { maxRespuestasPorUsuarioHora: 10 } };
  const nueva = fijarLimites(cfg, { maxRespuestasPorUsuarioHora: 3 });
  assert.equal(nueva.limites.maxRespuestasPorUsuarioHora, 3);
  assert.throws(() => fijarLimites(cfg, { limiteInventado: 1 }), /desconocido/);
  assert.throws(() => fijarLimites(cfg, { maxRespuestasPorUsuarioHora: -1 }), /entero/);
});

test("panel: consulta del registro con filtros y solo-errores", () => {
  const registro = [
    { ts: 1, personajeId: "a", accion: "responder", origen: "jordaykat", motivo: null },
    { ts: 2, personajeId: "a", accion: "responder", origen: "fallback_determinista", motivo: "modelo_no_disponible" },
    { ts: 3, personajeId: "b", accion: "ninguna", origen: null, motivo: "bloqueo" },
  ];
  assert.equal(consultarRegistro(registro, {}).length, 3);
  assert.equal(consultarRegistro(registro, { personajeId: "a" }).length, 2);
  assert.equal(consultarRegistro(registro, { origen: "jordaykat" }).length, 1);
  assert.equal(consultarRegistro(registro, { soloErrores: true }).length, 2);
});

test("panel: resumen con estadísticas reales/virtuales SIEMPRE separadas", () => {
  const { actividadMotor, estadisticas } = resumenMotor({
    registro: [
      { accion: "responder", origen: "jordaykat" },
      { accion: "responder", origen: "fallback_determinista" },
      { accion: "publicar", origen: "fallback_determinista" },
      { accion: "ninguna", motivo: "bloqueo" },
    ],
    perfiles: [...perfilesDemo, { id: USUARIO_REAL, is_demo: false }],
    publicaciones: [
      { author_id: POESIA.id, is_demo: true },
      { author_id: USUARIO_REAL, is_demo: false },
    ],
    comentarios: [{ author_id: USUARIO_REAL, is_demo: false }],
    likes: [], seguidores: [],
  });
  assert.equal(actividadMotor.respuestas, 2);
  assert.equal(actividadMotor.porOrigen.jordaykat, 1);
  assert.equal(actividadMotor.porOrigen.fallback_determinista, 2);
  assert.equal(actividadMotor.motivosSinAccion.bloqueo, 1);
  assert.equal(estadisticas.demo.usuarios, 100);
  assert.equal(estadisticas.reales.usuarios, 1);
  assert.equal(estadisticas.demo.publicaciones, 1);
  assert.equal(estadisticas.reales.publicaciones, 1);
  assert.equal(estadisticas.reales.comentarios, 1);
  assert.equal(estadisticas.demo.comentarios, 0);
});

test("panel: retirada gradual delega en la Semilla (1 a 1, reversible, oficiales a salvo)", () => {
  const { plan, fichas } = planRetiradaMotor(25, perfilesDemo, {});
  // 88 personales − 25 reales = 63 activos → se retiran 25.
  assert.equal(plan.desactivar.length, 25);
  assert.equal(fichas.aRetirar.length, 25);
  const oficiales = new Set(perfilesDemo.filter((p) => p.tipo === "oficial").map((p) => p.id));
  for (const id of fichas.aRetirar) assert.ok(!oficiales.has(id), "ningún oficial se retira");
  for (const id of fichas.aRetirar) {
    assert.equal(fichas.personajesTrasPlan[id].retirado, true);
    assert.equal(fichas.personajesTrasPlan[id].activo, false);
  }
  // Reversible: con 0 reales, el plan reactivaría a los retirados.
  const tras = perfilesDemo.map((p) => ({
    ...p, activo: !fichas.aRetirar.includes(p.id),
  }));
  const vuelta = planRetiradaMotor(0, tras, {});
  assert.equal(vuelta.plan.reactivar.length, 25);
});
