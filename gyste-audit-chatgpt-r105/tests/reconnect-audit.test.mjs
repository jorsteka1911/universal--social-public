// Auditoría r105/r106 — pruebas de LÓGICA PURA (Node, sin ejecutar
// código de GYSTE: se importan solo los módulos de lógica pura, el de
// la base a94d20e como fixture y el corregido del paquete).
// Cada grupo trae la REPRODUCCIÓN del fallo en la base y la
// demostración de la corrección. Las máquinas de estados de la base
// se modelan transcribiendo sus líneas exactas (citadas), porque
// gyste-calls-v02.mjs no es importable sin navegador/Supabase: esas
// reproducciones son SIMULADAS y están etiquetadas como tales.
import test from "node:test";
import assert from "node:assert/strict";
import * as base from "./fixtures/gyste-call-reconnect-v01.base.mjs";
import * as fixed from "../gyste-call-reconnect-v01.mjs";
import { legsToCut, shouldCutLeg } from "../gyste-call-blockwatch-v01.mjs";

/* ---------------- ERROR 001 — supervisión de reinicios ---------------- */

test("001 base: no existe API de supervisión (reproducción)", () => {
  assert.equal(typeof base.planWatchdog, "undefined");
  assert.equal(typeof base.supervisionDelayMs, "undefined");
});

test("001 corregido: ventanas de supervisión = retroceso del siguiente intento", () => {
  assert.equal(fixed.supervisionDelayMs(0), 2500);
  assert.equal(fixed.supervisionDelayMs(1), 5000);
  assert.equal(fixed.supervisionDelayMs(2), 10000);
  assert.equal(fixed.supervisionDelayMs(3), 10000);
  assert.equal(fixed.supervisionDelayMs(9), 10000);
});

test("001 corregido: tabla de decisión del watchdog", () => {
  assert.equal(fixed.planWatchdog({ connectionState: "connected", restarts: 1, offerer: true }).action, "stop");
  assert.equal(fixed.planWatchdog({ connectionState: "failed", restarts: 1, offerer: true }).action, "retry");
  assert.equal(fixed.planWatchdog({ connectionState: "disconnected", restarts: 2, offerer: true }).action, "retry");
  assert.equal(fixed.planWatchdog({ connectionState: "failed", restarts: 3, offerer: true }).action, "giveup");
  assert.equal(fixed.planWatchdog({ connectionState: "failed", restarts: 0, offerer: false }).action, "giveup");
  assert.equal(fixed.planWatchdog({ connectionState: "connected", restarts: 0, offerer: false }).action, "stop");
});

test("001 corregido (simulado): sin más eventos, los 3 intentos ocurren y luego se abandona", () => {
  // Flujo corregido modelado: planIceRecovery decide el intento y el
  // watchdog garantiza el siguiente paso aunque no llegue ningún
  // evento connectionstatechange (el fallo de la base).
  const seq = [];
  let restarts = 0;
  for (let guard = 0; guard < 10; guard++) {
    const plan = fixed.planIceRecovery({ selfId: "a", peerId: "b", restarts });
    if (plan.action === "giveup") { seq.push("giveup"); break; }
    assert.equal(plan.action, "restart");
    restarts++; // restartLeg envía el intento
    seq.push("restart" + restarts);
    const wd = fixed.planWatchdog({ connectionState: "failed", restarts, offerer: true });
    if (wd.action === "giveup") { seq.push("giveup"); break; }
    assert.equal(wd.action, "retry"); // el watchdog reprograma el siguiente intento
  }
  assert.deepEqual(seq, ["restart1", "restart2", "restart3", "giveup"]);
});

/* ---------------- ERROR 001-B — la respuesta de reconexión ---------------- */

// Modelo fiel de la máquina BASE (a94d20e), transcrito:
//  - restartLeg (línea 137): l.offered=false al reiniciar; la oferta
//    se envía pero offered NUNCA vuelve a true (líneas 130–142).
//  - offer() (línea 145): único sitio que pone offered=true.
//  - guarda de recepción (línea 254): la answer exige l.offered.
function baseOffer(l) { if (l.offered) return; l.offered = true; /* envía offer */ }
function baseRestartLeg(l) { l.offered = false; l.remoteSet = false; l.descriptionSent = false; /* envía la nueva offer */ }
function baseAcceptsAnswer(l) { return l.offered && !l.remoteSet; }

test("001-B base (simulado): la answer de reconexión se rechaza siempre (reproducción)", () => {
  const l = { offered: false, remoteSet: false };
  baseOffer(l); // negociación inicial
  assert.equal(baseAcceptsAnswer(l), true); // la answer inicial sí se acepta
  l.remoteSet = true; // conexión establecida
  // La conexión se pierde y el lado que ofrece reinicia ICE:
  baseRestartLeg(l);
  // La nueva answer llega correctamente… y nuestro propio motor la tira:
  assert.equal(baseAcceptsAnswer(l), false);
});

