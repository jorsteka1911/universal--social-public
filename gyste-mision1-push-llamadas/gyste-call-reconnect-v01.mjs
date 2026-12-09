// Pure helpers for gyste-calls-v02.mjs (r101): ICE recovery planning,
// camera facing toggle and connection-diagnostics summarising.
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

export function nextFacing(current) {
  return current === "user" ? "environment" : "user";
}

// Summarise one RTCPeerConnection's stats. `entries` is a plain array
// of stat-like objects (RTCStats dictionaries). Picks the nominated /
// succeeded candidate pair and reads its local/remote candidate types,
// round-trip time and packets lost. Missing data stays null: the
// diagnostics must show what the browser actually reports, no more.
export function summarizeStats(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const byId = new Map(
    list.filter((e) => e && typeof e.id === "string").map((e) => [e.id, e]),
  );
  const pairs = list.filter((e) => e && e.type === "candidate-pair");
  const pair =
    pairs.find((p) => p.nominated && p.state === "succeeded") ||
    pairs.find((p) => p.state === "succeeded") ||
    pairs.find((p) => p.nominated) ||
    pairs[0] ||
    null;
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
  return {
    pairState,
    localType,
    remoteType,
    rttMs,
    packetsLost,
    hasRelay: localType === "relay" || remoteType === "relay",
  };
}

// Human-readable diagnostics lines (Spanish) for one leg.
export function diagLines(label, s) {
  const lines = [label + " · ICE: " + (s.pairState || "sin datos")];
  lines.push("Candidato local: " + (s.localType || "—") + " · remoto: " + (s.remoteType || "—"));
  if (s.rttMs !== null) lines.push("Retardo (RTT): " + s.rttMs + " ms");
  if (s.packetsLost !== null) lines.push("Paquetes perdidos: " + s.packetsLost);
  lines.push(
    s.hasRelay
      ? "Hay candidato relay: el tráfico pasa por un servidor TURN."
      : "Sin relay: no hay TURN configurado. Si los candidatos son host/srflx y no conecta en una red restrictiva, probablemente haga falta TURN (decisión pendiente).",
  );
  return lines;
}

// ---- Misión 1 (push): invitaciones externas (las que llegan por
// notificación push con GYSTE cerrado). La invitación trae UNA sola
// fecha de caducidad absoluta, expiresAt, fijada por quien llama
// (ERROR 003): quien la recibe NO reinicia su propio temporizador de
// 45 s; usa el tiempo que quede hasta expiresAt, y si ya pasó, la
// invitación es una llamada perdida y NUNCA se conecta.
// ERROR 004: la invitación además está PERSISTIDA en el servidor
// (gyste_call_invites) y la app la consulta con su sesión al abrir el
// aviso; si trae invite.status y no es "pending" (ya aceptada,
// rechazada, cancelada o marcada caducada), la invitación ya no está
// vigente aunque no haya pasado expiresAt → "not_live". Sin status
// (la consulta no fue posible), manda solo expiresAt: degradación
// documentada, nunca un dato inventado.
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
