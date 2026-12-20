// r195 · Caretas GYSTE paso 2: colocación sobre la cara y efectos (funciones puras, sin navegador).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import * as F from "../gyste-caretas-cara-v01.mjs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const det = { detections: [{ boundingBox: { originX: 300, originY: 200, width: 400, height: 400 },
  keypoints: [{ x: 0.6, y: 0.35 }, { x: 0.4, y: 0.35 }, { x: 0.5, y: 0.45 }, { x: 0.5, y: 0.55 }, { x: 0.3, y: 0.4 }, { x: 0.7, y: 0.4 }] }] };

test("caras: de MediaPipe a píxeles, ojos ordenados de izquierda a derecha", () => {
  const [f] = F.toFaces(det, 1000, 1000);
  assert.deepEqual(f.eyeL, { x: 400, y: 350 }); assert.deepEqual(f.eyeR, { x: 600, y: 350 });
  assert.deepEqual(f.mouth, { x: 500, y: 550 });
  assert.deepEqual(F.toFaces(null, 10, 10), []);
  assert.deepEqual(F.toFaces({ detections: [{ boundingBox: { width: 0, height: 0 }, keypoints: [] }] }, 10, 10), [], "[romper] detección vacía");
  assert.equal(F.toFaces({ detections: Array(9).fill(det.detections[0]) }, 1000, 1000).length, 6, "máximo 6 caras");
});

test("cada careta va a su sitio y sigue el giro de la cabeza", () => {
  const [f] = F.toFaces(det, 1000, 1000);
  const g = F.autoPlace("gafas", f); assert.equal(g.x, 500); assert.equal(g.y, 350); assert.equal(g.w, 460); assert.equal(g.r, 0);
  const h = F.autoPlace("yarey", f); assert.ok(h.y < 350 - 200, "sombrero por encima de los ojos"); assert.equal(h.x, 500);
  const n = F.autoPlace("nariz", f); assert.deepEqual([n.x, n.y], [500, 450]);
  const m = F.autoPlace("bigote", f); assert.ok(m.y > 450 && m.y < 550);
  const tilted = { ...f, eyeL: { x: 400, y: 300 }, eyeR: { x: 600, y: 400 } };
  const t = F.autoPlace("yarey", tilted); assert.ok(t.r > 0.4 && t.x > 500, "cabeza inclinada: el sombrero se inclina con ella");
  for (const k of ["orejas", "flores", "corazones", "brillos", "arana", "raton"]) assert.ok(F.autoPlace(k, f), k);
  assert.equal(F.autoPlace("nada", f), null); assert.equal(F.autoPlace("gafas", null), null);
});

test("efectos: la lupa agranda el centro y no toca fuera; la cara larga no corta", () => {
  const W = 40, H = 40, data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; data[o] = x * 6; data[o + 1] = y * 6; data[o + 3] = 255; }
  const src = { width: W, height: H, data };
  const out = F.bulge(src, 20, 20, 10, 0.45);
  const px = (img, x, y) => img.data[(y * W + x) * 4];
  assert.ok(Math.abs(px(out, 25, 20) - 20 * 6) < Math.abs(px(src, 25, 20) - 20 * 6), "cerca del centro se ve lo del centro (agrandado)");
  assert.equal(px(out, 2, 2), px(src, 2, 2), "fuera del círculo no cambia");
  assert.equal(px(out, 20, 20), px(src, 20, 20));
  const face = { eyeL: { x: 15, y: 12 }, eyeR: { x: 25, y: 12 }, nose: { x: 20, y: 16 }, mouth: { x: 20, y: 22 }, box: { x: 10, y: 6, w: 20, h: 20 } };
  const long = F.stretch(src, face, 0.35);
  assert.equal(long.data[(30 * W + 2) * 4 + 1], src.data[(30 * W + 2) * 4 + 1], "lejos de la cara no cambia");
  assert.ok(long.data.length === src.data.length);
  const all = F.applyEffects(src, [face], { eyes: true, mouth: true, long: true });
  assert.equal(all.width, W);
  assert.equal(F.applyEffects(src, [], { eyes: true }), src, "[romper] sin caras no hace nada");
});

test("el detector vive en GYSTE (no en servidores de terceros) y solo se carga si se pide", async () => {
  const mod = readFileSync(new URL("../gyste-caretas-cara-v01.mjs", import.meta.url), "utf8");
  assert.ok(!/https?:\/\//.test(mod.replace(/^\/\/.*$/gm, "")), "sin direcciones externas");
  for (const f of ["vision_bundle.mjs", "vision_wasm_internal.js", "vision_wasm_internal.wasm", "blaze_face_short_range.tflite", "LICENSE", "README.txt"])
    assert.ok(statSync(new URL("../vendor/caretas/" + f, import.meta.url)).size > 0, f);
  assert.ok(!/sourceMappingURL/.test(readFileSync(new URL("../vendor/caretas/vision_bundle.mjs", import.meta.url), "utf8")));
  let calls = 0;
  const fake = async () => { calls++; return { FaceDetector: { createFromOptions: async (fs, o) => ({ fs, o }) } }; };
  const d = await F.loadDetector("/x", fake);
  assert.equal(d.fs.wasmBinaryPath, "/x/vision_wasm_internal.wasm"); assert.equal(d.o.baseOptions.modelAssetPath, "/x/blaze_face_short_range.tflite");
  await F.loadDetector("/x", fake); assert.equal(calls, 1, "una sola descarga por página");
  const car = readFileSync(new URL("../gyste-caretas-v01.mjs", import.meta.url), "utf8");
  assert.match(car, /descarga de unos " \+ 4 \+ " MB, una sola vez/);
  assert.match(html, /import\("\/gyste-caretas-v01\.mjs\?v=r195"\)/);
});
