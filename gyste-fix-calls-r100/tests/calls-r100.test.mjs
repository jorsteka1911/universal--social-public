// Prueba estática del parche r100 (llamadas: v02 para 1:1 + puerta de
// señalización), sobre la base r98.
// No ejecuta código de GYSTE: solo lee el texto del parche y del SQL y
// comprueba que contiene exactamente los cambios esperados, que el panel
// tiene los 16 elementos que exige v02, que la puerta se cablea con el
// formato que la puerta entiende, y que no se toca lo que ya funciona
// (STUN, temporizador de 45 s, canal privado, SQL de autorización).
// Uso: node --test tests/calls-r100.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = dirname(fileURLToPath(import.meta.url));
const patch = readFileSync(join(dir, "..", "gyste-calls-r100.patch"), "utf8");
const sql = readFileSync(
  join(dir, "..", "gyste-call-v1-authorization.sql"),
  "utf8",
);
// Líneas añadidas por el parche (sin contar las cabeceras +++).
const added = patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
// Líneas eliminadas por el parche (sin contar las cabeceras ---).
const removed = patch.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));

test("el parche actualiza la meta a r100", () => {
  assert.ok(patch.includes('+<meta name="gyste-build" content="2026-12-09-calls-r100">'));
  assert.ok(patch.includes('-<meta name="gyste-build" content="2026-12-09-reel-seek-r98">'));
});

test("el parche toca exactamente index.html y gyste-calls-v02.mjs, en 7 hunks", () => {
  assert.ok(patch.includes("--- a/index.html"));
  assert.ok(patch.includes("+++ b/index.html"));
  assert.ok(patch.includes("--- a/gyste-calls-v02.mjs"));
  assert.ok(patch.includes("+++ b/gyste-calls-v02.mjs"));
  const hunks = patch.match(/^@@ /gm) || [];
  assert.equal(hunks.length, 7, "se esperaban 7 hunks (3 en index.html, 4 en v02)");
});

test("el parche retira el script de v01 y no añade ninguna referencia a v01", () => {
  assert.ok(patch.includes('-<script src="/gyste-calls-v01.js?v=90"></script>'));
  assert.equal(added.filter((l) => l.includes("gyste-calls-v01")).length, 0);
  assert.equal(added.filter((l) => l.includes("mountGysteCalls")).length, 0);
});

test("el parche retira el botón de modo grupal y su host copiado", () => {
  // groupToggle y groupHost solo existían para el modo grupal; con v02
  // montado directamente en el panel ya no hacen falta.
  assert.equal(removed.filter((l) => l.includes("groupToggle")).length, 2);
  assert.equal(removed.filter((l) => l.includes("groupHost")).length, 2);
  assert.equal(added.filter((l) => l.includes("groupToggle")).length, 0);
  assert.equal(added.filter((l) => l.includes("groupHost")).length, 0);
  assert.equal(added.filter((l) => l.includes("callBusy")).length, 0);
});

test("el panel nuevo tiene los 16 elementos que exige mountGroupCalls", () => {
  // v02 hace $(n) = host.querySelector("[data-call-"+n+"]") y usa
  // .hidden/.textContent/.srcObject sin comprobar null: si falta uno,
  // ui() rompe con TypeError. El panel de r98 solo tenía 10.
  const panel = added.filter((l) => l.includes("gyste-chat-calls"));
  assert.equal(panel.length, 1, "se esperaba una línea añadida del panel");
  const need = ["status", "audio", "video", "accept", "reject", "end", "mute", "cam",
    "local", "remote", "add", "pick", "approve", "deny", "extra", "note"];
  for (const n of need) assert.ok(panel[0].includes(`data-call-${n}`), `falta data-call-${n}`);
});

test("el montaje 1:1 usa v02 con las mismas opciones que el modo grupal", () => {
  assert.ok(patch.includes("const callOptions={db,uid,peer:target,host:callPanel,valid:()=>valid()&&!callPanel.hidden};"));
  const mount = added.filter((l) => l.includes('import("/gyste-calls-v02.mjs")'));
  assert.equal(mount.length, 1);
  assert.ok(mount[0].includes("mod.mountGysteGroupCalls(callOptions)"));
  assert.ok(mount[0].includes("No se pudo cargar el motor de llamadas (v02)"));
  assert.ok(mount[0].includes("No se pudo iniciar el canal privado de llamadas."));
});

