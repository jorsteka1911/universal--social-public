// ════════════════════════════════════════════════════════════════════
// GYSTE — Pruebas de RECORRIDO COMPLETO de llamada (Misión
// Definitiva de Llamadas, r107).
//
// Etiquetas honestas:
//   · Las decisiones de señalización y de invitaciones externas se
//     ejecutan contra los módulos puros REALES entregados en este
//     paquete (gyste-call-reconnect-v01.mjs y
//     gyste-call-blockwatch-v01.mjs): eso es REAL.
//   · El servidor (RPC/RLS/CHECK) es el modelo transcrito de
//     modelo-servidor.mjs y el transporte WebRTC es un doble con
//     contadores (pistas y RTCPeerConnection falsos): el recorrido
//     completo es SIMULADO sobre lógica real. El SQL no se ha
//     ejecutado en Postgres y ninguna llamada física se ha hecho:
//     la verificación con dos teléfonos es el PROTOCOLO_FISICO.md,
//     pendiente de ChatGPT.
// ════════════════════════════════════════════════════════════════════
import test from "node:test";
import assert from "node:assert/strict";
import {
  createServer,
  CallError,
  INVITE_TTL_MS,
} from "./modelo-servidor.mjs";
import {
  externalInviteDecision,
  inviteRemainingMs,
  answerDecision,
  planIceRecovery,
  planWatchdog,
  nextFacing,
  createOperationLock,
} from "../gyste-call-reconnect-v01.mjs";
import { legsToCut } from "../gyste-call-blockwatch-v01.mjs";

const A = "aaaaaaaa-0000-4000-8000-000000000001"; // uid menor: ofrece
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const T0 = 1_700_000_000_000;

function fakeTrack(kind) {
  return {
    kind,
    enabled: true,
    stopped: 0,
    stop() {
      this.stopped++;
    },
  };
}
function fakePc() {
  return {
    closed: 0,
    connectionState: "new",
    close() {
      this.closed++;
      this.connectionState = "closed";
    },
  };
}
// Un extremo de llamada modelado: stream local, pc, y su liberación
// (transcribe finish()/leaveLeg() del motor: cerrar pcs y detener
// TODAS las pistas del stream).
function fakeEndpoint(video) {
  const tracks = [fakeTrack("audio")];
  if (video) tracks.push(fakeTrack("video"));
  return {
    tracks,
    pc: fakePc(),
    release() {
      this.pc.close();
      for (const t of this.tracks) t.stop();
    },
    allReleased() {
      return this.pc.closed === 1 && this.tracks.every((t) => t.stopped === 1);
    },
  };
}
function makeServer(rules = "v02", opts = {}) {
  let t = T0;
  const server = createServer({
    rules,
    canContact: opts.canContact || (() => true),
    blocks: opts.blocks || [],
    now: () => t,
  });
  return {
    server,
    advance(ms) {
      t += ms;
      server.setNow(t);
    },
    now: () => t,
  };
}
const throwsCode = (fn, code) =>
  assert.throws(fn, (e) => e instanceof CallError && e.code === code);

// ── Reproducción 1: el defecto del emisor (Misión 1, v01) ───────
test("ANTES (v01): el emisor NO puede leer su propia invitación; DESPUÉS (v02): sí", () => {
  const inv = {
    call_id: "10101010-1010-4101-8101-010101010101",
    caller_id: A,
    recipient_id: B,
    status: "pending",
    expires_at: T0 + INVITE_TTL_MS,
  };
  const v01 = makeServer("v01").server;
  v01.invites.set(inv.call_id, { ...inv });
  // El destinatario sí la lee en v01…
  assert.equal(v01.clientSelectInvite(B, "10101010-1010-4101-8101-010101010101")?.call_id, "10101010-1010-4101-8101-010101010101");
  // …pero el EMISOR no: la fila le es invisible (defecto confirmado
  // por ChatGPT: sin lectura no hay gestión ni cancelación fiable).
  assert.equal(v01.clientSelectInvite(A, "10101010-1010-4101-8101-010101010101"), null);

  const v02 = makeServer("v02").server;
  v02.invites.set(inv.call_id, { ...inv });
  assert.equal(v02.clientSelectInvite(A, "10101010-1010-4101-8101-010101010101")?.call_id, "10101010-1010-4101-8101-010101010101");
  assert.equal(v02.clientSelectInvite(B, "10101010-1010-4101-8101-010101010101")?.call_id, "10101010-1010-4101-8101-010101010101");
  // Y un tercero sigue sin verla.
  assert.equal(
    v02.clientSelectInvite("cccccccc-0000-4000-8000-000000000003", "10101010-1010-4101-8101-010101010101"),
    null,
  );
});

