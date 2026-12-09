import { test } from "node:test";
import assert from "node:assert/strict";
import {
  construirPersonalidad,
  construirTodasLasPersonalidades,
  detectarIdioma,
  claveConversacion,
  crearMemoria,
  registrarTurno,
  obtenerTurnos,
} from "../modulos/gyste-motor-personalidad-v01.mjs";
import { semilla, personalidades } from "./fixtures.mjs";

test("personalidad: los 100 perfiles de la semilla producen personalidad completa", () => {
  assert.equal(personalidades.length, 100);
  for (const p of personalidades) {
    assert.ok(p.profile_id, "profile_id");
    assert.ok(p.tema && p.tema_nombre, "tema");
    assert.ok(Array.isArray(p.intereses) && p.intereses.length > 0, "intereses");
    assert.ok(p.voz.tono && p.voz.longitud, "voz");
    assert.ok(p.voz.expresiones.length > 0, "expresiones");
    assert.equal(p.is_demo, true);
  }
  const ids = new Set(personalidades.map((p) => p.profile_id));
  assert.equal(ids.size, 100);
});

test("personalidad: la voz textual varía entre temas distintos", () => {
  const poesia = personalidades.find((p) => p.tema === "poesia");
  const deportes = personalidades.find((p) => p.tema === "deportes");
  assert.notEqual(poesia.voz.tono, deportes.voz.tono);
  assert.notDeepEqual(poesia.voz.expresiones, deportes.voz.expresiones);
  // Los 12 temas de la semilla tienen voz definida y completa.
  const temas = new Set(personalidades.map((p) => p.tema));
  assert.equal(temas.size, 12);
});

test("personalidad: salvaguarda — un perfil real no obtiene personalidad", () => {
  assert.throws(
    () => construirPersonalidad({ id: "x", tema: "poesia", is_demo: false }),
    /SALVAGUARDA/);
  assert.throws(() => construirTodasLasPersonalidades({}), /semilla inválida/);
});

test("personalidad: la bio pública NO lleva rótulo visible (ajuste de Jorge)", () => {
  for (const p of personalidades) {
    assert.equal(p.bio_publica, p.biografia);
    assert.ok(!/personaje virtual|cuenta de demostración/i.test(p.bio_publica),
      "la bio no debe llevar marca visible: " + p.username);
  }
});

test("idioma: detección básica es/en, español por defecto", () => {
  assert.equal(detectarIdioma("Hola, ¿cómo estás? Me gusta mucho"), "es");
  assert.equal(detectarIdioma("Hello, how are you? I love this"), "en");
  assert.equal(detectarIdioma(""), "es");
  assert.equal(detectarIdioma("xyz qqq"), "es");
});

test("memoria: dos conversaciones del mismo personaje no se contaminan", () => {
  const p = personalidades[0];
  const claveA = claveConversacion(p.profile_id, "usuario-A", "hilo-1");
  const claveB = claveConversacion(p.profile_id, "usuario-B", "hilo-1");
  let m = crearMemoria();
  m = registrarTurno(m, claveA, { rol: "usuario", texto: "secreto de A", ts: 1 });
  m = registrarTurno(m, claveB, { rol: "usuario", texto: "tema de B", ts: 2 });
  const turnosA = obtenerTurnos(m, claveA);
  const turnosB = obtenerTurnos(m, claveB);
  assert.equal(turnosA.length, 1);
  assert.equal(turnosA[0].texto, "secreto de A");
  assert.equal(turnosB.length, 1);
  assert.equal(turnosB[0].texto, "tema de B");
});

test("memoria: respeta el tope de turnos y de caracteres", () => {
  const clave = claveConversacion("p", "u", "h");
  let m = crearMemoria();
  for (let i = 0; i < 20; i++) {
    m = registrarTurno(m, clave, { rol: "usuario", texto: "turno " + i, ts: i },
      { maxTurnos: 5, maxCaracteres: 4000 });
  }
  const turnos = obtenerTurnos(m, clave);
  assert.equal(turnos.length, 5);
  assert.equal(turnos[0].texto, "turno 15"); // quedan los más recientes

  let m2 = crearMemoria();
  for (let i = 0; i < 6; i++) {
    m2 = registrarTurno(m2, clave, { rol: "usuario", texto: "x".repeat(300), ts: i },
      { maxTurnos: 50, maxCaracteres: 700 });
  }
  const total = obtenerTurnos(m2, clave)
    .reduce((n, t) => n + t.texto.length, 0);
  assert.ok(total <= 700, "caracteres dentro del tope: " + total);
});
