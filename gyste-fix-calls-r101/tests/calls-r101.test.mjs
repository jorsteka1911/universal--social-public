// Prueba estática del parche r101 de llamadas (funciones nuevas sobre
// r100): cambio de cámara, reconexión ICE, diagnóstico getStats, aviso
// de entrante fuera del chat, compatibilidad entre versiones y
// protección de bloqueados apoyada en las políticas vivas.
// Base: producción r99 + parche r100. No ejecuta código de GYSTE: lee
// el texto del parche y de la corrección, y ejecuta SOLO la lógica pura
// del módulo nuevo gyste-call-reconnect-v01.mjs (código de este paquete,
// sin APIs de navegador ni de Supabase).
// Uso: node --test tests/calls-r101.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  ICE_MAX_RESTARTS,
  iceRestartDelay,
  restartsIce,
  planIceRecovery,
  nextFacing,
  summarizeStats,
  diagLines,
} from "../gyste-call-reconnect-v01.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const patch = readFileSync(join(dir, "..", "gyste-calls-r101.patch"), "utf8");
const correction = readFileSync(join(dir, "..", "CORRECCION_R100_SQL.md"), "utf8");
const added = patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
const removed = patch.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));

test("el parche actualiza la meta de r100 a r101-llamadas", () => {
  assert.ok(patch.includes('+<meta name="gyste-build" content="2026-12-09-calls-r101">'));
  assert.ok(patch.includes('-<meta name="gyste-build" content="2026-12-09-calls-r100">'));
});

test("el parche toca index.html y v02 y crea el módulo de lógica pura", () => {
  assert.ok(patch.includes("--- a/index.html"));
  assert.ok(patch.includes("--- a/gyste-calls-v02.mjs"));
  assert.ok(patch.includes("+++ b/gyste-call-reconnect-v01.mjs"));
  assert.ok(patch.includes("new file mode"));
  assert.ok(added.some((l) => l.includes("import {planIceRecovery,nextFacing,summarizeStats,diagLines} from './gyste-call-reconnect-v01.mjs';")));
});

test("el panel nuevo tiene los 19 elementos que exige v02 tras r101", () => {
  const panel = added.filter((l) => l.includes("gyste-chat-calls"));
  assert.equal(panel.length, 1, "se esperaba una línea añadida del panel");
  const need = ["status", "audio", "video", "accept", "reject", "end", "mute", "cam",
    "flip", "local", "remote", "add", "pick", "approve", "deny", "extra", "note", "diag", "diagout"];
  for (const n of need) {
    const count = (panel[0].match(new RegExp(`data-call-${n}(?![a-z])`, "g")) || []).length;
    assert.equal(count, 1, `data-call-${n} debe aparecer exactamente 1 vez en el panel`);
  }
});

test("toda señal lleva el marcador de versión v:2", () => {
  assert.ok(added.some((l) => l.includes("kind,...data,v:2,...((kind===")));
  assert.ok(added.some((l) => l.includes('event:"call-invite"') && l.includes("v:2")));
});

test("las señales sin marcador se rechazan con el aviso de versión, sin quedarse en Llamando", () => {
  assert.ok(added.some((l) => l.includes("if(p.v!==2)")));
  assert.ok(patch.includes("La otra persona usa una versión anterior de Gyste; la llamada no puede conectarse."));
  // "restart" entra en la lista blanca de kinds.
  assert.ok(added.some((l) => l.includes('"ice","restart"')));
});

test("los eventos antiguos de v01 (event 'call') se detectan en el canal de pareja", () => {
  assert.ok(added.some((l) => l.includes('ch.on("broadcast",{event:"call"}')));
  assert.ok(added.some((l) => l.includes("versionNotice()")));
});

test("cambio de cámara: botón nuevo, facingMode alterno y replaceTrack con reversión", () => {
  assert.ok(added.some((l) => l.includes("flip.onclick=async()=>")));
  assert.ok(added.some((l) => l.includes("nextFacing(c.facing)")));
  assert.ok(added.some((l) => l.includes("facingMode:next")));
  assert.ok(added.some((l) => l.includes("s.replaceTrack(track)")));
  // Si un sender falla, se revierte a la pista anterior en los ya cambiados.
  assert.ok(added.some((l) => l.includes("s.replaceTrack(old)")));
  assert.ok(patch.includes("Este navegador no permite cambiar la cámara durante la llamada."));
  // La pista nueva hereda el estado de cámara apagada/encendida.
  assert.ok(added.some((l) => l.includes("track.enabled=old?old.enabled:true")));
});