// ── Reproducción 2: kind='call' por cliente frente a vía RPC ────
test("kind='call': el cliente no puede crearlo ni en v01 ni en v02; el RPC sí (v02)", () => {
  const v01 = makeServer("v01").server;
  // Tabla viva: el CHECK lo rechaza directamente.
  throwsCode(
    () => v01.clientInsertNotification(A, { user_id: B, actor_id: A, kind: "call" }),
    "23514",
  );
  const v02 = makeServer("v02").server;
  // Con el CHECK ampliado, la RLS sigue cerrada: tampoco.
  throwsCode(
    () => v02.clientInsertNotification(A, { user_id: B, actor_id: A, kind: "call" }),
    "42501",
  );
  // Escritura directa sobre invitaciones: retirada en v02.
  throwsCode(
    () => v02.clientInsertInvite(A, { call_id: "x", caller_id: A, recipient_id: B }),
    "42501",
  );
  // La vía RPC crea notificación + invitación coherentes, que es
  // exactamente lo que la función push v2.5 espera leer.
  const inv = v02.rpcCreate(A, { recipient_id: B, video: false, call_id: "99999999-9999-4999-8999-999999999999" });
  assert.equal(inv.status, "pending");
  assert.equal(inv.expires_at, T0 + INVITE_TTL_MS); // reloj del servidor
  const read = v02.pushReadCallInvite(inv.notification_id);
  assert.equal(read?.call_id, "99999999-9999-4999-8999-999999999999");
  assert.equal(v02.notifications.length, 1);
  assert.equal(v02.notifications[0].kind, "call");
});

// ── Recorrido completo: voz, aceptación, audio, fin, liberación ─
test("RECORRIDO voz: A llama → B recibe → B acepta → audio ambos → fin → recursos liberados", () => {
  const { server } = makeServer("v02");
  // A llama: nace la invitación por RPC con el call_id del motor.
  const inv = server.rpcCreate(A, { recipient_id: B, video: false, call_id: "11111111-1111-4111-8111-111111111111" });
  // B la recibe (push o Realtime): la decisión de invitación
  // externa con la fila persistida dice "live" y queda el TTL casi
  // entero; nada de 45 s nuevos en B.
  const decision = externalInviteDecision(
    { id: inv.call_id, from: A, video: false, expiresAt: inv.expires_at, status: inv.status },
    T0 + 5000,
  );
  assert.equal(decision.state, "live");
  assert.equal(decision.remainingMs, INVITE_TTL_MS - 5000);
  // B acepta por RPC (solo el destinatario puede).
  assert.equal(server.rpcAccept(B, "11111111-1111-4111-8111-111111111111").status, "accepted");
  throwsCode(() => server.rpcAccept(A, "11111111-1111-4111-8111-111111111111"), "42501");
  // Señalización: A (uid menor) ofrece; la answer de la ronda 0 se
  // acepta según la máquina real de answerDecision.
  assert.deepEqual(
    answerDecision({ offered: true, remoteSet: false, restartRound: 0, answerRound: 0 }),
    { accept: true, reason: "round-match" },
  );
  // Conexión establecida: cada extremo tiene su pista de audio
  // local viva y recibe la remota (audio en ambas direcciones).
  const endA = fakeEndpoint(false);
  const endB = fakeEndpoint(false);
  endA.pc.connectionState = "connected";
  endB.pc.connectionState = "connected";
  assert.equal(endA.tracks[0].stopped, 0);
  assert.equal(endB.tracks[0].stopped, 0);
  // A finaliza: señal "end" y liberación en AMBOS extremos.
  endA.release();
  endB.release();
  assert.ok(endA.allReleased());
  assert.ok(endB.allReleased());
  // La invitación quedó 'accepted': no se puede reutilizar.
  throwsCode(() => server.rpcAccept(B, "11111111-1111-4111-8111-111111111111"), "23514");
});

