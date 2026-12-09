// supabase/functions/gyste-push-v2/index.ts — v2.3 (2026-12-09)
//
// GYSTE — Notificaciones push (Web Push / VAPID). Edge Function (Deno).
// Incidencias #14 y #15.
//
// v2.3 ES UN PARCHE MÍNIMO SOBRE LA v2.2, NO UNA RECONSTRUCCIÓN. Corrige
// lo que ChatGPT pidió tras revisar la v2.2 (Supabase, #15 comentario
// 7544612498): los nombres reales del jsonb de claves, la posible
// pérdida de notificaciones ante fallos temporales tras reclamar el
// trabajo, y el abuso de notificaciones de prueba.
//
// RESPUESTAS DE CHATGPT A LAS DOS PREGUNTAS DE LA v2.2 (confirmadas en
// Supabase):
//   - gyste_push_keys_v2 devuelve "publicKey" y "privateKey" (camelCase).
//   - La función está activa con "verify_jwt: false".
//   - gyste_push_claim_v2(job_token uuid) devuelve un UUID, consume el
//     trabajo una sola vez y tiene una caducidad de 10 minutos.
//
// CORRECCIONES DE LA v2.3:
//   1. getVapidKeys lee publicKey/privateKey (camelCase). Se conservan
//      las claves existentes (proposed en null, nunca se generan otras).
//   2. Pérdida de notificaciones tras reclamar: la reclamación consume
//      el trabajo una sola vez, así que un fallo temporal después de
//      reclamar lo perdería. Corrección: (a) las claves VAPID se leen
//      ANTES de reclamar (si fallan, el trabajo NO se consume y se puede
//      reintentar); (b) las lecturas posteriores a la reclamación
//      (notificación, bloqueo, suscripciones) se reintentan con
//      withRetry (3 intentos, 500 ms / 1 s / 2 s, dentro de la ventana
//      de 10 minutos); (c) cada envío se reintenta si falla de forma
//      temporal (no si rebota 404/410). El RPC de límite NO se reintenta
//      (tiene efecto secundario: incrementa el contador). Si todo falla,
//      se registra el id de la notificación y el trabajo, y se devuelve
//      un 500 claro (no una pérdida silenciosa).
//   3. Abuso de notificaciones de prueba: el aviso de prueba (kind
//      "test") se enviaba sin límite. Corrección: (a) límite de 10
//      registros por hora y usuario (RPC
//      gyste_push_subscribe_rate_limit_check, ver
//      push-subscribe-rate-limit-v01.sql); si se alcanza, 429 y no se
//      envía el aviso; si el RPC falla, 500 y no se envía (fail closed).
//      (b) máximo 10 suscripciones por usuario; si el dispositivo es
//      nuevo y ya hay 10, 400 subscription_limit.
//   4. Se conserva la configuración JWT actual (verify_jwt: false) y la
//      autenticación interna de registro y baja (JWT verificado por la
//      función para subscribe/unsubscribe; la entrega se autoriza por
//      el trabajo).
//   5. Privacidad, bloqueos y suscripciones: revisados (ver
//      REVISION_SEGURIDAD.md, sección v2.3). Sin cambios de lógica: el
//      remitente real es actor_id, el contenido solo se envía si los
//      participantes coinciden y la suscripción tiene preview=true, el
//      bloqueo bilateral se comprueba en ambos sentidos, máximo 5
//      dispositivos por destinatario (updated_at descendente, device_id
//      no nulo, endpoints re-validados antes de enviar).
// CONTRATO DE LA FUNCIÓN VIVA (confirmado por ChatGPT en Supabase):
//   GET  (sin cuerpo)  -> { publicKey }   (clave pública persistente,
//          obtenida por RPC gyste_push_keys_v2, no por variables).
//   POST { action:"subscribe", deviceId, endpoint, p256dh, auth, preview }
//       -> upsert de la suscripción y aviso de prueba (kind "test");
//          responde { ok:true, accepted:true, test:"sent" } SOLO si el
//          aviso llegó. Si rebota (404/410), borra la suscripción y
//          responde { accepted:false, code:"subscription_expired" }. Si
//          falla de otra forma, { accepted:false, code:"test_failed" }.
//          Límite: 10 registros por hora y usuario (RPC
//          gyste_push_subscribe_rate_limit_check) y máximo 10
//          suscripciones por usuario.
//   POST { action:"unsubscribe", deviceId } -> borra la suscripción.
//   POST { action:"deliver", job }  (SOLO esta forma de entrega)
//       -> reclama el trabajo con RPC gyste_push_claim_v2({job_token:
//          job}) que devuelve el UUID de la notificación (consume el
//          trabajo una sola vez; caducidad de 10 minutos); lee la
//          notificación (gyste_notifications) y el mensaje asociado
//          (gyste_messages por message_id); comprueba el bloqueo
//          bilateral y el límite de envíos; entrega a un máximo de
//          CINCO dispositivos con el payload que espera sw.js:
//          { uid, deviceId, kind, title, body, noticeId }.
//          title = "{nombre del actor} {message}" (como el cliente);
//          body = vista previa del mensaje (como el cliente), SOLO si
//          los participantes coinciden y la suscripción tiene
//          preview=true. Si no, title/body NO se envían.
//   NO existe entrega libre con title/body/to_user_id: esa forma está
//   prohibida y la función la rechaza con 400.
//
// SEGURIDAD:
//   - Bloqueo bilateral: tabla public.gyste_blocks, PK
//     (blocker_id, blocked_id), índice inverso (blocked_id, blocker_id).
//     Se comprueban AMBOS sentidos con service role y se deniega si
//     cualquiera devuelve error o fila. La conversación previa NO basta.
//   - Claves VAPID persistentes por RPC gyste_push_keys_v2 (no variables
//     nuevas). Deben ser las claves que ya registraron las suscripciones.
//     El RPC devuelve publicKey/privateKey (camelCase, confirmado).
//   - Límite de envíos ATÓMICO en base de datos (RPC
//     gyste_push_rate_limit_check, ver push-rate-limit-v01.sql) y FAIL
//     CLOSED: si el límite falla o se alcanza, NO se envía nada.
//   - Límite de registros (pruebas): 10/hora por usuario (RPC
//     gyste_push_subscribe_rate_limit_check) y máximo 10 suscripciones
//     por usuario.
//   - Máximo 5 dispositivos por destinatario.
//   - La respuesta nunca devuelve endpoints push ni errores de proveedores.
//   - job se valida como UUID antes de usarlo.
//   - verify_jwt: false (confirmado). La función verifica el JWT ella
//     misma para subscribe/unsubscribe; la entrega se autoriza por el
//     trabajo.
//
// Variables de entorno (secretos de la función, nunca en el cliente):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
//   VAPID_SUBJECT (opcional, mailto:soporte@gyste.app por defecto)
//   PUSH_RATE_LIMIT_PER_HOUR (opcional, 30 por defecto)
//   PUSH_SUBSCRIBE_RATE_LIMIT_PER_HOUR (opcional, 10 por defecto)
//   PUSH_MAX_SUBSCRIPTIONS_PER_USER (opcional, 10 por defecto)
//
// Respuestas (entrega):
//   200 { ok, sent, failed, expired_removed, results[] }
//   400 { ok:false, code:"invalid_input" | "subscription_limit", ... }
//   401 { ok:false, code:"unauthenticated", ... } (solo subscribe/unsubscribe)
//   403 { ok:false, code:"blocked", ... } (bloqueo bilateral)
//   404 { ok:false, code:"no_subscription" | "invalid_job", ... }
//   429 { ok:false, code:"rate_limited" | "subscribe_rate_limited", ... }
//   500 { ok:false, code:"vapid_missing" | "schema_mismatch" |
//         "rate_limit_unavailable" | "subscribe_rate_limit_unavailable" |
//         "server_error", ... }
//
// NO PROBADO AQUÍ: no hay Deno ni Supabase en este entorno. El despliegue
// y la verificación en vivo (dos cuentas, registro, aviso de prueba,
// entrega por trabajo, bloqueo bilateral en ambos sentidos, límite,
// 5 dispositivos, preview on/off) son de ChatGPT.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "https://esm.sh/web-push@3.6.7";
import {
  ALLOWED_ORIGINS,
  isValidUuid,
  isValidPushEndpoint,
  isValidPushKeys,
  buildPushPayload,
  gysteNoticeLabel,
  gysteNoticePreview,
  withRetry,
} from "./validators.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VAPID_SUBJECT =
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:soporte@gyste.app";
const RATE_LIMIT_PER_HOUR =
  Number(Deno.env.get("PUSH_RATE_LIMIT_PER_HOUR") ?? "30") || 30;
