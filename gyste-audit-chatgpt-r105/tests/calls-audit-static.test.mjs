// Auditoría r105/r106 — pruebas ESTÁTICAS (texto) sobre la base
// a94d20e (fixture) frente a los archivos corregidos del paquete, y
// sobre el propio parche. No se ejecuta código de GYSTE: se comprueba
// la presencia/ausencia de los mecanismos en el texto, como en los
// paquetes r99–r102. Las pruebas de comportamiento están en
// reconnect-audit.test.mjs (lógica pura).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const baseV02 = readFileSync(new URL("./fixtures/gyste-calls-v02.base.txt", import.meta.url), "utf8");
const fixedV02 = readFileSync(new URL("../gyste-calls-v02.mjs", import.meta.url), "utf8");
const fixedRec = readFileSync(new URL("../gyste-call-reconnect-v01.mjs", import.meta.url), "utf8");
const patch = readFileSync(new URL("../gyste-calls-audit-r106.patch", import.meta.url), "utf8");

const count = (text, needle) => text.split(needle).length - 1;
function block(text, start, end) {
  const i = text.indexOf(start);
  assert.notEqual(i, -1, "no se encontró el inicio: " + start);
  const j = text.indexOf(end, i);
  assert.notEqual(j, -1, "no se encontró el fin: " + end);
  return text.slice(i, j);
}

/* ---------------- ERROR 001 — supervisión ---------------- */

test("001 base: ningún watchdog en el motor (reproducción)", () => {
  assert.equal(count(baseV02, "watchdog"), 0);
  assert.equal(count(baseV02, "armWatchdog"), 0);
});

test("001 corregido: watchdog armado tras cada intento y limpiado en todos los cierres", () => {
  assert.equal(count(fixedV02, "armWatchdog"), 3); // definición + tras restartLeg + lado que espera
  assert.equal(count(fixedV02, "clearTimeout(l.watchdog)"), 4); // armWatchdog, finish, leaveLeg, connected
  assert.ok(fixedV02.includes("planWatchdog({connectionState:l.pc.connectionState"));
  assert.ok(fixedRec.includes("export function planWatchdog"));
  assert.ok(fixedRec.includes("export function supervisionDelayMs"));
});

/* ---------------- ERROR 001-B — offered y rondas ---------------- */

test("001-B base: restartLeg no restablece offered=true (reproducción)", () => {
  const b = block(baseV02, "async function restartLeg", "async function desc");
  assert.ok(b.includes("l.offered=false"));
  assert.ok(!b.includes("offered=true"));
});

test("001-B corregido: restartLeg restablece offered y la oferta lleva la ronda", () => {
  const b = block(fixedV02, "async function restartLeg", "async function desc");
  assert.ok(b.includes("l.offered=true;"));
  assert.ok(b.includes('await desc(c,l,"offer",{round});'));
  assert.ok(b.indexOf("l.offered=true;") < b.indexOf('await desc(c,l,"offer"'));
});

test("001-B corregido: la answer pasa por answerDecision y devuelve la ronda", () => {
  assert.ok(fixedV02.includes("answerDecision({offered:l.offered,remoteSet:l.remoteSet,restartRound:l.restartRound"));
  assert.ok(fixedV02.includes('await desc(c,l,"answer",{round:l.peerRound});'));
  assert.ok(!fixedV02.includes("uid<other&&l.offered&&!l.remoteSet")); // la guarda vieja ya no decide
  assert.ok(baseV02.includes("uid<other&&l.offered&&!l.remoteSet")); // en la base sí
  assert.ok(fixedRec.includes("export function answerDecision"));
});

/* ---------------- ERROR 002 — cámara ---------------- */

test("002 base: el cambio de cámara no tiene bloqueo ni re-comprobación tras replaceTrack (reproducción)", () => {
  assert.equal(count(baseV02, "tryBegin"), 0);
  const b = block(baseV02, "flip.onclick=async()=>{", "async function refreshDiag");
  assert.ok(!b.includes("call!==c){aborted"));
});

test("002 corregido: bloqueo, identidad tras cada await y pistas sobrantes detenidas", () => {
  assert.equal(count(fixedV02, "flipLock.tryBegin()"), 1);
  assert.equal(count(fixedV02, "flipLock.end()"), 1);
  assert.ok(fixedV02.includes("flip.disabled=flipLock.active();"));
  const b = block(fixedV02, "flip.onclick=async()=>{", "async function refreshDiag");
  assert.ok(b.includes("if(call!==c){aborted=true;break;}"));
  assert.ok(b.includes("if(aborted){track.stop();return;}"));
  assert.ok(count(b, "track.stop()") >= 3);
});

/* ---------------- ERROR 003 — expiración única ---------------- */

