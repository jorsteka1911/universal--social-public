// Prueba estática del parche r102 (Reels: precarga del siguiente/anterior
// y compresión de un vídeo grande en el compositor de Reels), sobre la
// base r99. No ejecuta el código de GYSTE: solo lee el texto del parche y
// comprueba que contiene exactamente los cambios esperados, que no toca
// lo que r99 ya entregó (descarga propia y ±10 s) ni el camino de
// publicación/bandeja duradera (publish/processPending).
// Uso: node --test tests/reels-r102.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = dirname(fileURLToPath(import.meta.url));
const patch = readFileSync(join(dir, "..", "gyste-reels-r102.patch"), "utf8");
const added = patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
const removed = patch.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));
const changed = [...added, ...removed];

test("el parche actualiza la meta a r102", () => {
  assert.ok(patch.includes("+<meta name=\"gyste-build\" content=\"2026-12-09-reels-r102\">"));
  assert.ok(patch.includes("-<meta name=\"gyste-build\" content=\"2026-12-09-reels-r99\">"));
});

test("el parche es un diff unificado con los 4 hunks esperados", () => {
  assert.ok(patch.startsWith("--- a/index.html"));
  assert.ok(patch.includes("+++ b/index.html"));
  const hunks = patch.match(/^@@ /gm) || [];
  assert.equal(hunks.length, 4, "se esperaban 4 hunks (meta, textos del compositor, selección+publicación, precarga)");
});

test("precarga: deja la URL firmada del siguiente y del anterior en mediaUrlCache", () => {
  assert.ok(added.some((l) => l.includes("warm(entries[index+1],true);warm(entries[index-1],false);")));
  assert.ok(added.some((l) => l.includes('mediaUrlCache.set(wb+":"+y.m.path')));
  // Misma regla de TTL que usa draw(): 300 s en el bucket privado y
  // MEDIA_SIGNED_URL_TTL en el resto.
  assert.ok(added.some((l) => l.includes("wb===PRIVATE_BUCKET?300:MEDIA_SIGNED_URL_TTL")));
});

test("precarga: los metadatos solo se preparan sin ahorro de datos y solo del siguiente", () => {
  const warmLine = added.find((l) => l.includes("const warm="));
  assert.ok(warmLine, "falta la línea de warm");
  // La puerta de ahorro de datos está dentro de use(): sin ella no hay
  // <video> oculto; la URL se cachea igualmente (no descarga el vídeo).
  assert.ok(warmLine.includes("!media||gysteDataSaver()||!active()"));
  assert.ok(warmLine.includes('pv.preload="metadata"'));
  assert.ok(warmLine.includes('pv.style.display="none"'));
});

test("compresión: la selección acepta un único vídeo grande con la regla de publicaciones", () => {
  assert.ok(added.some((l) => l.includes("const isBigVideo=f=>!!f&&f.size>MAX_POST_BYTES&&canCompressLargePost([f],postVideoType,MAX_POST_BYTES);")));
  // Un solo vídeo grande por cola: si ya hay uno, otro se rechaza.
  assert.ok(added.some((l) => l.includes("(big&&queue.some(x=>x.size>MAX_POST_BYTES))")));
  // La línea original de isVideo queda intacta (es contexto, no se elimina).
  assert.ok(!removed.some((l) => l.includes("const isVideo=")));
});

test("compresión: el bucle comprime con las funciones existentes antes de publish()", () => {
  const loop = added.find((l) => l.includes("Comprimiendo el vídeo grande"));
  assert.ok(loop, "falta la línea del bucle de compresión");
  assert.ok(loop.includes("await normalizePostVideo(file)"));
  assert.ok(loop.includes("await compressLargePostVideo(normal,"));
  // El resultado se valida contra el límite de publicación antes de usarlo.
  assert.ok(loop.includes("packed.size>MAX_POST_BYTES"));
  // Y se publica el archivo comprimido, no el original.
  assert.ok(loop.includes("publish({reelFile:file,batch:true})"));
  assert.ok(loop.includes("queue[0]=packed"));
});

test("el parche NO toca lo que r99 ya entregó (descarga propia y ±10 s)", () => {
  for (const marker of ["data-downloadpost", "reel-back10", "reel-forward10", "data-seek-video", "Descargar mi vídeo"]) {
    assert.ok(!changed.some((l) => l.includes(marker)), "el parche no debe modificar: " + marker);
  }
});

test("el parche NO toca publish(), la bandeja duradera ni la tabla posts", () => {
  for (const marker of ["processPending", "async function publish", "pendingSave", "pendingRemove", 'from("posts")', "insertGystePost", "confirmPublishedPost"]) {
    assert.ok(!changed.some((l) => l.includes(marker)), "el parche no debe modificar: " + marker);
  }
});

test("el parche NO elimina la navegación ni los controles del reproductor", () => {
  for (const marker of ["reelSwipeDirection", "bindReelPlayback", "reel-full", "requestFullscreen"]) {
    assert.ok(!removed.some((l) => l.includes(marker)), "el parche no debe eliminar: " + marker);
  }
});
