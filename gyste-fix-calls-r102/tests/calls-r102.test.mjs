// Prueba estática del parche r102 de llamadas (protección contra
// bloqueos DURANTE una llamada establecida, continuación de r101).
// Base: producción r99 + r100 + r101. No ejecuta código de GYSTE: lee
// el texto del parche y ejecuta SOLO la lógica pura del módulo nuevo
// gyste-call-blockwatch-v01.mjs (código de este paquete, sin APIs de
// navegador ni de Supabase), con escenarios simulados que reproducen la
// decisión de corte que toma v02 (el corte real lo hace leaveLeg, que
// es código de GYSTE y no se ejecuta aquí).
// Uso: node --test tests/calls-r102.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  BLOCK_WATCH_INTERVAL_MS,
  legsToCut,
  shouldCutLeg,
} from "../gyste-call-blockwatch-v01.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const patch = readFileSync(join(dir, "..", "gyste-calls-r102.patch"), "utf8");
const lines = patch.split("\n");
const added = lines.filter((l) => l.startsWith("+") && !l.startsWith("+++"));
const removed = lines.filter((l) => l.startsWith("-") && !l.startsWith("---"));
// Sección del parche correspondiente a gyste-calls-v02.mjs.
const v02Start = patch.indexOf("diff --git a/gyste-calls-v02.mjs");
const v02End = patch.indexOf("diff --git a/index.html");
const v02Section = patch.slice(v02Start, v02End);
const v02Added = v02Section.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));

test("el parche actualiza la meta de r101 a r102-llamadas", () => {
  assert.ok(patch.includes('+<meta name="gyste-build" content="2026-12-09-calls-r102">'));
  assert.ok(patch.includes('-<meta name="gyste-build" content="2026-12-09-calls-r101">'));
});

test("el parche toca index.html y v02 y crea el módulo puro; no toca la puerta, el roster ni el módulo de reconexión", () => {
  assert.ok(patch.includes("--- a/index.html"));
  assert.ok(patch.includes("--- a/gyste-calls-v02.mjs"));
  assert.ok(patch.includes("+++ b/gyste-call-blockwatch-v01.mjs"));
  assert.ok(patch.includes("new file mode"));
  assert.ok(!patch.includes("gyste-call-signal-gate.mjs b/"));
  assert.ok(!patch.includes("diff --git a/gyste-call-reconnect-v01.mjs"));
  assert.ok(!patch.includes("diff --git a/gyste-group-roster-v01.mjs"));
});

test("v02 importa el módulo de vigilancia de bloqueos", () => {
  assert.ok(v02Added.some((l) => l.includes("import {BLOCK_WATCH_INTERVAL_MS,legsToCut} from './gyste-call-blockwatch-v01.mjs';")));
});

test("finish() limpia el temporizador de vigilancia (sin consultas eternas)", () => {
  const fin = v02Added.find((l) => l.includes("clearInterval(diagTimer)"));
  assert.ok(fin, "la línea de finish() debe estar entre las añadidas");
  assert.ok(fin.includes("clearInterval(blockTimer);blockTimer=null;"));
});

test("la vigilancia periódica: setInterval con el intervalo del módulo, auto-limpieza si la llamada cambió", () => {
  assert.ok(v02Added.some((l) => l.includes("blockTimer=setInterval(()=>{")));
  assert.ok(v02Added.some((l) => l.includes("},BLOCK_WATCH_INTERVAL_MS);")));
  assert.ok(v02Added.some((l) => l.includes("if(call!==c){clearInterval(blockTimer);blockTimer=null;return;}")));
  assert.ok(v02Added.some((l) => l.includes("void checkBlockedLegs(c);")));
  // Un solo temporizador: si ya existe, no se crea otro.
  assert.ok(v02Added.some((l) => l.includes("function startBlockWatch(c){") ));
  assert.ok(v02Added.some((l) => l.includes("if(blockTimer)return;")));
});

test("la vigilancia arranca al crear la primera pata, no antes", () => {
  assert.ok(v02Added.some((l) => l.includes("c.legs.set(other,l);startBlockWatch(c);")));
});

