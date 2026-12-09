import { test } from "node:test";
import assert from "node:assert/strict";
import {
  crearCola,
  claveIdempotencia,
  encolar,
  tomarSiguiente,
  marcarHecho,
  marcarFallo,
  resumenCola,
} from "../modulos/gyste-motor-cola-v01.mjs";

const EVENTO = { tipo: "comentario", id: "evt-1", personajeId: "per-1" };

test("cola: la clave de idempotencia se deriva del evento", () => {
  assert.equal(claveIdempotencia(EVENTO), "comentario:evt-1:per-1");
  assert.throws(() => claveIdempotencia({ tipo: "x" }), /incompleto/);
});

test("cola: el mismo evento encolado dos veces produce UN trabajo", () => {
  let r = encolar(crearCola(), EVENTO, 1000);
  assert.equal(r.duplicado, false);
  r = encolar(r.cola, EVENTO, 2000);
  assert.equal(r.duplicado, true);
  assert.equal(resumenCola(r.cola).total, 1);
  // Un evento distinto sí crea otro trabajo.
  r = encolar(r.cola, { ...EVENTO, id: "evt-2" }, 3000);
  assert.equal(r.duplicado, false);
  assert.equal(resumenCola(r.cola).total, 2);
});

test("cola: ciclo de vida hecho", () => {
  let { cola } = encolar(crearCola(), EVENTO, 0);
  const toma = tomarSiguiente(cola, 0);
  assert.equal(toma.trabajo.estado, "en_curso");
  cola = marcarHecho(toma.cola, toma.trabajo.clave, 10);
  assert.equal(cola.trabajos[toma.trabajo.clave].estado, "hecho");
  assert.equal(tomarSiguiente(cola, 20).trabajo, null);
});

test("cola: reintentos acotados con espera creciente y descarte a muerto", () => {
  let { cola, trabajo } = encolar(crearCola(), EVENTO, 0);
  const clave = trabajo.clave;
  const esperas = [];
  let ahora = 0;
  for (let i = 0; i < 4; i++) {
    const toma = tomarSiguiente(cola, ahora);
    assert.ok(toma.trabajo, "hay trabajo listo en el intento " + i);
    cola = marcarFallo(toma.cola, clave, new Error("fallo " + i), ahora);
    const t = cola.trabajos[clave];
    if (t.estado === "pendiente") {
      esperas.push(t.proximoIntentoEn - ahora);
      ahora = t.proximoIntentoEn;
    }
  }
  assert.deepEqual(esperas, [30_000, 60_000, 120_000]); // creciente
  assert.equal(cola.trabajos[clave].estado, "muerto");
  assert.equal(cola.trabajos[clave].intentos, 4);
  assert.match(cola.trabajos[clave].ultimoError, /fallo 3/);
  assert.equal(resumenCola(cola).muerto, 1);
});