// ── Recorrido con vídeo y cambio de cámara ──────────────────────
test("RECORRIDO vídeo: invitación de vídeo, cambio de cámara con bloqueo, liberación total", () => {
  const { server } = makeServer("v02");
  const inv = server.rpcCreate(A, { recipient_id: B, video: true, call_id: "22222222-2222-4222-8222-222222222222" });
  assert.equal(inv.video, true);
  server.rpcAccept(B, "22222222-2222-4222-8222-222222222222");
  const endA = fakeEndpoint(true);
  assert.deepEqual(endA.tracks.map((t) => t.kind), ["audio", "video"]);
  // Cambio de cámara: una sola operación en curso (bloqueo real).
  const lock = createOperationLock();
  assert.equal(lock.tryBegin(), true);
  assert.equal(lock.tryBegin(), false); // doble pulsación: rechazada
  assert.equal(nextFacing("user"), "environment");
  lock.end();
  assert.equal(lock.tryBegin(), true);
  lock.end();
  endA.release();
  assert.ok(endA.allReleased()); // audio Y vídeo detenidos
});

// ── Rechazo ─────────────────────────────────────────────────────
test("Rechazo: B rechaza por RPC; A recibe el fin y libera; nada queda pendiente", () => {
  const { server } = makeServer("v02");
  server.rpcCreate(A, { recipient_id: B, video: false, call_id: "33333333-3333-4333-8333-333333333333" });
  // El emisor no puede rechazar por B; el destinatario sí.
  throwsCode(() => server.rpcReject(A, "33333333-3333-4333-8333-333333333333"), "42501");
  assert.equal(server.rpcReject(B, "33333333-3333-4333-8333-333333333333").status, "rejected");
  const endA = fakeEndpoint(false);
  endA.release();
  assert.ok(endA.allReleased());
  // Una invitación rechazada no se puede aceptar después.
  throwsCode(() => server.rpcAccept(B, "33333333-3333-4333-8333-333333333333"), "23514");
  // Y B, si abre el aviso push tarde, ve "not_live" (no conecta).
  const inv = server.getInvite("33333333-3333-4333-8333-333333333333");
  assert.equal(
    externalInviteDecision(
      { id: inv.call_id, from: A, video: false, expiresAt: inv.expires_at, status: inv.status },
      T0 + 1000,
    ).state,
    "not_live",
  );
});

// ── Cancelación por el emisor (el flujo que el defecto rompía) ──
test("Cancelación: A cancela SU invitación por RPC; B la ve cancelada y no conecta", () => {
  const { server } = makeServer("v02");
  server.rpcCreate(A, { recipient_id: B, video: false, call_id: "44444444-4444-4444-8444-444444444444" });
  // El destinatario no puede cancelar; el emisor sí (v02).
  throwsCode(() => server.rpcCancel(B, "44444444-4444-4444-8444-444444444444"), "42501");
  assert.equal(server.rpcCancel(A, "44444444-4444-4444-8444-444444444444").status, "cancelled");
  const inv = server.getInvite("44444444-4444-4444-8444-444444444444");
  assert.equal(
    externalInviteDecision(
      { id: inv.call_id, from: A, video: false, expiresAt: inv.expires_at, status: inv.status },
      T0 + 2000,
    ).state,
    "not_live",
  );
  // Tras cancelar, A puede volver a llamar (sin duplicados).
  const inv2 = server.rpcCreate(A, { recipient_id: B, video: false, call_id: "45454545-4545-4454-8454-545454545454" });
  assert.equal(inv2.status, "pending");
});

