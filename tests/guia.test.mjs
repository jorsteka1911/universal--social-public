// r190 · Guía GYSTE: contenido, memoria local de consejos y conexión con index.html.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as G from "../gyste-guia-v01.mjs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), m }; };

test("cada tarjeta explica qué es, para qué sirve y dónde está, y lleva a un sitio real", () => {
  assert.ok(G.GUIDES.length >= 8);
  const ids = new Set();
  for (const g of G.GUIDES) {
    assert.ok(!ids.has(g.id), "id repetido " + g.id); ids.add(g.id);
    for (const k of ["icon", "title", "what", "why", "where"]) assert.ok(String(g[k] || "").trim().length >= (k === "icon" ? 1 : 2), g.id + "." + k);
    assert.ok(g.go && (g.go.filter === "circle" || g.go.caretas === true || html.includes('tab==="' + g.go.tab + '"')), g.id + ": destino que existe");
  }
  // Solo funciones ya publicadas en main (El Patio aún no está aplicado).
  assert.ok(!ids.has("patio"));
});

test("consejo según la pantalla: el mismo mapa en el módulo y en index.html", () => {
  const map = { messages: "mensajes", stories: "historias", appearance: "ahorro", explore: "personas", safety: "seguridad" };
  for (const [tab, id] of Object.entries(map)) { assert.equal(G.tipFor(tab, "all"), id); assert.ok(G.guide(id)); assert.ok(html.includes(tab + ':"' + id + '"'), tab); }
  assert.equal(G.tipFor("feed", "circle"), "circulo");
  assert.equal(G.tipFor("feed", "all"), null);
  assert.equal(G.tipFor("help", "all"), null);
});

test("consejos: se muestran hasta 3 veces, «Entendido» los cierra, se pueden apagar y reiniciar", () => {
  const s = mem(), uid = "u1";
  assert.equal(G.shouldTip(G.readState(s, uid), "mensajes"), true);
  for (let i = 0; i < G.MAX_SHOWS; i++) G.countShow(s, uid, "mensajes");
  assert.equal(G.shouldTip(G.readState(s, uid), "mensajes"), false, "deja de salir solo");
  G.dismiss(s, uid, "historias");
  assert.equal(G.shouldTip(G.readState(s, uid), "historias"), false);
  assert.equal(G.shouldTip(G.readState(s, uid), "ahorro"), true);
  G.setOff(s, uid, true);
  assert.equal(G.shouldTip(G.readState(s, uid), "ahorro"), false, "apagados");
  assert.equal(G.shouldTip(G.readState(s, "otra"), "ahorro"), true, "por persona");
  G.resetTips(s, uid);
  assert.equal(G.shouldTip(G.readState(s, uid), "mensajes"), true, "reiniciados");
  assert.equal(G.shouldTip(G.readState(s, uid), "inventado"), false);
});

test("[romper] memoria dañada o sin almacenamiento no rompe nada", () => {
  const s = mem(); s.setItem("gyste-guia-v1:u", "{no es json");
  assert.deepEqual(G.readState(s, "u"), { off: false, seen: {} });
  s.setItem("gyste-guia-v1:u", '{"seen":"x"}');
  assert.deepEqual(G.readState(s, "u"), { off: false, seen: {} });
  const broken = { getItem() { throw new Error("bloqueado"); }, setItem() { throw new Error("lleno"); } };
  assert.doesNotThrow(() => G.countShow(broken, "u", "mensajes"));
  assert.deepEqual(G.readState(null, "u"), { off: false, seen: {} });
});

test("index.html: carga perezosa, hueco del consejo, guía en Ayuda, sin escribir en el servidor", () => {
  assert.match(html, /import\("\/gyste-guia-v01\.mjs\?v=r19\d"\)/);
  assert.match(html, /<div id="gyste-tip-slot"><\/div>\n\$\{content\}/);
  assert.match(html, /gysteMaybeTip\(\);/);
  assert.match(html, /id="gyste-guide-slot"/);
  assert.match(html, /gysteLoadGuide\(\);/);
  assert.match(html, /<meta name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}-/);
  const mod = readFileSync(new URL("../gyste-guia-v01.mjs", import.meta.url), "utf8");
  assert.ok(!/fetch\(|\.rpc\(|\.from\(|innerHTML/.test(mod), "el módulo no usa red ni innerHTML");
  // Comprobación previa sin descargar el módulo cuando ya no toca (ahorro para Cuba).
  assert.match(html, /function gysteTipPending\(uid,id\)/);
  assert.match(html, /\|\|0\)<3/);
  assert.equal(G.MAX_SHOWS, 3);
});
