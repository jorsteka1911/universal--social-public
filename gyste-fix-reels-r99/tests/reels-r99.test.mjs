// Prueba estática del parche r99 (Reels: descarga en el reproductor +
// ±10 s en el visor vertical de la biblioteca), sobre la base r98.
// No ejecuta el código de GYSTE: solo lee el texto del parche y comprueba
// que contiene exactamente los cambios esperados y no toca lo que ya
// funciona en r98 (los ±10 s del reproductor de Reels).
// Uso: node --test tests/reels-r99.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = dirname(fileURLToPath(import.meta.url));
const patch = readFileSync(join(dir, "..", "gyste-reels-r99.patch"), "utf8");

test("el parche actualiza la meta a r99", () => {
  assert.ok(patch.includes("+<meta name=\"gyste-build\" content=\"2026-12-09-reels-r99\">"));
  assert.ok(patch.includes("-<meta name=\"gyste-build\" content=\"2026-12-09-reel-seek-r98\">"));
});

test("el parche añade el botón de descarga solo para Reels propios", () => {
  // Solo si el Reel es del usuario (x.p.user_id===uid); el botón usa el
  // mecanismo data-downloadpost que ya cablea bindPostActions().
  assert.ok(patch.includes('data-downloadpost="${esc(x.p.id)}"'));
  assert.ok(patch.includes("x.p.user_id===uid?"));
  assert.ok(patch.includes("⬇ Descargar mi vídeo"));
});

test("el parche añade los botones ±10 s al visor vertical de la biblioteca", () => {
  assert.ok(patch.includes('data-seek-video="-10"'));
  assert.ok(patch.includes('data-seek-video="10"'));
  assert.ok(patch.includes("−10 s"));
  assert.ok(patch.includes("+10 s"));
});

test("el cableado del visor vertical usa salto acotado (nunca fuera de 0..duración)", () => {
  assert.ok(patch.includes("b.dataset.seekVideo"));
  assert.ok(patch.includes("Math.max(0,Math.min(vv.duration,vv.currentTime+Number(b.dataset.seekVideo)))"));
  assert.ok(patch.includes("Number.isFinite(vv.duration)&&vv.duration>0"));
});

test("el parche NO toca los ±10 s del reproductor de Reels (ya están en r98)", () => {
  // La línea nueva del reproductor (la que empieza por "+") debe seguir
  // conteniendo reel-back10 y reel-forward10: el parche solo añade el
  // botón de descarga, no quita ni cambia los botones de salto.
  const added = patch.split("\n").filter((l) => l.startsWith("+") && l.includes("reel-player-controls"));
  assert.equal(added.length, 1, "se esperaba una línea añadida del reproductor");
  assert.ok(added[0].includes("reel-back10"), "la línea nueva perdió reel-back10");
  assert.ok(added[0].includes("reel-forward10"), "la línea nueva perdió reel-forward10");
  // Y la línea antigua no se elimina sin su equivalente nueva: hay una
  // línea "-" del reproductor y una línea "+" del reproductor.
  const removed = patch.split("\n").filter((l) => l.startsWith("-") && l.includes("reel-player-controls"));
  assert.equal(removed.length, 1);
});

test("el parche NO añade gysteSeekVideo ni cambia la función de salto de r98", () => {
  assert.ok(!patch.includes("gysteSeekVideo"));
});

test("el parche es un diff unificado con los hunks esperados", () => {
  assert.ok(patch.startsWith("--- a/index.html"));
  assert.ok(patch.includes("+++ b/index.html"));
  const hunks = patch.match(/^@@ /gm) || [];
  assert.equal(hunks.length, 3, "se esperaban 3 hunks (meta, reproductor, visor vertical)");
});