test("al llegar restart/offer/answer se re-comprueban los bloqueos ANTES de procesar la señal", () => {
  const chk = v02Added.find((l) => l.includes('["restart","offer","answer"].includes(p.kind)'));
  assert.ok(chk, "debe existir la comprobación de renegociación");
  assert.ok(chk.includes("await refreshBlocked(true)"));
  assert.ok(chk.includes("if(isBlocked(other)){cutBlockedLeg(other);return;}"));
  // Y está antes de la creación/uso de la pata en receive().
  const idxChk = patch.indexOf('["restart","offer","answer"].includes(p.kind)');
  const idxLeg = patch.indexOf("const l=leg(c,other);", idxChk);
  assert.ok(idxLeg > idxChk, "la comprobación precede a leg(c,other)");
});

test("volver a primer plano re-comprueba al instante y el listener se retira en dispose", () => {
  assert.ok(v02Added.some((l) => l.includes('document.addEventListener("visibilitychange",onVisible);')));
  assert.ok(v02Added.some((l) => l.includes('document.removeEventListener("visibilitychange",onVisible);')));
  assert.ok(v02Added.some((l) => l.includes('document.visibilityState==="visible"&&call')));
  assert.ok(v02Added.some((l) => l.includes("void checkBlockedLegs(call);")));
});

test("el corte pasa por leaveLeg con los avisos de bloqueo, incluido el caso de la pata principal", () => {
  assert.ok(patch.includes("Llamada finalizada: has bloqueado a esta persona."));
  assert.ok(patch.includes("Has bloqueado a esta persona: se ha cortado su conexión."));
  assert.ok(v02Added.some((l) => l.includes("leaveLeg(other,ends?BLOCK_END_MSG:BLOCK_CUT_MSG);")));
  assert.ok(v02Added.some((l) => l.includes("if(mainLeg&&call!==c)say(BLOCK_END_MSG);")));
  // Cortar una pata ya cerrada o ajena es un no-op protegido.
  assert.ok(v02Added.some((l) => l.includes("if(!c||(!c.legs.has(other)&&!c.allowed.has(other)))return;")));
});

test("checkBlockedLegs decide con legsToCut sobre las patas vivas y se detiene si la llamada terminó", () => {
  assert.ok(v02Added.some((l) => l.includes("legsToCut([...c.legs.keys()],blocked)")));
  assert.ok(v02Added.some((l) => l.includes("if(call!==c)break;cutBlockedLeg(other);")));
  assert.ok(v02Added.some((l) => l.includes("await refreshBlocked(true);if(call!==c)return;")));
});

test("la vigilancia reutiliza la lectura de bloqueos existente: ninguna consulta nueva a la base de datos en v02", () => {
  assert.equal(v02Added.filter((l) => l.includes('.from("gyste_blocks")')).length, 0);
  // Ninguna lectura nueva en absoluto: todo pasa por refreshBlocked().
  assert.equal(v02Added.filter((l) => l.includes(".from(")).length, 0);
  assert.ok(v02Added.some((l) => l.includes("refreshBlocked(true)")));
});

test("el parche no elimina ninguna comprobación de bloqueos de r101 ni el temporizador de 45 s", () => {
  for (const s of ["if(isBlocked(peer))", "if(isBlocked(other))return;", "if(isBlocked(g))", "!isBlocked(otherGuest)"]) {
    assert.equal(removed.filter((l) => l.includes(s)).length, 0, `no debe eliminarse: ${s}`);
  }
  assert.equal(removed.filter((l) => l.includes("45000")).length, 0);
  assert.equal(added.filter((l) => l.includes("45000")).length, 0);
});

test("el parche no contiene SQL, ni políticas, ni TURN; el STUN queda intacto", () => {
  assert.ok(!patch.includes("create policy"));
  assert.ok(!patch.includes("realtime.messages"));
  assert.ok(!patch.includes("can_message"));
  assert.ok(!patch.includes("can_contact"));
  assert.equal(added.filter((l) => l.includes("turns:") || l.includes('"turn:')).length, 0);
  assert.equal(removed.filter((l) => l.includes("stun:stun.l.google.com")).length, 0);
  assert.equal(added.filter((l) => l.includes("stun:")).length, 0);
});

