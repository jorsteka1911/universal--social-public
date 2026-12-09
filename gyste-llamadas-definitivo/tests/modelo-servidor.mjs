// ════════════════════════════════════════════════════════════════════
// GYSTE — Modelo ejecutable de las reglas del servidor de
// invitaciones de llamada, transcrito fielmente de:
//   · v01 (Misión 1): push-call-invites-v01.sql — CHECK de kinds SIN
//     'call' (hecho confirmado por ChatGPT sobre la tabla viva),
//     SELECT solo destinatario, INSERT/UPDATE directos del cliente
//     con trigger de guarda.
//   · v02 (definitiva): gyste-call-invites-definitivo-v02.sql —
//     kinds CON 'call', SELECT de ambas partes, SIN escritura
//     directa, ciclo de vida solo por RPC SECURITY DEFINER con
//     can_contact real y bloqueo bilateral, caducidad sellada por
//     el reloj del servidor.
// Es una TRANSCRIPCIÓN para pruebas de lógica (etiqueta SIMULADA):
// el SQL no se ha ejecutado en Postgres en este entorno.
// ════════════════════════════════════════════════════════════════════

export const KINDS_V01 = ["follow", "comment", "like", "message"];
export const KINDS_V02 = [...KINDS_V01, "call"];
export const INVITE_TTL_MS = 45000; // el interval '45 seconds' del RPC

export class CallError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const err = (code, msg) => new CallError(code, msg);