const SUBSCRIBE_RATE_LIMIT_PER_HOUR =
  Number(Deno.env.get("PUSH_SUBSCRIBE_RATE_LIMIT_PER_HOUR") ?? "10") || 10;
const MAX_SUBSCRIPTIONS_PER_USER =
  Number(Deno.env.get("PUSH_MAX_SUBSCRIPTIONS_PER_USER") ?? "10") || 10;
const MAX_DEVICES = 5;

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };
}

function jsonResponse(
  req: Request,
  status: number,
  body: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function badInput(req: Request, message: string): Response {
  return jsonResponse(req, 400, {
    ok: false,
    code: "invalid_input",
    message,
  });
}

type ServiceClient = ReturnType<typeof createClient>;
type VapidKeys = { publicKey: string; privateKey: string; subject: string };

/**
 * Claves VAPID persistentes por RPC (no por variables de entorno).
 * Firma real: gyste_push_keys_v2(proposed_public text,
 * proposed_private text) RETURNS jsonb. Se llama con ambos propuestos
 * en null: no se propone nada nuevo, así se conservan las claves
 * existentes y nunca se generan otras. El jsonb devuelve "publicKey" y
 * "privateKey" (camelCase, confirmado por ChatGPT en Supabase). Si el
 * RPC no devuelve claves, 500 vapid_missing y no se envía nada.
 */
async function getVapidKeys(
  client: ServiceClient,
): Promise<{ ok: true; keys: VapidKeys } | { ok: false }> {
  const { data, error } = await client.rpc("gyste_push_keys_v2", {
    proposed_public: null,
    proposed_private: null,
  });
  if (error || !data) {
    console.error(
      "gyste-push-v2 keys RPC error:",
      error ? error.message : "sin datos",
    );
    return { ok: false };
  }
  const row = data as Record<string, unknown>;
  const publicKey = String(row.publicKey ?? "");
  const privateKey = String(row.privateKey ?? "");
  const subject = String(row.subject ?? VAPID_SUBJECT);
  if (!publicKey || !privateKey) return { ok: false };
  return { ok: true, keys: { publicKey, privateKey, subject } };
}

type DeliveryContent = {
  recipientId: string;
  senderId: string | null;
  title: string;
  body: string;
  kind: string;
  noticeId: string;
};

/**
 * Reclama el trabajo por RPC. Firma real:
 * gyste_push_claim_v2(job_token uuid) RETURNS uuid. Devuelve el UUID de
 * la notificación (no un objeto con los datos). Si el trabajo no existe
 * o ya se reclamó, el RPC da error y no se envía nada.
 */
async function claimNotificationId(
  client: ServiceClient,
  jobToken: string,
): Promise<{ ok: true; notificationId: string } | { ok: false }> {
  const { data, error } = await client.rpc("gyste_push_claim_v2", {
    job_token: jobToken,
  });
  if (error || !data) {
    console.error(
      "gyste-push-v2 claim error:",
      error ? error.message : "sin datos",
    );
    return { ok: false };
  }
  const notificationId = String(data);
  if (!isValidUuid(notificationId)) {
    console.error("gyste-push-v2 claim: el RPC no devolvió un UUID");
    return { ok: false };
  }
  return { ok: true, notificationId };
}

/**
 * Lee la notificación real y calcula su contenido, con las mismas reglas
 * que el cliente de GYSTE (index.html r98, gysteReadNotices):
 * - Columnas de gyste_notifications: id, user_id, actor_id, kind,
 *   message, message_id, is_read, created_at.
 * - El remitente real es actor_id (nunca el llamante).
 * - El mensaje asociado se lee por message_id y SOLO entre los mensajes
 *   cuyo recipient_id es el destinatario de la notificación.
 * - La vista previa solo se calcula si el mensaje existe y sus
 *   participantes coinciden (sender_id === actor_id y
 *   recipient_id === user_id); si no, es "" (sin contenido en el push).
 * - El nombre del actor se lee de gyste_profiles (display_name ||
 *   username); si no hay, "Una persona" (como el cliente).
 * - El título es gysteNoticeLabel: "{nombre} {message}".
 * Si la notificación no existe o sus campos esenciales no son válidos,
 * devuelve null y la entrega NO se hace (fail closed).
 */
async function readDeliveryContent(
  client: ServiceClient,
  notificationId: string,
): Promise<DeliveryContent | null> {
  const { data: n, error: nError } = await client
    .from("gyste_notifications")
    .select("id,user_id,actor_id,kind,message,message_id,is_read,created_at")
    .eq("id", notificationId)
    .maybeSingle();
  if (nError) {
    // Error de lectura (temporal): lanzar para que withRetry lo reintente.
    throw new Error("gyste-push-v2 notification read error: " + nError.message);
  }
  if (!n) {
    console.error("gyste-push-v2: la notificación reclamada no existe");
    return null;
  }
  const row = n as Record<string, unknown>;
  const recipientId = String(row.user_id ?? "");
  if (!isValidUuid(recipientId)) return null;
  const senderId =
    typeof row.actor_id === "string" && row.actor_id
      ? String(row.actor_id)
      : null;
  if (senderId && !isValidUuid(senderId)) return null;
  const kind = typeof row.kind === "string" && row.kind ? row.kind : "message";
  const noticeMessage = typeof row.message === "string" ? row.message : "";
  const messageId =
    typeof row.message_id === "string" && row.message_id
      ? String(row.message_id)
      : null;

  // Nombre del actor (para el título), como el cliente.
  let actorName = "";
  if (senderId) {
    const { data: p, error: pError } = await client
      .from("gyste_profiles")
      .select("user_id,display_name,username")
      .eq("user_id", senderId)
      .maybeSingle();
    if (pError) {
      throw new Error("gyste-push-v2 profile read error: " + pError.message);
    }
    const prof = p as Record<string, unknown> | null;
    actorName = String(prof?.display_name || prof?.username || "");
  }
  const title = gysteNoticeLabel(actorName, noticeMessage);

  // Vista previa del mensaje asociado, solo si los participantes coinciden.
  let body = "";
  if (messageId) {
    const { data: m, error: mError } = await client
      .from("gyste_messages")
      .select("id,sender_id,recipient_id,content,media_type")
      .eq("id", messageId)
      .eq("recipient_id", recipientId)
      .maybeSingle();
    if (mError) {
      throw new Error("gyste-push-v2 message read error: " + mError.message);
    }
    const msg = m as Record<string, unknown> | null;
    if (
      msg &&
      msg.sender_id === senderId &&
      msg.recipient_id === recipientId
    ) {
      body = gysteNoticePreview({
        content: msg.content,
        media_type: msg.media_type,
      });
    }
  }
  return {
    recipientId,
    senderId,
    title,
    body,
    kind,
    noticeId: notificationId,
  };
}

/**
 * Bloqueo bilateral (public.gyste_blocks, PK blocker_id/blocked_id).
 * Se comprueban ambos sentidos con service role. Lanza una excepción si
 * la consulta da error (para que el llamante la reintente y, si sigue
 * fallando, bloquee por fail closed). La conversación previa NO basta.
 */
async function isBlocked(
  client: ServiceClient,
  a: string,
  b: string,
): Promise<boolean> {
  const { data, error } = await client
    .from("gyste_blocks")
    .select("blocker_id")
    .or(
      `and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`,
    )
    .limit(1);
  if (error) {
    throw new Error("gyste-push-v2 blocks check error: " + error.message);
  }
  return !!data && data.length > 0;
}

/**
 * Suscripciones del destinatario: MÁXIMO 5 dispositivos, ordenadas por
 * updated_at descendente (created_at NO existe en la tabla), solo con
 * device_id no nulo. Lanza una excepción si la lectura falla (para que
 * el llamante la reintente).
 */
async function readSubscriptions(
  client: ServiceClient,
  recipientId: string,
): Promise<Array<Record<string, unknown>>> {
  const { data: subs, error: subsError } = await client
    .from("gyste_push_subscriptions")
    .select("id, device_id, endpoint, p256dh, auth, preview")
    .eq("user_id", recipientId)
    .not("device_id", "is", null)
    .order("updated_at", { ascending: false })
    .limit(MAX_DEVICES);
  if (subsError) {
    throw new Error("gyste-push-v2 subsError: " + subsError.message);
  }
  return (subs ?? []) as Array<Record<string, unknown>>;
}

/**
 * Límite de envíos ATÓMICO en base de datos (RPC
 * gyste_push_rate_limit_check, ver push-rate-limit-v01.sql) y FAIL
 * CLOSED: si el RPC falla, NO se envía nada.
 */
async function checkRateLimitAtomic(
  client: ServiceClient,
  senderId: string,
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const { data, error } = await client.rpc("gyste_push_rate_limit_check", {
    p_sender_id: senderId,
    p_limit: RATE_LIMIT_PER_HOUR,
  });
  if (error) {
    console.error("gyste-push-v2 rateLimit RPC error:", error.message);
    return { allowed: false }; // fail closed
  }
  if (data === true) return { allowed: true };
  return { allowed: false, retryAfterSeconds: 3600 };
}

/**
 * Límite de registros (avisos de prueba) ATÓMICO en base de datos (RPC
 * gyste_push_subscribe_rate_limit_check, ver
 * push-subscribe-rate-limit-v01.sql) y FAIL CLOSED: si el RPC falla, NO
 * se envía el aviso de prueba. Protege contra el abuso de
 * notificaciones de prueba (registros repetidos para inundar el
 * servicio push). El límite es por usuario (el llamante), no por
 * remitente de mensaje.
 */
async function checkSubscribeRateLimitAtomic(
  client: ServiceClient,
  userId: string,
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const { data, error } = await client.rpc(
    "gyste_push_subscribe_rate_limit_check",
    {
      p_user_id: userId,
      p_limit: SUBSCRIBE_RATE_LIMIT_PER_HOUR,
    },
  );
  if (error) {
    console.error(
      "gyste-push-v2 subscribeRateLimit RPC error:",
      error.message,
    );
    return { allowed: false }; // fail closed
  }
  if (data === true) return { allowed: true };
  return { allowed: false, retryAfterSeconds: 3600 };
}

/**
 * Envía un push a una suscripción. Devuelve "sent", "expired" o "failed".
 * Si el envío falla de forma temporal (no 404/410), se reintenta hasta
 * 3 veces (500 ms / 1 s / 2 s): la reclamación del trabajo consume el
 * trabajo una sola vez, así que un fallo temporal no debe perder la
 * notificación. Si rebota (404/410), la suscripción está muerta y se
 * borra sin reintentar.
 */
async function sendToSubscription(
  client: ServiceClient,
  sub: { id: unknown; endpoint: string; p256dh: string; auth: string },
  payload: Record<string, unknown>,
): Promise<"sent" | "expired" | "failed"> {
  const subscription = {
    endpoint: sub.endpoint,
    keys: { p256dh: sub.p256dh, auth: sub.auth },
  };
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), {
        TTL: 86400,
      });
      return "sent";
    } catch (err) {
      const statusCode =
        (err as { statusCode?: number }).statusCode ??
        (err as { status?: number }).status ?? 0;
      if (statusCode === 404 || statusCode === 410) {
        if (sub.id !== null && sub.id !== undefined) {
          await client.from("gyste_push_subscriptions").delete().eq("id", sub.id);
        }
        return "expired";
      }
      lastError = err as Error;
      if (attempt < 2) {
        await new Promise((resolve) =>
          setTimeout(resolve, [500, 1000][attempt]),
        );
      }
    }
  }
  console.error(
    "gyste-push-v2 send failed (tras 3 intentos):",
    lastError ? lastError.message : "sin detalle",
  );
  return "failed";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  // 0. Variables imprescindibles.
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse(req, 500, {
      ok: false,
      code: "server_error",
      message:
        "Faltan las variables SUPABASE_URL, SUPABASE_ANON_KEY o SUPABASE_SERVICE_ROLE_KEY en los secretos de la función.",
    });
  }

  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  // 1. GET sin cuerpo: el cliente pide la clave pública VAPID (persistente).
  if (req.method === "GET") {
    const keys = await getVapidKeys(serviceClient);
    if (!keys.ok) {
      return jsonResponse(req, 500, {
        ok: false,
        code: "vapid_missing",
        message:
          "No se pudieron leer las claves VAPID persistentes (RPC gyste_push_keys_v2).",
      });
    }
    return jsonResponse(req, 200, { publicKey: keys.keys.publicKey });
  }
  if (req.method !== "POST") {
    return jsonResponse(req, 405, {
      ok: false,
      code: "method_not_allowed",
      message: "Esta función solo acepta GET y POST.",
    });
  }

  // 2. Cuerpo JSON.
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return badInput(req, "El cuerpo debe ser JSON válido.");
  }

  const action = typeof payload.action === "string" ? payload.action : "";

  // 3. Autenticación del llamante (JWT de Supabase Auth).
  // SOLO para subscribe/unsubscribe (contrato del cliente, que envía su
  // token). La entrega (deliver) NO exige JWT: su autorización es el
  // propio trabajo (el UUID de job, reclamado por RPC). En la v2.1 se
  // exigía el JWT antes de reclamar el trabajo: eso rompía la
  // autorización por trabajo que usa Supabase.
  let callerId = "";
  if (action === "subscribe" || action === "unsubscribe") {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return jsonResponse(req, 401, {
        ok: false,
        code: "unauthenticated",
        message:
          "Falta el token de acceso (Authorization: Bearer <token>). El llamante debe haber iniciado sesión.",
      });
    }
    const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: userData, error: userError } =
      await anonClient.auth.getUser();
    if (userError || !userData?.user) {
      return jsonResponse(req, 401, {
        ok: false,
        code: "unauthenticated",
        message:
          "El token de acceso no es válido o ha caducado. Vuelve a iniciar sesión.",
      });
    }
    callerId = userData.user.id;
  }

  // 4. SUBSCRIBE: registrar (o actualizar) la suscripción de este dispositivo.
  if (action === "subscribe") {
    const deviceId = typeof payload.deviceId === "string" ? payload.deviceId.trim() : "";
    const endpoint = typeof payload.endpoint === "string" ? payload.endpoint.trim() : "";
    const p256dh = typeof payload.p256dh === "string" ? payload.p256dh.trim() : "";
    const auth = typeof payload.auth === "string" ? payload.auth.trim() : "";
    const preview = payload.preview !== false; // por defecto true
    if (!isValidUuid(deviceId)) {
      return badInput(req, "deviceId debe ser un UUID válido.");
    }
    if (!isValidPushEndpoint(endpoint)) {
      return badInput(
        req,
        "El endpoint push no es válido: debe ser https y de FCM, Mozilla o Apple.",
      );
    }
    if (!isValidPushKeys(p256dh, auth)) {
      return badInput(
        req,
        "Las claves p256dh/auth no tienen el formato esperado.",
      );
    }
    // Límite de suscripciones por usuario (protege contra el abuso de
    // registros: llenar la tabla con dispositivos). Si el dispositivo ya
    // está registrado, actualizarlo no cuenta (es el mismo deviceId).
    const { data: existingSubs, error: existingError } = await serviceClient
      .from("gyste_push_subscriptions")
      .select("device_id")
      .eq("user_id", callerId);
    if (existingError) {
      console.error("gyste-push-v2 subscribe count error:", existingError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "server_error",
        message: "No se pudo comprobar las suscripciones registradas.",
      });
    }
    const alreadyRegistered = (existingSubs ?? []).some(
      (s) => (s as Record<string, unknown>).device_id === deviceId,
    );
    if (!alreadyRegistered && (existingSubs ?? []).length >= MAX_SUBSCRIPTIONS_PER_USER) {
      return jsonResponse(req, 400, {
        ok: false,
        code: "subscription_limit",
        message: `Has alcanzado el máximo de ${MAX_SUBSCRIPTIONS_PER_USER} dispositivos registrados. Elimina uno antes de registrar otro.`,
      });
    }
    const { error: upsertError } = await serviceClient
      .from("gyste_push_subscriptions")
      .upsert(
        {
          user_id: callerId,
          device_id: deviceId,
          endpoint,
          p256dh,
          auth,
          preview,
        },
        { onConflict: "user_id,device_id" },
      );
    if (upsertError) {
      console.error("gyste-push-v2 subscribe upsert error:", upsertError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "server_error",
        message:
          "No se pudo guardar la suscripción push. Comprueba que existe la tabla gyste_push_subscriptions con device_id y preview (ver push-subscriptions-v02-migracion-compatible.sql).",
      });
    }
    // Límite de registros (avisos de prueba) por hora y usuario: protege
    // contra el abuso de notificaciones de prueba. Si se alcanza, no se
    // envía el aviso (la suscripción queda guardada; se puede reintentar
    // más tarde). Si el RPC falla, fail closed: no se envía el aviso.
    const subLimit = await checkSubscribeRateLimitAtomic(serviceClient, callerId);
    if (!subLimit.allowed) {
      const isLimit = subLimit.retryAfterSeconds !== undefined;
      return jsonResponse(req, isLimit ? 429 : 500, {
        ok: false,
        accepted: false,
        code: isLimit ? "subscribe_rate_limited" : "subscribe_rate_limit_unavailable",
        message: isLimit
          ? `Has alcanzado el límite de ${SUBSCRIBE_RATE_LIMIT_PER_HOUR} registros por hora.`
          : "No se pudo comprobar el límite de registros. No se envió el aviso de prueba; inténtalo de nuevo.",
        ...(isLimit ? { retry_after_seconds: subLimit.retryAfterSeconds } : {}),
      });
    }
    // Aviso de prueba (kind "test"). Si rebota, la suscripción no sirve.
    const keys = await getVapidKeys(serviceClient);
    if (!keys.ok) {
      return jsonResponse(req, 500, {
        ok: false,
        code: "vapid_missing",
        message: "No se pudieron leer las claves VAPID persistentes.",
      });
    }
    webpush.setVapidDetails(
      keys.keys.subject,
      keys.keys.publicKey,
      keys.keys.privateKey,
    );
    const noticeId = crypto.randomUUID();
    const testResult = await sendToSubscription(
      serviceClient,
      { id: null, endpoint, p256dh, auth },
      buildPushPayload({
        uid: callerId,
        deviceId,
        kind: "test",
        noticeId,
        preview: true,
      }),
    );
    if (testResult === "expired") {
      await serviceClient
        .from("gyste_push_subscriptions")
        .delete()
        .eq("user_id", callerId)
        .eq("device_id", deviceId);
      return jsonResponse(req, 200, {
        ok: false,
        accepted: false,
        code: "subscription_expired",
        message: "La suscripción fue rechazada por el servicio push.",
      });
    }
    // Si el aviso no llegó, la suscripción NO queda aceptada (en la v2.1
    // se devolvía accepted:true con test:"failed"). La fila se conserva
    // para reintentarlo; no se declara aceptado lo que no se confirmó.
    if (testResult !== "sent") {
      return jsonResponse(req, 200, {
        ok: false,
        accepted: false,
        code: "test_failed",
        test: testResult,
        message:
          "El aviso de prueba no llegó. La suscripción no queda aceptada; vuelve a intentarlo.",
      });
    }
    return jsonResponse(req, 200, {
      ok: true,
      accepted: true,
      test: "sent",
    });
  }

  // 5. UNSUBSCRIBE: borrar la suscripción de este dispositivo.
  if (action === "unsubscribe") {
    const deviceId = typeof payload.deviceId === "string" ? payload.deviceId.trim() : "";
    if (!isValidUuid(deviceId)) {
      return badInput(req, "deviceId debe ser un UUID válido.");
    }
    const { error: deleteError, count } = await serviceClient
      .from("gyste_push_subscriptions")
      .delete({ count: "exact" })
      .eq("user_id", callerId)
      .eq("device_id", deviceId);
    if (deleteError) {
      console.error("gyste-push-v2 unsubscribe error:", deleteError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "server_error",
        message: "No se pudo borrar la suscripción push.",
      });
    }
    return jsonResponse(req, 200, { ok: true, removed: (count ?? 0) > 0 });
  }

  // 6. ENTREGA: solo action "deliver" con job. La entrega libre
  // (title/body/to_user_id) NO existe y se rechaza con 400.
  // La autorización es el propio trabajo: NO se exige JWT aquí.
  if (action !== "deliver") {
    if (
      payload.to_user_id !== undefined ||
      payload.title !== undefined ||
      payload.body !== undefined
    ) {
      return badInput(
        req,
        "La entrega libre con title/body/to_user_id no está permitida. Usa action \"deliver\" con job.",
      );
    }
    return badInput(req, `Acción desconocida: "${action}".`);
  }
  const job = typeof payload.job === "string" ? payload.job.trim() : "";
  if (!isValidUuid(job)) {
    return badInput(req, "job debe ser un UUID válido.");
  }

  // 6a. Claves VAPID persistentes (RPC) ANTES de reclamar el trabajo:
  // si fallan, el trabajo NO se consume y se puede reintentar. La
  // reclamación consume el trabajo una sola vez, así que todo lo que
  // puede fallar antes de reclamar debe ir antes.
  const keys = await getVapidKeys(serviceClient);
  if (!keys.ok) {
    return jsonResponse(req, 500, {
      ok: false,
      code: "vapid_missing",
      message: "No se pudieron leer las claves VAPID persistentes.",
    });
  }
  webpush.setVapidDetails(
    keys.keys.subject,
    keys.keys.publicKey,
    keys.keys.privateKey,
  );

  // 6b. Reclamar el trabajo (RPC). Devuelve el UUID de la notificación.
  // Consume el trabajo una sola vez; caducidad de 10 minutos. Si no
  // existe o ya se reclamó, no enviar.
  const claimed = await claimNotificationId(serviceClient, job);
  if (!claimed.ok) {
    return jsonResponse(req, 404, {
      ok: false,
      code: "invalid_job",
      message: "El trabajo (job) no existe o ya fue reclamado.",
    });
  }

  // 6c. Leer la notificación real y su contenido (remitente, título,
  // vista previa, tipo). Si no existe o es inválida, no enviar. Las
  // lecturas se reintentan (withRetry) porque un fallo temporal después
  // de reclamar perdería la notificación.
  let content: DeliveryContent | null;
  try {
    content = await withRetry(() =>
      readDeliveryContent(serviceClient, claimed.notificationId),
    );
  } catch (err) {
    console.error(
      "gyste-push-v2: no se pudo leer la notificación tras reintentos:",
      (err as Error).message,
      "job:", job,
      "notification:", claimed.notificationId,
    );
    return jsonResponse(req, 500, {
      ok: false,
      code: "schema_mismatch",
      message:
        "No se pudo leer la notificación reclamada tras varios intentos. El trabajo ya fue consumido; revisa los registros de la función con el id de la notificación.",
    });
  }
  if (!content) {
    return jsonResponse(req, 500, {
      ok: false,
      code: "schema_mismatch",
      message:
        "La notificación reclamada no existe o no trae los campos esperados (destinatario, remitente, tipo). Revisar gyste_notifications.",
    });
  }
  if (content.title.length > 100 || content.body.length > 240) {
    return jsonResponse(req, 500, {
      ok: false,
      code: "schema_mismatch",
      message: "El título o la vista previa superan la longitud permitida.",
    });
  }

  // 6d. Límite de envíos ATÓMICO y FAIL CLOSED: si falla, NO se envía.
  // NO se reintenta: el RPC tiene efecto secundario (incrementa el
  // contador) y reintentarlo contaría dos veces. Solo si hay remitente
  // real (actor_id). Una notificación del sistema (sin actor) no la
  // envía un usuario, así que no hay remitente que limitar.
  if (content.senderId) {
    const limit = await checkRateLimitAtomic(serviceClient, content.senderId);
    if (!limit.allowed) {
      const isLimit = limit.retryAfterSeconds !== undefined;
      return jsonResponse(req, isLimit ? 429 : 500, {
        ok: false,
        code: isLimit ? "rate_limited" : "rate_limit_unavailable",
        message: isLimit
          ? `Has alcanzado el límite de ${RATE_LIMIT_PER_HOUR} notificaciones por hora.`
          : "No se pudo comprobar el límite de envíos. No se envió nada; inténtalo de nuevo.",
        ...(isLimit ? { retry_after_seconds: limit.retryAfterSeconds } : {}),
      });
    }
  }

  // 6e. Bloqueo bilateral (gyste_blocks, ambos sentidos). La conversación
  // previa NO basta. Se reintenta la consulta; si sigue fallando, se
  // bloquea (fail closed) y no se envía. Solo si hay remitente real.
  if (content.senderId && content.senderId !== content.recipientId) {
    let blocked = true;
    try {
      blocked = await withRetry(() =>
        isBlocked(serviceClient, content.senderId as string, content.recipientId),
      );
    } catch (err) {
      console.error(
        "gyste-push-v2 blocks check failed tras reintentos:",
        (err as Error).message,
      );
      blocked = true; // fail closed
    }
    if (blocked) {
      return jsonResponse(req, 403, {
        ok: false,
        code: "blocked",
        message:
          "No se puede enviar la notificación: existe un bloqueo entre el remitente y el destinatario.",
      });
    }
  }

  // 6f. Suscripciones del destinatario: MÁXIMO 5 dispositivos.
  // Orden: updated_at descendente (created_at NO existe en la tabla).
  // Solo dispositivos con device_id no nulo. La lectura se reintenta.
  let subs: Array<Record<string, unknown>>;
  try {
    subs = await withRetry(() =>
      readSubscriptions(serviceClient, content.recipientId),
    );
  } catch (err) {
    console.error(
      "gyste-push-v2 subsError tras reintentos:",
      (err as Error).message,
      "job:", job,
      "notification:", claimed.notificationId,
    );
    return jsonResponse(req, 500, {
      ok: false,
      code: "server_error",
      message:
        "No se pudieron leer las suscripciones push tras varios intentos. El trabajo ya fue consumido; revisa los registros de la función con el id de la notificación.",
    });
  }
  if (!subs || subs.length === 0) {
    return jsonResponse(req, 404, {
      ok: false,
      code: "no_subscription",
      message:
        "El destinatario no tiene ninguna suscripción push registrada.",
    });
  }

  // 6g. Enviar a cada suscripción con el payload que espera sw.js.
  // Antes de enviar, se re-validan el endpoint y las claves de cada
  // suscripción; las inválidas no se envían (se cuentan como failed).
  // El contenido (title/body) solo se envía si la vista previa calculada
  // no está vacía Y la suscripción tiene preview=true (preferencia
  // explícita). Si no, el SW muestra el texto genérico.
  const results: Array<Record<string, string>> = [];
  let sent = 0;
  let failed = 0;
  let expiredRemoved = 0;
  for (const sub of subs) {
    const endpoint = String(sub.endpoint ?? "");
    const p256dh = String(sub.p256dh ?? "");
    const auth = String(sub.auth ?? "");
    if (!isValidPushEndpoint(endpoint) || !isValidPushKeys(p256dh, auth)) {
      console.error(
        "gyste-push-v2: suscripción con endpoint o claves inválidos, no se envía:",
        String(sub.id),
      );
      failed++;
      results.push({
        subscription_id: String(sub.id),
        status: "failed",
        reason: "endpoint_or_keys_invalid",
      });
      continue;
    }
    const payloadToSend = buildPushPayload({
      uid: content.recipientId,
      deviceId: String(sub.device_id),
      kind: content.kind,
      noticeId: content.noticeId,
      title: content.title,
      body: content.body,
      preview: content.body !== "" && sub.preview !== false,
    });
    const outcome = await sendToSubscription(
      serviceClient,
      { id: sub.id, endpoint, p256dh, auth },
      payloadToSend,
    );
    // Nunca devolver el endpoint push del destinatario: es una credencial
    // del dispositivo. Solo el identificador de fila y el estado.
    if (outcome === "sent") {
      sent++;
      results.push({ subscription_id: String(sub.id), status: "sent" });
    } else if (outcome === "expired") {
      expiredRemoved++;
      results.push({
        subscription_id: String(sub.id),
        status: "expired",
        action: "suscripción eliminada de la tabla",
      });
    } else {
      failed++;
      results.push({ subscription_id: String(sub.id), status: "failed" });
    }
  }

  return jsonResponse(req, 200, {
    ok: true,
    sent,
    failed,
    expired_removed: expiredRemoved,
    subscriptions_total: subs.length,
    results,
  });
});