test("003 base: invitaciones sin exp y temporizadores frescos de 45 s (reproducción)", () => {
  assert.equal(count(baseV02, "exp:c.exp"), 0);
  assert.ok(baseV02.includes("function setTimer(c,ms=45000)"));
});

test("003 corregido: un solo deadline derivado en todos los temporizadores", () => {
  assert.equal(count(fixedV02, "exp:c.exp"), 2); // invite 1:1 + payload del aviso (inerte)
  assert.equal(count(fixedV02, "exp:c.guestExp"), 1); // invitación del invitado
  assert.ok(fixedV02.includes("c.exp?Math.max(0,c.exp-Date.now()):45000"));
  assert.ok(fixedV02.includes("if(exp!==null&&inviteRemainingMs(exp,Date.now())<=0)return;"));
  assert.ok(fixedV02.includes("c.exp=inviteDeadline(Date.now());"));
  assert.ok(fixedRec.includes("export const INVITE_TTL_MS = 45000"));
});

/* ---------------- ERROR 004 — bloqueos durante la llamada ---------------- */

test("004 base: sin vigilancia de bloqueos durante la llamada (reproducción)", () => {
  assert.equal(count(baseV02, "checkBlockedLegs"), 0);
  assert.equal(count(baseV02, "gyste-call-blockwatch"), 0);
  assert.equal(count(baseV02, "visibilitychange"), 0);
});

test("004 corregido: vigilancia completa y cierre del medio por leaveLeg", () => {
  assert.equal(count(fixedV02, "checkBlockedLegs"), 5);
  assert.ok(fixedV02.includes("from './gyste-call-blockwatch-v01.mjs'"));
  assert.ok(fixedV02.includes("startBlockWatch(c);"));
  assert.ok(fixedV02.includes('if(["restart","offer","answer"].includes(p.kind)){await refreshBlocked(true);'));
  assert.ok(fixedV02.includes("cutBlockedLeg(other);return;"));
  assert.ok(fixedV02.includes('window.addEventListener("gyste-blocks-changed",onBlocksChanged);'));
  assert.ok(fixedV02.includes('document.addEventListener("visibilitychange",onVisible);'));
});

test("004 corregido: index.html invalida la caché al bloquear/desbloquear (vía el parche)", () => {
  assert.equal(count(patch, 'window.dispatchEvent(new CustomEvent("gyste-blocks-changed"))'), 2);
  assert.ok(patch.includes("2026-12-09-r106-calls-audit"));
});

/* ---------------- ERROR 005 — canal individual no autorizado ---------------- */

test("005 base: suscripción al tema individual sin desactivación (reproducción)", () => {
  assert.equal(count(baseV02, "INVITE_NOTICES_ENABLED"), 0);
  assert.ok(baseV02.includes('db.channel("gyste-call:v1:"+uid'));
});

test("005 corregido: desactivación explícita, sin intentos", () => {
  assert.ok(fixedV02.includes("const INVITE_NOTICES_ENABLED=false;"));
  assert.equal(count(fixedV02, "if(!INVITE_NOTICES_ENABLED)return;"), 2); // announceInvite + listenInvites
  assert.ok(fixedV02.includes("if(INVITE_NOTICES_ENABLED&&pending)"));
});

/* ---------------- ERROR 006 — diagnóstico (parte estática) ---------------- */

test("006 corregido: el resumen consulta selectedCandidatePairId y etiqueta el origen", () => {
  assert.ok(fixedRec.includes("selectedCandidatePairId"));
  assert.ok(fixedRec.includes("pairSource"));
  assert.ok(fixedRec.includes("relayKnown"));
});

/* ---------------- Regresión y alcance del parche ---------------- */

test("regresión: se conserva lo de r100/r101 (v:2, restart, puerta, roles)", () => {
  assert.ok(fixedV02.includes("v:2"));
  assert.ok(fixedV02.includes("createCallSignalGate"));
  assert.ok(fixedV02.includes('p.kind==="restart"'));
  assert.ok(fixedV02.includes("mountGysteGroupCalls"));
  assert.ok(fixedV02.includes("stun:stun.l.google.com:19302")); // sin TURN nuevo
});

test("alcance: el parche solo toca llamadas e index.html (sin SQL, sin sw.js, sin políticas)", () => {
  const files = [...patch.matchAll(/^diff --git a\/(\S+)/gm)].map((m) => m[1]);
  assert.deepEqual(files.sort(), [
    "gyste-call-blockwatch-v01.mjs",
    "gyste-call-reconnect-v01.mjs",
    "gyste-calls-v02.mjs",
    "index.html",
  ]);
  assert.ok(!patch.includes("create policy"));
  assert.ok(!patch.includes("gyste-push"));
});
