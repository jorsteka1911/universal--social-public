// Prueba de regresión de avance/retroceso de 10 s en Reels y vídeos.
// Extrae gysteSeekVideo de index.html y la prueba contra un objeto de vídeo
// simulado (sin navegador). El flujo en vivo (tocar los botones en el
// reproductor de Reels y en el modo vertical de la biblioteca) debe verificarse
// según INSTRUCCIONES_CHATGPT.md.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");

function extractSeek() {
  const a = source.indexOf("function gysteSeekVideo(");
  const b = source.indexOf("function gysteRestorePosition(", a);
  assert.ok(a >= 0 && b > a, "gysteSeekVideo no está en index.html");
  return vm.runInNewContext("(" + source.slice(a, b).trim() + ")");
}

test("la versión del parche es r90", () => {
  assert.match(source, /content="2026-12-08-reels-seek-r90"/);
});

test("avanzar y retroceder 10 s dentro del vídeo", () => {
  const seek = extractSeek();
  const video = {currentTime: 30, duration: 60};
  assert.equal(seek(video, 10), 40);
  assert.equal(video.currentTime, 40);
  assert.equal(seek(video, -10), 30);
  assert.equal(video.currentTime, 30);
});

test("el retroceso no baja de 0 y el avance no pasa de la duración", () => {
  const seek = extractSeek();
  const video = {currentTime: 5, duration: 60};
  assert.equal(seek(video, -10), 0);
  assert.equal(video.currentTime, 0);
  video.currentTime = 55;
  assert.equal(seek(video, 10), 60);
  assert.equal(video.currentTime, 60);
});

test("sin duración conocida no baja de 0", () => {
  const seek = extractSeek();
  const video = {currentTime: 5, duration: NaN};
  assert.equal(seek(video, -10), 0);
  assert.equal(seek(video, 10), 10);
});

test("entradas no válidas no mueven el vídeo", () => {
  const seek = extractSeek();
  assert.equal(seek(null, 10), null);
  assert.equal(seek({currentTime: 5, duration: 60}, 0), null);
  assert.equal(seek({currentTime: 5, duration: 60}, NaN), null);
  const video = {currentTime: 5, duration: 60};
  assert.equal(seek(video, 10), 15);
});

test("el reproductor de Reels tiene botones de ±10 s", () => {
  assert.match(source, /id="reel-back"[^>]*>−10 s<\/button>/);
  assert.match(source, /id="reel-fwd"[^>]*>\+10 s<\/button>/);
  assert.match(source, /gysteSeekVideo\(v,-10\)/);
  assert.match(source, /gysteSeekVideo\(v,10\)/);
});

test("el modo vertical de la biblioteca tiene botones de ±10 s", () => {
  assert.match(source, /data-seek-video="-10">−10 s<\/button>/);
  assert.match(source, /data-seek-video="10">\+10 s<\/button>/);
  assert.match(source, /gysteSeekVideo\(vv,Number\(b\.dataset\.seekVideo\)\)/);
});

test("el reproductor de Reels permite descargar solo el vídeo propio", () => {
  assert.match(source, /x\.p\.user_id===uid\?`<button class="secondary" data-downloadpost=/);
});