// ── Caducidad: nadie se queda en «Llamando…» ────────────────────
test("Caducidad: a los 45 s del servidor la invitación muere en ambos extremos", () => {
  const { server, advance, now } = makeServer("v02");
  const inv = server.rpcCreate(A, { recipient_id: B, video: false, call_id: "55555555-5555-4555-8555-555555555555" });
  advance(INVITE_TTL_MS + 1000);
  // El temporizador derivado de exp en A ya venció (0 restantes).
  assert.equal(inviteRemainingMs(inv.expires_at, now()), 0);
  // B intenta aceptar tarde: el RPC la asienta 'expired' y avisa.
  throwsCode(() => server.rpcAccept(B, "55555555-5555-4555-8555-555555555555"), "23514");
  assert.equal(server.getInvite("55555555-5555-4555-8555-555555555555").status, "expired");
  // La decisión externa de B: si la fila aún dice 'pending' pero su
  // expires_at ya pasó → "expired"; si el barrido ya la asentó como
  // 'expired' → "not_live". En ambos casos: llamada perdida, no se
  // crea ninguna llamada.
  assert.equal(
    externalInviteDecision(
      { id: inv.call_id, from: A, video: false, expiresAt: inv.expires_at, status: "pending" },
      now(),
    ).state,
    "expired",
  );
  assert.equal(
    externalInviteDecision(
      { id: inv.call_id, from: A, video: false, expiresAt: inv.expires_at, status: "expired" },
      now(),
    ).state,
    "not_live",
  );
  // Y el barrido del RPC libera el par: A puede llamar de nuevo.
  assert.equal(
    server.rpcCreate(A, { recipient_id: B, video: false, call_id: "56565656-5656-4656-8656-565656565656" }).status,
    "pending",
  );
});

// ── Duplicadas ──────────────────────────────────────────────────
test("Duplicada: una segunda invitación viva A→B se rechaza; solo nace una notificación", () => {
  const { server } = makeServer("v02");
  server.rpcCreate(A, { recipient_id: B, video: false, call_id: "66666666-6666-4666-8666-666666666666" });
  throwsCode(
    () => server.rpcCreate(A, { recipient_id: B, video: true, call_id: "67676767-6767-4676-8676-767676767676" }),
    "23505",
  );
  assert.equal(server.notifications.length, 1);
  // La inversa (B→A) es otra pareja ordenada: permitida.
  assert.equal(
    server.rpcCreate(B, { recipient_id: A, video: false, call_id: "68686868-6868-4686-8686-868686868686" }).status,
    "pending",
  );
});

// ── Bloqueo bilateral y can_contact en la creación ──────────────
test("Creación denegada: bloqueo en cualquier sentido o can_contact falso", () => {
  const b1 = makeServer("v02", { blocks: [`${A}>${B}`] }).server;
  throwsCode(() => b1.rpcCreate(A, { recipient_id: B }), "42501");
  const b2 = makeServer("v02", { blocks: [`${B}>${A}`] }).server;
  throwsCode(() => b2.rpcCreate(A, { recipient_id: B }), "42501");
  const b3 = makeServer("v02", { canContact: () => false }).server;
  throwsCode(() => b3.rpcCreate(A, { recipient_id: B }), "42501");
  assert.equal(b1.notifications.length + b2.notifications.length + b3.notifications.length, 0);
});