test("001-B base: el módulo puro no exporta la decisión de answer (reproducción)", () => {
  assert.equal(typeof base.answerDecision, "undefined");
});

// Transición corregida, modelada igual que el v02 parcheado:
// restartLeg pone offered=true ANTES de enviar la oferta de la ronda.
function fixedRestartLeg(l) {
  l.offered = false; l.remoteSet = false; l.restartRound++;
  l.offered = true; // <- la corrección 001-B
}

test("001-B corregido (simulado): llamada que pierde la conexión y recibe una nueva answer SDP la acepta", () => {
  const l = { offered: false, remoteSet: false, restartRound: 0 };
  l.offered = true; // offer() inicial envía la oferta
  let d = fixed.answerDecision({ offered: l.offered, remoteSet: l.remoteSet, restartRound: l.restartRound, answerRound: 0 });
  assert.equal(d.accept, true); // answer inicial (el callee devuelve round 0)
  l.remoteSet = true; // conexión establecida
  // Se pierde la conexión; el lado que ofrece reinicia (ronda 1):
  fixedRestartLeg(l);
  assert.equal(l.restartRound, 1);
  assert.equal(l.offered, true);
  // Llega correctamente la nueva respuesta SDP de la ronda 1:
  d = fixed.answerDecision({ offered: l.offered, remoteSet: l.remoteSet, restartRound: l.restartRound, answerRound: 1 });
  assert.equal(d.accept, true);
  assert.equal(d.reason, "round-match");
});

test("001-B corregido: rondas viejas o ausentes tras un reinicio se rechazan", () => {
  const st = { offered: true, remoteSet: false, restartRound: 2 };
  assert.equal(fixed.answerDecision({ ...st, answerRound: 1 }).reason, "stale-round");
  assert.equal(fixed.answerDecision({ ...st, answerRound: 0 }).reason, "stale-round");
  assert.equal(fixed.answerDecision({ ...st, answerRound: null }).reason, "stale-round");
  assert.equal(fixed.answerDecision({ ...st, answerRound: 2 }).accept, true);
  assert.equal(fixed.answerDecision({ offered: true, remoteSet: false, restartRound: 0, answerRound: null }).accept, true);
});

test("001-B corregido: sin oferta viva o con descripción ya aplicada no se acepta", () => {
  assert.equal(fixed.answerDecision({ offered: false, remoteSet: false, restartRound: 1, answerRound: 1 }).reason, "no-outstanding-offer");
  assert.equal(fixed.answerDecision({ offered: true, remoteSet: true, restartRound: 1, answerRound: 1 }).reason, "already-set");
  assert.equal(fixed.answerDecision({ offered: true, remoteSet: false, restartRound: 1, answerRound: 1.5 }).reason, "bad-round");
});

/* ---------------- ERROR 002 — bloqueo de operación (cámara) ---------------- */

test("002 base: no existe bloqueo de operación (reproducción)", () => {
  assert.equal(typeof base.createOperationLock, "undefined");
});

test("002 corregido (simulado): la segunda pulsación simultánea es rechazada", () => {
  const lock = fixed.createOperationLock();
  const flips = [];
  const tryFlip = (name) => {
    if (!lock.tryBegin()) { flips.push(name + ":rejected"); return; }
    flips.push(name + ":started");
    lock.end();
  };
  // Dos pulsaciones solapadas: la primera retiene el bloqueo mientras
  // dura su operación asíncrona; la segunda no puede entrar.
  assert.equal(lock.tryBegin(), true); // primera pulsación, operación en curso
  tryFlip("segunda");
  assert.deepEqual(flips, ["segunda:rejected"]);
  assert.equal(lock.active(), true);
  lock.end(); // la primera termina (finally)
  assert.equal(lock.active(), false);
  tryFlip("tercera");
  assert.deepEqual(flips, ["segunda:rejected", "tercera:started"]);
});

/* ---------------- ERROR 003 — fecha de expiración única ---------------- */

test("003 base: no existe fecha de expiración compartida (reproducción)", () => {
  assert.equal(typeof base.inviteDeadline, "undefined");
  assert.equal(typeof base.inviteRemainingMs, "undefined");
});

test("003 corregido: el receptor deriva su tiempo del mismo instante, no reinicia 45 s", () => {
  const t0 = 1_700_000_000_000;
  const exp = fixed.inviteDeadline(t0);
  assert.equal(fixed.INVITE_TTL_MS, 45000);
  assert.equal(exp, t0 + 45000);
  // El receptor abre la invitación 30 s después: le quedan 15 s, no 45.
  assert.equal(fixed.inviteRemainingMs(exp, t0 + 30000), 15000);
  assert.equal(fixed.inviteRemainingMs(exp, exp), 0);
  assert.equal(fixed.inviteRemainingMs(exp, exp + 1), 0);
});

