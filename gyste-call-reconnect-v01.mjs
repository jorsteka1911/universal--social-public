// Pure helpers for gyste-calls-v02.mjs (r101): ICE recovery planning,
// camera facing toggle and connection-diagnostics summarising.
// r105 audit (errors 001/001-B/002/003/006): restart supervision watchdog,
// answer-acceptance state machine (001-B),
// planning, an in-flight operation lock for the camera flip, the
// single invitation deadline, and transport-selected candidate pair
// diagnostics.
// No browser or Supabase APIs here: every function takes plain data and
// returns plain data, so the logic can be unit-tested on its own.

// At most 3 ICE restarts per leg; then the leg is given up (no loops).
export const ICE_MAX_RESTARTS = 3;
// Backoff between restart attempts, in milliseconds.
const RESTART_DELAYS = [2500, 5000, 10000];
// How long the non-offering side waits for the peer's restart before
// giving the leg up.
const ANSWERER_WAIT_MS = 25000;

export function iceRestartDelay(attempt) {
  const n = Number.isInteger(attempt) && attempt > 0 ? attempt : 0;
  return RESTART_DELAYS[Math.min(n, RESTART_DELAYS.length - 1)];
}

// Only the offering side restarts ICE. In v02 the offering side is the
// smaller uid (it is the side that creates offers), so both ends agree
// on who restarts without any extra negotiation, and offers never cross.
export function restartsIce(selfId, peerId) {
  return typeof selfId === "string" && typeof peerId === "string" && selfId < peerId;
}

// Decide what to do when a leg's connection drops.
// restarts: how many restarts this leg has already attempted.
// Returns {action: "restart" | "wait" | "giveup", delayMs}.
export function planIceRecovery({ selfId, peerId, restarts }) {
  const n = Number.isInteger(restarts) && restarts > 0 ? restarts : 0;
  if (n >= ICE_MAX_RESTARTS) return { action: "giveup", delayMs: 0 };
  if (restartsIce(selfId, peerId)) return { action: "restart", delayMs: iceRestartDelay(n) };
  return { action: "wait", delayMs: ANSWERER_WAIT_MS };
}

// Supervision window for one restart attempt: how long to wait after
// an attempt was sent before checking whether the leg came back. It
// is the backoff that would precede the NEXT attempt, so supervised
// attempts stay spaced exactly as planIceRecovery spaced them.
export function supervisionDelayMs(restartsDone) {
  return iceRestartDelay(restartsDone);
}

// Decide what a fired supervision watchdog does (error 001).
// connectionState: the leg's current RTCPeerConnection state.
// restarts: restarts already attempted on this leg.
// offerer: true on the side that restarts ICE (uid menor).
//  - "stop":   the leg is connected; nothing left to supervise.
//  - "retry":  offering side with attempts left: run the recovery
//              plan again. This is what guarantees attempts 2 and 3
//              happen even if no further connectionstatechange ever
//              fires after a sent offer (the pc may already sit in
//              "failed", so no new event is generated).
//  - "giveup": no attempts left, or the waiting side's window for the
//              peer's announced restart elapsed: end the leg visibly.
export function planWatchdog({ connectionState, restarts, offerer }) {
  if (connectionState === "connected") return { action: "stop" };
  const n = Number.isInteger(restarts) && restarts > 0 ? restarts : 0;
  if (offerer && n < ICE_MAX_RESTARTS) return { action: "retry" };
  return { action: "giveup" };
}

// A tiny in-flight operation lock (error 002, camera flip).
// tryBegin() returns false while another operation holds the lock, so
// two overlapping flips can never interleave their getUserMedia /
// replaceTrack awaits. The holder must call end() (finally).
export function createOperationLock() {
  let held = false;
  return {
    tryBegin() {
      if (held) return false;
      held = true;
      return true;
    },
    end() {
      held = false;
    },
    active() {
      return held;
    },
  };
}

// One single invitation deadline (error 003). Whoever creates an
// invitation stamps it with expiresAt (their clock, ms epoch); every
// device derives its timers from that same instant and never starts
// a fresh 45 s of its own. Agreed semantics, reused verbatim by the
// push invitation work (Mission 1): the invite payload carries
// `exp` (ms epoch); a receiver whose remaining time is <= 0 treats
// the invitation as expired and does not connect; accepting does not
// extend the deadline; group guest invitations get their own `exp`
// stamped when they are sent.
export const INVITE_TTL_MS = 45000;