// ── Bloqueo a mitad de llamada (módulo real de vigilancia) ──────
test("Bloqueo a mitad de llamada: legsToCut corta solo las patas de bloqueados", () => {
  assert.deepEqual(legsToCut([B], new Set([B])), [B]);
  assert.deepEqual(legsToCut([B], new Set()), []);
  assert.deepEqual(legsToCut([], new Set([B])), []);
});

// ── Pérdida de conexión y reconexión supervisada ────────────────
test("Reconexión: plan del oferente, answer de la ronda 1 aceptada, watchdog coherente", () => {
  // A (uid menor) es quien reinicia; B espera.
  assert.deepEqual(planIceRecovery({ selfId: A, peerId: B, restarts: 0 }), {
    action: "restart",
    delayMs: 2500,
  });
  assert.equal(planIceRecovery({ selfId: B, peerId: A, restarts: 0 }).action, "wait");
  assert.equal(planIceRecovery({ selfId: A, peerId: B, restarts: 3 }).action, "giveup");
  // La answer del reinicio (ronda 1) se acepta; la de la ronda 0 ya
  // es vieja y se descarta (la corrección 001-B de r106).
  assert.equal(
    answerDecision({ offered: true, remoteSet: false, restartRound: 1, answerRound: 1 }).accept,
    true,
  );
  assert.equal(
    answerDecision({ offered: true, remoteSet: false, restartRound: 1, answerRound: 0 }).accept,
    false,
  );
  // Watchdog: conectado → parar; oferente con intentos → reintentar;
  // sin intentos → abandonar (nunca un bucle silencioso).
  assert.equal(planWatchdog({ connectionState: "connected", restarts: 1, offerer: true }).action, "stop");
  assert.equal(planWatchdog({ connectionState: "failed", restarts: 1, offerer: true }).action, "retry");
  assert.equal(planWatchdog({ connectionState: "failed", restarts: 3, offerer: true }).action, "giveup");
});

// ── Permisos denegados (transcripción del flujo de start()) ─────
test("Permisos denegados: la invitación nace y se cancela al fallar getUserMedia; B nunca conecta", () => {
  const { server } = makeServer("v02");
  // start() del motor: crea la llamada → dispara gyste-call-start
  // (nace la invitación por RPC) → media() pide permisos.
  const inv = server.rpcCreate(A, { recipient_id: B, video: true, call_id: "77777777-7777-4777-8777-777777777777" });
  assert.equal(inv.status, "pending");
  // getUserMedia lanza (permiso denegado): start() captura y llama
  // a finish(..., true) → gyste-call-end → RPC de cancelación.
  assert.equal(server.rpcCancel(A, "77777777-7777-4777-8777-777777777777").status, "cancelled");
  // B jamás crea llamada: su decisión con la fila persistida es
  // "not_live".
  assert.equal(
    externalInviteDecision(
      { id: "77777777-7777-4777-8777-777777777777", from: A, video: true, expiresAt: inv.expires_at, status: "cancelled" },
      T0 + 500,
    ).state,
    "not_live",
  );
});

// ── App en segundo plano / cerrada: decisión de invitación ──────
test("Invitación externa: datos inválidos no crean llamada; viva sí, con el tiempo restante real", () => {
  assert.equal(
    externalInviteDecision({ id: "no-uuid", from: A, video: false, expiresAt: T0 + 9000 }, T0).state,
    "invalid",
  );
  assert.equal(
    externalInviteDecision(
      { id: "88888888-8888-4888-8888-888888888888", from: A, video: false, expiresAt: T0 + 9000, status: "pending" },
      T0,
    ).state,
    "live",
  );
  // Sin status (la consulta a la tabla falló): manda expiresAt —
  // degradación documentada, nunca un dato inventado.
  const d = externalInviteDecision(
    { id: "88888888-8888-4888-8888-888888888888", from: A, video: false, expiresAt: T0 + 9000 },
    T0,
  );
  assert.equal(d.state, "live");
  assert.equal(d.remainingMs, 9000);
});
