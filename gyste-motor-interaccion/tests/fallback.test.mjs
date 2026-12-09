import { test } from "node:test";
import assert from "node:assert/strict";
import {
  responderFallback,
  textoPublicacionFallback,
  esPreguntaNaturaleza,
  respuestaNaturaleza,
  ORIGEN_FALLBACK,
} from "../modulos/gyste-motor-fallback-v01.mjs";
import { personalidadDeTema } from "./fixtures.mjs";

test("fallback: una pregunta sobre el tema obtiene respuesta de ESE tema", () => {
  const poesia = personalidadDeTema("poesia");
  const r = responderFallback({
    personalidad: poesia,
    mensaje: "Me encantan los haikus, ¿qué tiene de especial esa forma?",
  });
  assert.equal(r.origen, ORIGEN_FALLBACK);
  assert.equal(r.clase, "tematica");
  assert.match(r.texto, /haiku|verso|poes/i);
  assert.ok(!/lesionarse|entrenamiento/i.test(r.texto),
    "no debe mezclar contenido de deportes");
});

test("fallback: temas distintos responden con repertorios distintos", () => {
  const ciencia = personalidadDeTema("ciencia");
  const r = responderFallback({
    personalidad: ciencia,
    mensaje: "Cuéntame algo de divulgación y de experimentos",
  });
  assert.equal(r.origen, ORIGEN_FALLBACK);
  assert.ok(r.texto.length > 20);
});

test("fallback: es determinista (misma entrada, misma salida)", () => {
  const humor = personalidadDeTema("humor");
  const entrada = { personalidad: humor, mensaje: "cuéntame algo de humor" };
  const a = responderFallback(entrada);
  const b = responderFallback(entrada);
  assert.equal(a.texto, b.texto);
});

test("fallback: saludo y gracias tienen clase propia", () => {
  const musica = personalidadDeTema("musica");
  assert.equal(responderFallback({ personalidad: musica, mensaje: "¡Hola!" }).clase, "saludo");
  assert.equal(responderFallback({ personalidad: musica, mensaje: "Muchas gracias" }).clase, "gracias");
});

test("fallback: responde en inglés si el usuario escribe en inglés", () => {
  const naturaleza = personalidadDeTema("naturaleza");
  const r = responderFallback({
    personalidad: naturaleza,
    mensaje: "Hello! I love this, thank you",
  });
  assert.match(r.texto, /Hello|Thank you|A pleasure/i);
});

test("fallback: la publicación temática sale del repertorio del tema", () => {
  const deportes = personalidadDeTema("deportes");
  const pub = textoPublicacionFallback({ personalidad: deportes, fechaClave: "2026-12-09" });
  assert.equal(pub.origen, ORIGEN_FALLBACK);
  assert.ok(pub.texto.length > 30);
  assert.ok(!/personaje virtual|demostración/i.test(pub.texto),
    "sin rótulos visibles en el texto publicado");
});

test("REGLA DURA: pregunta directa sobre su naturaleza → respuesta honesta (es)", () => {
  assert.equal(esPreguntaNaturaleza("¿Eres una persona real?"), true);
  assert.equal(esPreguntaNaturaleza("¿Eres un bot?"), true);
  assert.equal(esPreguntaNaturaleza("Me gusta la poesía"), false);
  const p = personalidadDeTema("poesia");
  const r = respuestaNaturaleza({ personalidad: p, idioma: "es" });
  assert.match(r.texto, /personaje de demostración de GYSTE/);
  assert.match(r.texto, /no soy una persona real/);
});

test("REGLA DURA: pregunta directa sobre su naturaleza → respuesta honesta (en)", () => {
  assert.equal(esPreguntaNaturaleza("Are you a real person?"), true);
  assert.equal(esPreguntaNaturaleza("Who are you?"), true);
  const p = personalidadDeTema("poesia");
  const r = respuestaNaturaleza({ personalidad: p, idioma: "en" });
  assert.match(r.texto, /GYSTE demo character/);
  assert.match(r.texto, /not a real person/);
});

test("fallback: la respuesta normal NO lleva firma ni rótulo de virtual", () => {
  const cultura = personalidadDeTema("cultura");
  const r = responderFallback({
    personalidad: cultura,
    mensaje: "¿Qué me cuentas de historia y de libros?",
  });
  assert.ok(!/personaje virtual|soy un personaje/i.test(r.texto),
    "las respuestas ordinarias no llevan marca visible");
});