test("003 corregido: expiración inválida = caducada, nunca una ventana nueva", () => {
  assert.equal(fixed.inviteRemainingMs(NaN, 0), 0);
  assert.equal(fixed.inviteRemainingMs("1700000045000", 0), 0);
  assert.equal(fixed.inviteRemainingMs(undefined, 0), 0);
  assert.equal(fixed.inviteRemainingMs(null, 0), 0);
});

/* ---------------- ERROR 004 — decisión de corte por bloqueo ---------------- */

test("004 corregido: legsToCut solo corta patas vivas de bloqueados", () => {
  assert.deepEqual(legsToCut(["a", "b", "c"], new Set(["b"])), ["b"]);
  assert.deepEqual(legsToCut(["a"], new Set(["z"])), []); // bloqueado sin pata: nunca se devuelve
  assert.deepEqual(legsToCut(["a", "a", "b"], ["a", "b"]), ["a", "b"]); // sin duplicados
  assert.deepEqual(legsToCut([], ["a"]), []);
  assert.equal(shouldCutLeg("a", ["a"]), true);
  assert.equal(shouldCutLeg("a", ["b"]), false);
  assert.equal(shouldCutLeg(42, [42]), false);
});

/* ---------------- ERROR 006 — diagnóstico WebRTC ---------------- */

const pairA = { id: "pairA", type: "candidate-pair", state: "succeeded", nominated: true, localCandidateId: "locA", remoteCandidateId: "remA", currentRoundTripTime: 0.05 };
const pairB = { id: "pairB", type: "candidate-pair", state: "succeeded", nominated: false, localCandidateId: "locB", remoteCandidateId: "remB", currentRoundTripTime: 0.12 };
const locA = { id: "locA", type: "local-candidate", candidateType: "srflx" };
const remA = { id: "remA", type: "remote-candidate", candidateType: "host" };
const locB = { id: "locB", type: "local-candidate", candidateType: "relay" };
const remB = { id: "remB", type: "remote-candidate", candidateType: "relay" };
const transportB = { id: "t1", type: "transport", selectedCandidatePairId: "pairB" };

test("006 base: ignora selectedCandidatePairId y diagnostica sobre el par equivocado (reproducción)", () => {
  const s = base.summarizeStats([pairA, pairB, locA, remA, locB, remB, transportB]);
  assert.equal(s.localType, "srflx"); // elige el nominado, no el seleccionado por el transporte
  assert.equal(s.hasRelay, false); // y concluye que no hay relay cuando el par en uso SÍ es relay
  assert.equal(s.pairSource, undefined);
});

test("006 corregido: el par seleccionado por el transporte manda", () => {
  const s = fixed.summarizeStats([pairA, pairB, locA, remA, locB, remB, transportB]);
  assert.equal(s.pairSource, "selected");
  assert.equal(s.localType, "relay");
  assert.equal(s.remoteType, "relay");
  assert.equal(s.hasRelay, true);
  assert.equal(s.relayKnown, true);
  assert.equal(s.rttMs, 120);
});

test("006 corregido: sin transporte, el nominado se etiqueta como nominado", () => {
  const s = fixed.summarizeStats([pairA, locA, remA]);
  assert.equal(s.pairSource, "nominated");
  assert.equal(s.localType, "srflx");
  assert.equal(s.relayKnown, true);
  assert.equal(s.hasRelay, false);
});

test("006 base: un par solo disponible ya 'demuestra' relay (reproducción del sobre-diagnóstico)", () => {
  const waiting = { id: "pairW", type: "candidate-pair", state: "waiting", nominated: false, localCandidateId: "locB", remoteCandidateId: "remB" };
  const s = base.summarizeStats([waiting, locB, remB]);
  assert.equal(s.hasRelay, true); // la base lo afirma sin que el par esté en uso
});

test("006 corregido: par solo disponible no permite valorar TURN", () => {
  const waiting = { id: "pairW", type: "candidate-pair", state: "waiting", nominated: false, localCandidateId: "locB", remoteCandidateId: "remB" };
  const s = fixed.summarizeStats([waiting, locB, remB]);
  assert.equal(s.pairSource, "available");
  assert.equal(s.relayKnown, false);
  assert.equal(s.hasRelay, false);
  assert.ok(fixed.diagLines("P1", s).join("\n").includes("no se puede valorar si hace falta TURN"));
});

test("006 corregido: sin pares no se diagnostica TURN; la base sí lo hacía (reproducción)", () => {
  const s = fixed.summarizeStats([]);
  assert.equal(s.pairSource, null);
  assert.ok(fixed.diagLines("P1", s).join("\n").includes("sin par de candidatos"));
  const sb = base.summarizeStats([]);
  assert.ok(base.diagLines("P1", sb).join("\n").includes("Sin relay: no hay TURN configurado"));
});

test("006 corregido: par seleccionado aún sin succeeded no afirma relay", () => {
  const prog = { ...pairB, state: "in-progress" };
  const s = fixed.summarizeStats([prog, locB, remB, transportB]);
  assert.equal(s.pairSource, "selected");
  assert.equal(s.relayKnown, false);
  assert.equal(s.hasRelay, false);
});