// --- Lógica pura del módulo nuevo (código de este paquete) ---

test("BLOCK_WATCH_INTERVAL_MS es de 25 s, dentro del rango pedido (20–30 s)", () => {
  assert.equal(BLOCK_WATCH_INTERVAL_MS, 25000);
  assert.ok(BLOCK_WATCH_INTERVAL_MS >= 20000 && BLOCK_WATCH_INTERVAL_MS <= 30000);
});

test("legsToCut: devuelve solo las patas bloqueadas, en orden, con Set o con array", () => {
  assert.deepEqual(legsToCut(["a", "b", "c"], new Set(["b"])), ["b"]);
  assert.deepEqual(legsToCut(["a", "b", "c"], ["c", "a"]), ["a", "c"]);
  assert.deepEqual(legsToCut(["a", "b"], new Set()), []);
  assert.deepEqual(legsToCut([], new Set(["a"])), []);
});

test("legsToCut: sin duplicados y sin valores que no sean cadenas", () => {
  assert.deepEqual(legsToCut(["a", "a", "b"], ["a", "b"]), ["a", "b"]);
  assert.deepEqual(legsToCut(["a", 42, null, "b"], ["a", "b", 42]), ["a", "b"]);
  assert.deepEqual(legsToCut(null, null), []);
  assert.deepEqual(legsToCut(undefined, "a"), []);
});

test("legsToCut: un bloqueado SIN pata viva nunca se devuelve (la vigilancia no crea patas)", () => {
  assert.deepEqual(legsToCut(["a"], new Set(["zzz-sin-pata"])), []);
});

test("shouldCutLeg: verdadero solo si ese par está bloqueado", () => {
  assert.equal(shouldCutLeg("b", new Set(["b"])), true);
  assert.equal(shouldCutLeg("a", new Set(["b"])), false);
  assert.equal(shouldCutLeg(null, new Set(["b"])), false);
  assert.equal(shouldCutLeg("b", []), false);
});

// Escenario simulado del vigilante periódico, reproduciendo la decisión
// de v02 con la lógica pura: las patas viven en un conjunto, el corte
// (leaveLeg en v02) retira la pata y también la saca de `allowed`, así
// que ninguna señal suya posterior se procesa ni se reconecta.
test("escenario: bloqueo a mitad de llamada de grupo, corte único y sin reconexión", () => {
  const legs = new Set(["dueno", "invitado"]);
  const allowed = new Set(["dueno", "invitado"]);
  const cut = (other) => { legs.delete(other); allowed.delete(other); };
  const tick = (blocked) => {
    const targets = legsToCut([...legs], blocked);
    for (const t of targets) cut(t);
    return targets;
  };
  // Llamada activa, nadie bloqueado: el tick no corta nada.
  assert.deepEqual(tick(new Set()), []);
  // Bloqueo al invitado a mitad de llamada: el siguiente tick corta solo su pata.
  assert.deepEqual(tick(new Set(["invitado"])), ["invitado"]);
  assert.deepEqual([...legs], ["dueno"], "la llamada sigue con el resto");
  // Ticks posteriores con el mismo bloqueo: nada que cortar, sin errores.
  assert.deepEqual(tick(new Set(["invitado"])), []);
  // Sin pata ni allowed, sus señales (restart/offer/answer) se descartan
  // en la guarda de v02 (!c.allowed.has(other)) y nunca se reconecta.
  assert.equal(allowed.has("invitado"), false);
  assert.equal(legs.has("invitado"), false);
  // La llamada termina: sin patas, el tick no corta nada (y en v02
  // finish() limpia el temporizador: ver la prueba estática de finish).
  legs.clear();
  assert.deepEqual(tick(new Set(["dueno"])), []);
});

test("escenario: decisión ante señal de renegociación (restart/offer/answer)", () => {
  // Par bloqueado a mitad de llamada: se corta en vez de renegociar.
  assert.equal(shouldCutLeg("par", new Set(["par"])), true);
  // Par no bloqueado: la señal sigue su curso normal.
  assert.equal(shouldCutLeg("par", new Set(["otro"])), false);
  assert.equal(shouldCutLeg("par", new Set()), false);
});