export function inviteDeadline(now) {
  const t = typeof now === "number" && Number.isFinite(now) ? now : Date.now();
  return t + INVITE_TTL_MS;
}

// Milliseconds left until expiresAt; 0 when already expired, and 0
// when expiresAt is not a finite number: an invitation without a
// valid deadline is treated as expired, never as a fresh 45 s.
export function inviteRemainingMs(expiresAt, now) {
  if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt)) return 0;
  const t = typeof now === "number" && Number.isFinite(now) ? now : Date.now();
  return Math.max(0, expiresAt - t);
}

// Decide whether an incoming answer may be applied to a leg
// (error 001-B). The pre-fix state machine was broken: restartLeg
// reset offered=false before sending the restart offer and never set
// it back, while the receive guard required offered===true, so the
// valid answer to a restart offer was ALWAYS dropped and the
// reconnection could never complete. Inputs:
//  - offered: the leg has an outstanding local offer awaiting answer.
//  - remoteSet: a remote description is already applied (a second
//    answer must not overwrite it).
//  - restartRound: the leg's current negotiation round (0 = initial).
//  - answerRound: the round echoed in the answer payload, or null
//    when the payload carries none (builds from before this fix).
//    A round-less answer is only acceptable for the initial
//    negotiation; after a restart it is stale by definition.
export function answerDecision({ offered, remoteSet, restartRound, answerRound }) {
  if (!offered) return { accept: false, reason: "no-outstanding-offer" };
  if (remoteSet) return { accept: false, reason: "already-set" };
  const current = Number.isInteger(restartRound) && restartRound > 0 ? restartRound : 0;
  if (answerRound === null || answerRound === undefined) {
    return current === 0
      ? { accept: true, reason: "initial" }
      : { accept: false, reason: "stale-round" };
  }
  if (!Number.isInteger(answerRound) || answerRound < 0) {
    return { accept: false, reason: "bad-round" };
  }
  return answerRound === current
    ? { accept: true, reason: "round-match" }
    : { accept: false, reason: "stale-round" };
}

export function nextFacing(current) {
  return current === "user" ? "environment" : "user";
}

// Summarise one RTCPeerConnection's stats. `entries` is a plain array
// of stat-like objects (RTCStats dictionaries). Error 006 fix: the
// pair the transport actually selected wins — the RTCStats
// "transport" entry carries selectedCandidatePairId, and only when
// that is missing do we fall back to a nominated/succeeded pair. The
// summary says which case it is (pairSource: "selected" |
// "nominated" | "available" | null), so a merely available pair is
// never presented as the pair in use, and relay is only reported for
// a pair that is actually in use. Missing data stays null: the
// diagnostics must show what the browser actually reports, no more.
export function summarizeStats(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const byId = new Map(
    list.filter((e) => e && typeof e.id === "string").map((e) => [e.id, e]),
  );
  const pairs = list.filter((e) => e && e.type === "candidate-pair");
  let pair = null;
  let pairSource = null;
  const transport = list.find(
    (e) => e && e.type === "transport" && typeof e.selectedCandidatePairId === "string",
  );
  if (transport) {
    const selected = byId.get(transport.selectedCandidatePairId);
    if (selected && selected.type === "candidate-pair") {
      pair = selected;
      pairSource = "selected";
    }
  }
  if (!pair) {
    pair =
      pairs.find((p) => p.nominated && p.state === "succeeded") ||
      pairs.find((p) => p.state === "succeeded") ||
      pairs.find((p) => p.nominated) ||
      null;
    if (pair) pairSource = "nominated";
  }
  if (!pair && pairs.length) {
    pair = pairs[0];
    pairSource = "available";
  }
  let localType = null;
  let remoteType = null;
  let rttMs = null;
  let pairState = null;
  if (pair) {
    pairState = typeof pair.state === "string" ? pair.state : null;
    const local = byId.get(pair.localCandidateId);
    const remote = byId.get(pair.remoteCandidateId);
    localType = typeof local?.candidateType === "string" ? local.candidateType : null;
    remoteType = typeof remote?.candidateType === "string" ? remote.candidateType : null;
    if (
      typeof pair.currentRoundTripTime === "number" &&
      Number.isFinite(pair.currentRoundTripTime)
    ) {
      rttMs = Math.round(pair.currentRoundTripTime * 1000);
    }
  }
  let packetsLost = null;
  for (const type of ["remote-inbound-rtp", "inbound-rtp"]) {
    const found = list.filter(
      (e) =>
        e &&
        e.type === type &&
        typeof e.packetsLost === "number" &&
        Number.isFinite(e.packetsLost),
    );
    if (found.length) {
      packetsLost = found.reduce((sum, e) => sum + e.packetsLost, 0);
      break;
    }
  }
  // Relay only counts when the pair is actually in use (selected or
  // nominated AND succeeded). An available-but-unused relay candidate
  // proves nothing about this connection, and the absence of relay in
  // a pair that is not in use proves nothing either (error 006).
  const inUse = !!pair && pairSource !== "available" && pairState === "succeeded";
  return {
    pairState,
    pairSource,
    localType,
    remoteType,
    rttMs,
    packetsLost,
    hasRelay: inUse && (localType === "relay" || remoteType === "relay"),
    relayKnown: inUse,
  };
}

