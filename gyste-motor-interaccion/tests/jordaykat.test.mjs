import { test } from "node:test";
import assert from "node:assert/strict";
import {
  crearAdaptadorJordaykat,
  generadorDesdeAdaptador,
  ORIGEN_JORDAYKAT,
} from "../modulos/gyste-motor-jordaykat-v01.mjs";
import { personalidadDeTema } from "./fixtures.mjs";

function fetchFalso(responder) {
  const llamadas = [];
  const impl = async (url, init) => {
    llamadas.push({ url, init });
    return responder(url, init);
  };
  impl.llamadas = llamadas;
  return impl;
}

test("jordaykat: contrato real — POST /ask con Bearer y campo question", async () => {
  const impl = fetchFalso(async () => ({
    ok: true, status: 200,
    json: async () => ({ ok: true, answer: "Respuesta del motor" }),
  }));
  const a = crearAdaptadorJordaykat({
    baseUrl: "https://ejemplo.vercel.app/", token: "tok", fetchImpl: impl,
  });
  const r = await a.preguntar("¿qué es la fascia?");
  assert.equal(r.ok, true);
  assert.equal(r.texto, "Respuesta del motor");
  assert.equal(r.origen, ORIGEN_JORDAYKAT);
  const { url, init } = impl.llamadas[0];
  assert.equal(url, "https://ejemplo.vercel.app/ask");
  assert.equal(init.headers.Authorization, "Bearer tok");
  assert.equal(JSON.parse(init.body).question, "¿qué es la fascia?");
});

test("jordaykat: sin configuración no llama a la red y falla tipado", async () => {
  const impl = fetchFalso(async () => { throw new Error("no debía llamarse"); });
  const a = crearAdaptadorJordaykat({ baseUrl: "", token: "", fetchImpl: impl });
  const r = await a.preguntar("hola");
  assert.deepEqual(r, { ok: false, tipo: "no_configurado" });
  assert.equal(impl.llamadas.length, 0);
});

test("jordaykat: error HTTP y respuesta sin answer son fallos tipados", async () => {
  const a500 = crearAdaptadorJordaykat({
    baseUrl: "https://x", token: "t",
    fetchImpl: fetchFalso(async () => ({ ok: false, status: 500, json: async () => ({}) })),
  });
  assert.deepEqual(await a500.preguntar("hola"), { ok: false, tipo: "http", estado: 500 });

  const aToken = crearAdaptadorJordaykat({
    baseUrl: "https://x", token: "t",
    fetchImpl: fetchFalso(async () => ({
      ok: true, status: 200,
      json: async () => ({ ok: false, reason: "token inválido o caducado" }),
    })),
  });
  const r = await aToken.preguntar("hola");
  assert.equal(r.ok, false);
  assert.equal(r.tipo, "respuesta_invalida");
});

test("jordaykat: timeout produce fallo tipado 'timeout'", async () => {
  const impl = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => {
      const e = new Error("abortado");
      e.name = "AbortError";
      reject(e);
    });
  });
  const a = crearAdaptadorJordaykat({
    baseUrl: "https://x", token: "t", timeoutMs: 10, fetchImpl: impl,
  });
  const r = await a.preguntar("hola");
  assert.equal(r.ok, false);
  assert.equal(r.tipo, "timeout");
});

test("jordaykat: el generador del núcleo nunca lanza ante un fallo", async () => {
  const a = crearAdaptadorJordaykat({
    baseUrl: "https://x", token: "t",
    fetchImpl: async () => { throw new Error("red caída"); },
  });
  const generar = generadorDesdeAdaptador(a);
  const r = await generar({
    personalidad: personalidadDeTema("ciencia"),
    mensaje: "hola", idioma: "es", contexto: [],
  });
  assert.equal(r.ok, false);
});