// rules: "v01" | "v02". canContact: (fromUid, otherId) => boolean
// (transcribe gyste_private.can_contact(other_id) evaluado para el
// llamante). blocks: iterable de "blocker>blocked".
// now: reloj del servidor inyectable (ms epoch).
export function createServer({ rules, canContact, blocks = [], now }) {
  const kinds = rules === "v01" ? KINDS_V01 : KINDS_V02;
  const blockSet = new Set(blocks);
  const notifications = [];
  const invites = new Map(); // call_id -> invite
  let seq = 0;
  const uuid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

  const blockedEitherWay = (a, b) =>
    blockSet.has(a + ">" + b) || blockSet.has(b + ">" + a);

  function getInvite(callId) {
    return invites.get(callId) || null;
  }

  // Visibilidad SELECT (la política): v01 solo el destinatario;
  // v02 emisor y destinatario.
  function selectVisible(inv, uid) {
    if (!inv) return false;
    return rules === "v01"
      ? inv.recipient_id === uid
      : inv.recipient_id === uid || inv.caller_id === uid;
  }

  return {
    notifications,
    invites,
    now,
    setNow(t) {
      now = () => t;
    },
    getInvite,
    clientSelectInvite(uid, callId) {
      const inv = getInvite(callId);
      return selectVisible(inv, uid) ? inv : null;
    },

    // Inserción directa del cliente en gyste_notifications.
    // v01 (tabla viva): el CHECK rechaza 'call' antes que nada.
    // v02: el CHECK admite 'call', pero NINGUNA política concede
    // INSERT al cliente → RLS lo deniega igual. En ambas: el
    // cliente no puede crear notificaciones de llamada.
    clientInsertNotification(uid, { user_id, actor_id, kind }) {
      if (!kinds.includes(kind)) {
        throw err("23514", `check_violation: kind '${kind}' no admitido`);
      }
      throw err("42501", "rls_denied: sin política INSERT para el cliente");
    },

    // Inserción directa en gyste_call_invites (la vía de la Misión
    // 1). v01: política caller_id = auth.uid(). v02: retirada.
    clientInsertInvite(uid, row) {
      if (rules === "v02") {
        throw err("42501", "rls_denied: escritura directa retirada en v02");
      }
      if (row.caller_id !== uid || row.recipient_id === uid) {
        throw err("42501", "rls_denied: política INSERT v01");
      }
      const inv = { status: "pending", ...row };
      invites.set(inv.call_id, inv);
      return inv;
    },

    // UPDATE directo (la vía de la Misión 1 para resolver/cancelar).
    clientUpdateInvite(uid, callId, status) {
      if (rules === "v02") {
        throw err("42501", "rls_denied: escritura directa retirada en v02");
      }
      const inv = getInvite(callId);
      if (!inv) throw err("P0002", "no encontrada");
      // Guarda v01: roles por transición.
      if (inv.status !== "pending") throw err("23514", "ya no está pendiente");
      if (status === "cancelled" && uid !== inv.caller_id)
        throw err("42501", "solo quien llama puede cancelar");
      if (["accepted", "rejected", "expired"].includes(status) && uid !== inv.recipient_id)
        throw err("42501", "solo el destinatario puede resolver");
      if (status === "accepted" && inv.expires_at <= now())
        throw err("23514", "invitación caducada");
      inv.status = status;
      return inv;
    },

    // ── RPC v02 (solo existen en el mundo v02) ──────────────────
    rpcCreate(uid, { recipient_id, video = false, call_id = null }) {
      if (rules !== "v02") throw err("42883", "el RPC no existe en v01");
      if (!uid) throw err("42501", "gyste_call_invite: no autenticado");
      if (!recipient_id || recipient_id === uid)
        throw err("22023", "gyste_call_invite: destinatario inválido");
      if (canContact(uid, recipient_id) !== true)
        throw err("42501", "gyste_call_invite: contacto no permitido");
      if (blockedEitherWay(uid, recipient_id))
        throw err("42501", "gyste_call_invite: existe un bloqueo entre los usuarios");
      // Barrido perezoso del par.
      for (const inv of invites.values()) {
        if (
          inv.status === "pending" &&
          inv.expires_at <= now() &&
          ((inv.caller_id === uid && inv.recipient_id === recipient_id) ||
            (inv.caller_id === recipient_id && inv.recipient_id === uid))
        ) {
          inv.status = "expired";
        }
      }
      for (const inv of invites.values()) {
        if (
          inv.caller_id === uid &&
          inv.recipient_id === recipient_id &&
          inv.status === "pending"
        ) {
          throw err("23505", "gyste_call_invite: ya existe una invitación pendiente para este destinatario");
        }
      }
      const notification = {
        id: uuid(++seq),
        user_id: recipient_id,
        actor_id: uid,
        kind: "call",
        message: video ? "te está llamando por vídeo" : "te está llamando",
      };
      notifications.push(notification);
      const inv = {
        notification_id: notification.id,
        call_id: call_id || uuid(++seq),
        caller_id: uid,
        recipient_id,
        video: !!video,
        status: "pending",
        expires_at: now() + INVITE_TTL_MS, // reloj del SERVIDOR
        created_at: now(),
      };
      invites.set(inv.call_id, inv);
      return inv;
    },

    _rpcResolve(uid, callId, role, target) {
      if (rules !== "v02") throw err("42883", "el RPC no existe en v01");
      if (!uid) throw err("42501", "gyste_call_invite: no autenticado");
      const inv = getInvite(callId);
      if (!inv) throw err("P0002", "gyste_call_invite: invitación no encontrada");
      if (role === "recipient" && inv.recipient_id !== uid)
        throw err("42501", "gyste_call_invite: solo el destinatario");
      if (role === "caller" && inv.caller_id !== uid)
        throw err("42501", "gyste_call_invite: solo quien llama puede cancelar");
      if (inv.status !== "pending")
        throw err("23514", "gyste_call_invite: la invitación ya no está pendiente");
      if (inv.expires_at <= now()) {
        inv.status = "expired";
        throw err("23514", "gyste_call_invite: invitación caducada");
      }
      inv.status = target;
      return inv;
    },
    rpcAccept(uid, callId) {
      return this._rpcResolve(uid, callId, "recipient", "accepted");
    },
    rpcReject(uid, callId) {
      return this._rpcResolve(uid, callId, "recipient", "rejected");
    },
    rpcCancel(uid, callId) {
      return this._rpcResolve(uid, callId, "caller", "cancelled");
    },

    // Precondición que la función push v2.5 comprueba al entregar
    // (readCallInvite): la invitación coincide con la notificación.
    pushReadCallInvite(notificationId) {
      for (const inv of invites.values()) {
        if (inv.notification_id !== notificationId) continue;
        const n = notifications.find((x) => x.id === notificationId);
        if (!n || n.kind !== "call") return null;
        if (inv.caller_id !== n.actor_id || inv.recipient_id !== n.user_id) return null;
        return inv;
      }
      return null;
    },
  };
}