// Human-readable diagnostics lines (Spanish) for one leg.
export function diagLines(label, s) {
  const sourceText =
    s.pairSource === "selected"
      ? "par seleccionado por el transporte"
      : s.pairSource === "nominated"
        ? "par nominado (el transporte no confirmó la selección)"
        : s.pairSource === "available"
          ? "par disponible, aún sin seleccionar"
          : "sin par de candidatos";
  const lines = [label + " · ICE: " + (s.pairState || "sin datos") + " · " + sourceText];
  lines.push("Candidato local: " + (s.localType || "—") + " · remoto: " + (s.remoteType || "—"));
  if (s.rttMs !== null) lines.push("Retardo (RTT): " + s.rttMs + " ms");
  if (s.packetsLost !== null) lines.push("Paquetes perdidos: " + s.packetsLost);
  if (!s.relayKnown) {
    lines.push("Sin par en uso: con estos datos no se puede valorar si hace falta TURN.");
  } else if (s.hasRelay) {
    lines.push("El par en uso es relay: el tráfico pasa por un servidor TURN.");
  } else {
    lines.push(
      "El par en uso no es relay: esta conexión no usa TURN. Que no aparezca relay en el par en uso no demuestra por sí solo que haga falta contratarlo (decisión pendiente, con la tabla de redes del protocolo).",
    );
  }
  return lines;
}

// ---- Invitaciones externas (las que llegan por notificación push
// con GYSTE cerrado; origen: Misión 1, integrado en la entrega
// definitiva r107). La invitación trae UNA sola fecha de caducidad
// absoluta, expiresAt, sellada por el SERVIDOR (el RPC
// gyste_call_invite_create la fija con su reloj al crearla): quien
// la recibe NO reinicia su propio temporizador de 45 s; usa el
// tiempo que quede hasta expiresAt, y si ya pasó, la invitación es
// una llamada perdida y NUNCA se conecta. La invitación además está
// PERSISTIDA en el servidor (gyste_call_invites) y la app la
// consulta con su sesión al abrir el aviso; si trae invite.status y
// no es "pending" (ya aceptada, rechazada, cancelada o marcada
// caducada), la invitación ya no está vigente aunque no haya pasado
// expiresAt → "not_live". Sin status (la consulta no fue posible),
// manda solo expiresAt: degradación documentada, nunca un dato
// inventado.
// invite: {id, from, video, expiresAt, status?} (expiresAt en ms).
// Devuelve "invalid" (datos que no cuadran: no se usa), "not_live"
// (ya resuelta en el servidor), "expired" (llamada perdida) o "live"
// (sigue viva, con remainingMs > 0).
export function externalInviteDecision(invite, nowMs) {
  const uuid = (x) =>
    typeof x === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
  if (
    !invite || !uuid(invite.id) || !uuid(invite.from) ||
    typeof invite.video !== "boolean" ||
    !Number.isFinite(invite.expiresAt) || !Number.isFinite(nowMs)
  ) {
    return { state: "invalid", remainingMs: 0 };
  }
  if (
    typeof invite.status === "string" && invite.status !== "pending"
  ) {
    return { state: "not_live", remainingMs: 0 };
  }
  const remainingMs = invite.expiresAt - nowMs;
  if (remainingMs <= 0) return { state: "expired", remainingMs: 0 };
  return { state: "live", remainingMs };
}
