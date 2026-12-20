// r194 · Caretas GYSTE (paso 1): cálculos de colocación, gestos y dibujos propios.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as K from "../gyste-caretas-v01.mjs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const mod = readFileSync(new URL("../gyste-caretas-v01.mjs", import.meta.url), "utf8");

test("dibujos propios: SVG simples, sin imágenes externas ni texto de otras marcas", () => {
  assert.ok(K.STICKERS.length >= 8);
  for (const s of K.STICKERS) {
    assert.match(s.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox=/);
    assert.ok(!/href|<image|<script|foreignObject|url\(/i.test(s.svg), s.key + " sin recursos externos");
    assert.ok(s.aspect > 0 && s.aspect <= 1.5);
    assert.match(K.svgUrl(s.key), /^data:image\/svg\+xml;charset=utf-8,/);
  }
  assert.deepEqual(K.STICKERS.filter(s => s.joke).map(s => s.key), ["arana", "raton"], "las bromas van aparte");
  assert.ok(!/#1877F2/i.test(mod), "sin el azul de otra red");
  assert.equal(K.svgUrl("inventada"), "");
});

test("tamaño de trabajo, colocación y toque con giro", () => {
  assert.deepEqual(K.fitSize(4000, 3000), { w: 1600, h: 1200 });
  assert.deepEqual(K.fitSize(800, 600), { w: 800, h: 600 });
  assert.equal(K.fitSize(0, 10), null);
  const it = K.place("gafas", 1000, 800);
  assert.deepEqual(it, { key: "gafas", x: 500, y: 400, w: 360, r: 0 });
  assert.ok(K.hit(it, 500, 400)); assert.ok(K.hit(it, 670, 400)); assert.ok(!K.hit(it, 500, 480));
  const rot = { ...it, r: Math.PI / 2 };
  assert.ok(K.hit(rot, 500, 570), "girada 90°: ahora es alta"); assert.ok(!K.hit(rot, 670, 400));
  assert.equal(K.topHit([it, { ...it, key: "bigote" }], 500, 400), 1, "la de arriba primero");
  assert.equal(K.topHit([it], 5, 5), -1);
  assert.equal(K.place("nada", 10, 10), null);
});

test("dos dedos: agranda, gira y mueve; con límites", () => {
  const st = { key: "gafas", x: 100, y: 100, w: 100, r: 0 };
  const out = K.pinch(st, { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 200 });
  assert.equal(Math.round(out.w), 200); assert.equal(+out.r.toFixed(3), +(Math.PI / 2).toFixed(3));
  assert.equal(out.x, 100 - 50 + 0); assert.equal(out.y, 100 + 100);
  // [romper] dedos encima uno del otro o gesto enorme: límites
  assert.equal(K.pinch(st, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }).w, 24);
  assert.equal(K.pinch(st, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }, { x: 99999, y: 0 }, 24, 500).w, 500);
  assert.match(K.fileName(new Date(2026, 11, 20, 9, 5)), /^gyste-caretas-20261220-0905\.jpg$/);
});

test("index.html: menú, guía, carga perezosa y paso a Crear", () => {
  assert.match(html, /data-gyste-caretas><span aria-hidden="true">🎭<\/span><span>Caretas GYSTE/);
  assert.match(html, /import\("\/gyste-caretas-v01\.mjs\?v=r19\d"\)/);
  assert.match(html, /input\.files=dt\.files;input\.dispatchEvent\(new Event\("change"/);
  assert.match(html, /\.gyste-caretas-canvas\{[^}]*touch-action:none/);
  assert.ok(!/fetch\(|\.rpc\(|\.from\(|innerHTML/.test(mod), "sin red, sin base de datos, sin innerHTML");
});