test("v02 importa la puerta de señalización desde su ruta en el repo", () => {
  assert.ok(added.some((l) => l.includes("import {createCallSignalGate} from './gyste-call-signal-gate.mjs';")));
});

test("cada pata crea su puerta con el rol según quién ofrece (uid menor)", () => {
  // La puerta acepta una sola descripción y exige la dirección correcta:
  // el que ofrece (uid menor) recibe "answer" (role caller); el otro
  // recibe "offer" (role callee).
  const leg = added.filter((l) => l.includes("gate:createCallSignalGate"));
  assert.equal(leg.length, 1);
  assert.ok(leg[0].includes('selfId:uid,peerId:other,callId:c.id,role:uid<other?"caller":"callee"'));
});

test("send() añade un id único por señal solo a offer/answer/ice", () => {
  // La puerta exige id único por señal (seen) y rechaza repeticiones;
  // v02 reutilizaba el id de la llamada en todas las señales, así que
  // sin este cambio la puerta rechazaría la segunda señal.
  const send = added.filter((l) => l.includes("sid:crypto.randomUUID()"));
  assert.equal(send.length, 1);
  assert.ok(send[0].includes('(kind==="offer"||kind==="answer"||kind==="ice")?{sid:crypto.randomUUID()}:{}'));
  assert.ok(send[0].includes('event:"group-v2"'));
});

test("receive() valida offer/answer/ice con la puerta antes de procesarlas", () => {
  const gate = added.filter((l) => l.includes("l.gate.accept("));
  assert.equal(gate.length, 1);
  // La puerta solo conoce offer/answer/candidate/hangup: "ice" se traduce
  // a "candidate"; invite/accept/ready/end/propose/approve/commit/left/
  // cancel-add NO pasan por la puerta (los validan las reglas propias
  // de v02 y el canal privado) y "end" no se bloquea nunca para que una
  // llamada siempre se pueda terminar.
  assert.ok(gate[0].includes('p.kind==="offer"||p.kind==="answer"||p.kind==="ice"'));
  assert.ok(gate[0].includes('kind:p.kind==="ice"?"candidate":p.kind'));
  assert.ok(gate[0].includes("callId:c.id,from:other,to:uid"));
  assert.ok(gate[0].includes('id:typeof p.sid==="string"?p.sid:""'));
  assert.ok(gate[0].includes("sdp:p.sdp,candidate:p.candidate"));
  assert.ok(gate[0].includes("Señal de llamada rechazada. Comprueba que los dos usáis la misma versión de Gyste."));
});

test("el aviso de puerta rechazada solo se muestra una vez por llamada", () => {
  assert.ok(patch.includes("gateWarned:false"));
  assert.ok(patch.includes("if(!c.gateWarned){c.gateWarned=true;"));
});

test("el parche NO añade TURN ni cambia el STUN ni el temporizador de 45 s", () => {
  assert.equal(added.filter((l) => l.includes("turns:")).length, 0);
  assert.equal(added.filter((l) => l.includes('"turn:')).length, 0);
  // El STUN de Google sigue en la línea de la pata (sin cambios).
  assert.ok(patch.includes('stun:stun.l.google.com:19302'));
  assert.ok(patch.includes("setTimer(c,ms=45000)"));
});

test("el SQL de autorización activa RLS y no depende de can_message", () => {
  assert.ok(sql.includes("alter table realtime.messages enable row level security;"));
  assert.ok(sql.includes('"gyste_call_select"'));
  assert.ok(sql.includes('"gyste_call_insert"'));
  // Las sentencias ejecutables no deben mencionar can_message (no existe
  // en ningún archivo del repo): la cabecera sí lo nombra, solo para
  // explicar por qué NO se usa el SQL de la rama.
  const code = sql.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
  assert.ok(!code.includes("can_message"), "el SQL ejecutable no debe depender de can_message");
  assert.ok(!code.includes("call_topic_allowed"));
  assert.ok(sql.includes("NO contiene \"ALTER TABLE realtime.messages ENABLE ROW LEVEL"));
});
