import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { FILTROS, DIBUJOS, COLORES, TEMAS, PREGUNTAS, colocar, suavizar, recorte, crearRuleta, crearEliges, nombreArchivo, mensajeCamara, filtro } from "../gyste-camara-v01.mjs";
import { sticker } from "../gyste-caretas-v01.mjs"; import { geometry } from "../gyste-caretas-cara-v01.mjs";
const cara = { eyeL: { x: 200, y: 400 }, eyeR: { x: 300, y: 400 }, nose: { x: 250, y: 450 }, mouth: { x: 250, y: 500 }, box: { x: 150, y: 330, w: 200, h: 220 } };
test("cada filtro usa dibujos, colores y juegos que existen", () => {
  assert.ok(FILTROS.length >= 18); assert.equal(new Set(FILTROS.map(f => f.key)).size, FILTROS.length);
  for (const f of FILTROS) { for (const p of f.piezas) assert.ok(DIBUJOS[p] || sticker(p), p); if (f.color) assert.ok(COLORES[f.color]); if (f.juego === "ruleta") assert.ok(TEMAS[f.tema].opciones.length >= 10); }
  assert.equal(filtro("no-existe").key, "nada");
});
test("los dibujos van donde toca", () => {
  const g = geometry(cara); for (const k of Object.keys(DIBUJOS)) { const p = colocar(k, cara, g); assert.ok(p && p.w > 0 && Number.isFinite(p.x + p.y + p.r), k); assert.ok(!/<script|http(?!:\/\/www\.w3)/.test(DIBUJOS[k].svg)); }
  assert.ok(colocar("corona", cara, g).y < 330 + 60); assert.ok(colocar("lengua", cara, g).y > 500); assert.equal(colocar("x", cara, g), null);
});
test("suavizar: sigue la cara, y salta si es otra", () => {
  const b = structuredClone(cara); b.nose.x += 10; assert.ok(Math.abs(suavizar(cara, b).nose.x - 255.5) < 1e-9); b.nose.x += 400; assert.equal(suavizar(cara, b), b); assert.equal(suavizar(null, b), b);
});
test("recorte llena el cuadro sin deformar", () => {
  for (const [w, h] of [[1280, 720], [720, 1280], [640, 480]]) { const r = recorte(w, h); assert.ok(r.sx >= -1e-6 && r.sy >= -1e-6 && r.sx + r.sw <= w + 1e-6 && r.sy + r.sh <= h + 1e-6); assert.ok(Math.abs(r.sw / r.sh - 540 / 960) < 1e-9); } assert.equal(recorte(0, 0), null);
});
test("ruleta: gira y se queda en una respuesta; no se reinicia a medias", () => {
  const r = crearRuleta("suerte", () => 0.5); assert.equal(r.leer(0).listo, false); r.girar(0); assert.ok(r.leer(1000).girando); r.girar(1000); const f = r.leer(2600); assert.ok(f.listo); assert.equal(f.texto, TEMAS.suerte.opciones[6]); assert.equal(r.leer(9000).texto, f.texto);
});
test("elegir inclinando la cabeza: hay que mantener y volver al centro", () => {
  const j = crearEliges(() => 0, 2); j.mover(20, 0); j.mover(20, 300); assert.equal(j.leer(300).n, 1); j.mover(20, 700); assert.equal(j.leer(1000).elegida, PREGUNTAS[0][1]);
  j.mover(20, 1500); j.mover(20, 2300); assert.equal(j.leer(2300).n, 2); j.mover(0, 2400); j.mover(-20, 2500); j.mover(-20, 3200); const f = j.leer(4000); assert.ok(f.fin); assert.deepEqual(f.hechas, [PREGUNTAS[0][1], PREGUNTAS[1][0]]); j.tocar(1, 5000); assert.equal(j.leer(6000).hechas.length, 2);
});
test("avisos y nombres", () => { assert.match(nombreArchivo("mp4", new Date(2026, 11, 27, 3, 4, 5)), /^gyste-camara-20261227-030405\.mp4$/); assert.match(mensajeCamara({ name: "NotAllowedError" }), /permiso/); assert.match(mensajeCamara({ name: "NotFoundError" }), /No encontramos/); });
test("la cámara está conectada en el menú y en el creador, y no envía nada por su cuenta", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8"), mod = readFileSync(new URL("../gyste-camara-v01.mjs", import.meta.url), "utf8");
  assert.ok((html.match(/data-gyste-camara/g) || []).length >= 4); assert.match(html, /gyste-camara-v01\.mjs\?v=r238/); assert.doesNotMatch(mod, /\bfetch\(|XMLHttpRequest|localStorage|supabase/i);
});