test("reconexión: restartIce solo desde el lado que ofrece y con puerta nueva por ronda", () => {
  assert.ok(added.some((l) => l.includes("l.pc.restartIce()")));
  assert.ok(added.some((l) => l.includes('await send(c,l.other,"restart",{round})')));
  assert.ok(added.some((l) => l.includes("l.gate=l.newGate()")));
  // El lado receptor solo acepta rondas crecientes y no reinicia él.
  assert.ok(added.some((l) => l.includes("if(uid<other||!Number.isInteger(p.round)||p.round<=l.restartRound)return;")));
  assert.ok(patch.includes("Conexión perdida. No se pudo reconectar."));
  assert.ok(patch.includes("Reconectando…"));
});

test("diagnóstico: getStats por pata con refresco y elementos nuevos", () => {
  assert.ok(added.some((l) => l.includes("await l.pc.getStats()")));
  assert.ok(added.some((l) => l.includes("diagLines(\"Participante \"+i,summarizeStats(entries))")));
  assert.ok(added.some((l) => l.includes("diag.onclick=()=>")));
  assert.ok(added.some((l) => l.includes("},5000);")));
});

test("aviso fuera del chat: tema por usuario solo para anunciar, negociación en el de pareja", () => {
  assert.ok(added.some((l) => l.includes('db.channel("gyste-call:v1:"+to')));
  assert.ok(added.some((l) => l.includes('db.channel("gyste-call:v1:"+uid')));
  assert.ok(added.some((l) => l.includes('event:"call-invite"')));
  assert.ok(added.some((l) => l.includes("pendingInvites")));
  assert.ok(patch.includes("abre su chat para responder."));
  // El aviso se ignora si es del propio chat abierto o si ya hay llamada.
  assert.ok(added.some((l) => l.includes("if(p.from===peer||call)return;")));
});

test("bloqueados: lectura blocker_id=uid y comprobaciones en llamada, invitación y grupo", () => {
  assert.ok(added.some((l) => l.includes('db.from("gyste_blocks").select("blocked_id").eq("blocker_id",uid)')));
  assert.ok(added.some((l) => l.includes("if(isBlocked(peer))")));
  assert.ok(added.some((l) => l.includes("if(isBlocked(other))return;")));
  assert.ok(added.some((l) => l.includes("!isBlocked(x)")));
  assert.ok(added.some((l) => l.includes("if(isBlocked(g))")));
  assert.ok(added.some((l) => l.includes("!isBlocked(p.guest)")));
  assert.ok(added.some((l) => l.includes("!isBlocked(otherGuest)")));
});

test("el parche no contiene SQL ni toca las políticas de Realtime", () => {
  assert.ok(!patch.includes("create policy"));
  assert.ok(!patch.includes("realtime.messages"));
  assert.ok(!patch.includes("can_message"));
});

test("el parche NO añade TURN, no cambia el STUN ni el temporizador de 45 s", () => {
  assert.equal(added.filter((l) => l.includes("turns:")).length, 0);
  assert.equal(added.filter((l) => l.includes('"turn:')).length, 0);
  assert.ok(patch.includes("stun:stun.l.google.com:19302"));
  assert.equal(removed.filter((l) => l.includes("45000")).length, 0);
  assert.equal(added.filter((l) => l.includes("45000")).length, 1); // solo la ventana de 45 s del aviso pendiente
});

test("la puerta de r100 sigue validando offer/answer/ice", () => {
  assert.ok(patch.includes("l.gate.accept("));
  assert.ok(patch.includes("createCallSignalGate"));
});

test("la corrección retira el SQL de r100 y protege las políticas vivas", () => {
  assert.ok(correction.includes("NO ejecutar"));
  assert.ok(correction.includes("gyste-call-v1-authorization.sql"));
  assert.ok(correction.includes("bloqueo"));
  assert.ok(correction.includes("OR"));
});

// --- Lógica pura del módulo nuevo (código de este paquete) ---

test("restartsIce: solo reinicia el uid menor (el que ofrece)", () => {
  assert.equal(restartsIce("a-uid", "b-uid"), true);
  assert.equal(restartsIce("b-uid", "a-uid"), false);
  assert.equal(restartsIce("a-uid", "a-uid"), false);
  assert.equal(restartsIce(null, "a-uid"), false);
});

test("planIceRecovery: el que ofrece reinicia con retroceso y se rinde tras el máximo", () => {
  assert.deepEqual(planIceRecovery({ selfId: "a", peerId: "b", restarts: 0 }), { action: "restart", delayMs: 2500 });
  assert.deepEqual(planIceRecovery({ selfId: "a", peerId: "b", restarts: 1 }), { action: "restart", delayMs: 5000 });
  assert.deepEqual(planIceRecovery({ selfId: "a", peerId: "b", restarts: 2 }), { action: "restart", delayMs: 10000 });
  assert.deepEqual(planIceRecovery({ selfId: "a", peerId: "b", restarts: ICE_MAX_RESTARTS }), { action: "giveup", delayMs: 0 });
  assert.deepEqual(planIceRecovery({ selfId: "a", peerId: "b", restarts: 99 }), { action: "giveup", delayMs: 0 });
});

test("planIceRecovery: el que no ofrece espera un tiempo acotado y luego se rinde", () => {
  assert.deepEqual(planIceRecovery({ selfId: "b", peerId: "a", restarts: 0 }), { action: "wait", delayMs: 25000 });
  assert.deepEqual(planIceRecovery({ selfId: "b", peerId: "a", restarts: ICE_MAX_RESTARTS }), { action: "giveup", delayMs: 0 });
});

test("iceRestartDelay: acotado y creciente", () => {
  assert.equal(iceRestartDelay(0), 2500);
  assert.equal(iceRestartDelay(1), 5000);
  assert.equal(iceRestartDelay(2), 10000);
  assert.equal(iceRestartDelay(99), 10000);
  assert.equal(iceRestartDelay(-3), 2500);
});

test("nextFacing alterna entre frontal y trasera", () => {
  assert.equal(nextFacing("user"), "environment");
  assert.equal(nextFacing("environment"), "user");
  assert.equal(nextFacing(undefined), "user");
});

const pairStats = (over = {}) => [
  { id: "pair1", type: "candidate-pair", state: "succeeded", nominated: true, localCandidateId: "lc1", remoteCandidateId: "rc1", currentRoundTripTime: 0.123, ...over },
  { id: "lc1", type: "local-candidate", candidateType: "srflx" },
  { id: "rc1", type: "remote-candidate", candidateType: "host" },
  { id: "rtp1", type: "remote-inbound-rtp", packetsLost: 7 },
  { id: "rtp2", type: "inbound-rtp", packetsLost: 100 },
];

test("summarizeStats: par elegido, tipos, RTT en ms y paquetes perdidos", () => {
  const s = summarizeStats(pairStats());
  assert.equal(s.pairState, "succeeded");
  assert.equal(s.localType, "srflx");
  assert.equal(s.remoteType, "host");
  assert.equal(s.rttMs, 123);
  // Prefiere remote-inbound-rtp (7) frente a inbound-rtp (100).
  assert.equal(s.packetsLost, 7);
  assert.equal(s.hasRelay, false);
});

test("summarizeStats: detecta relay y prefiere el par con éxito sobre el nominado fallido", () => {
  const s = summarizeStats([
    { id: "bad", type: "candidate-pair", state: "failed", nominated: true, localCandidateId: "x", remoteCandidateId: "y" },
    { id: "ok", type: "candidate-pair", state: "succeeded", nominated: false, localCandidateId: "lc", remoteCandidateId: "rc", currentRoundTripTime: 0.05 },
    { id: "lc", type: "local-candidate", candidateType: "relay" },
    { id: "rc", type: "remote-candidate", candidateType: "relay" },
  ]);
  assert.equal(s.pairState, "succeeded");
  assert.equal(s.hasRelay, true);
  assert.equal(s.rttMs, 50);
});

test("summarizeStats: sin datos devuelve nulos, nunca inventa", () => {
  assert.deepEqual(summarizeStats([]), { pairState: null, localType: null, remoteType: null, rttMs: null, packetsLost: null, hasRelay: false });
  assert.deepEqual(summarizeStats(null), { pairState: null, localType: null, remoteType: null, rttMs: null, packetsLost: null, hasRelay: false });
});

test("diagLines: sin relay avisa de la decisión TURN pendiente; con relay lo dice", () => {
  const sin = diagLines("Participante 1", summarizeStats(pairStats())).join("\n");
  assert.ok(sin.includes("Sin relay"));
  assert.ok(sin.includes("RTT): 123 ms"));
  const con = diagLines("Participante 1", { pairState: "succeeded", localType: "relay", remoteType: "host", rttMs: null, packetsLost: null, hasRelay: true }).join("\n");
  assert.ok(con.includes("Hay candidato relay"));
  assert.ok(!con.includes("RTT"));
});
