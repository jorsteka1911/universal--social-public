// supabase/functions/gyste-push-v2/index.ts — v2.2 (2026-12-09)
//
// GYSTE — Notificaciones push (Web Push / VAPID). Edge Function (Deno).
// Incidencias #14 y #15.
//
// v2.2 ES UN PARCHE MÍNIMO SOBRE LA v2.1, NO UNA RECONSTRUCCIÓN. Corrige
// las 8 incompatibilidades que ChatGPT detectó al revisar la v2.1
// (Supabase, #15, 2026-12-09). Cada corrección se explica en su sitio.
// Lo que la v2.1 hacía bien (contrato del cliente, bloqueo bilateral,
// límite atómico, máximo 5 dispositivos, sin entrega libre) se conserva.
//
// POR QUÉ LA v2.1 SUPUSO COSAS (y cómo se corrige):
//   1. El RPC de reclamación: supuse que gyste_push_claim_v2 devolvía un
//      objeto con destinatario/remitente/título/cuerpo. Error: no lo
//      comprobé porque ese RPC no está en el repo. Realidad:
//      gyste_push_claim_v2(job_token uuid) RETURNS uuid. Corrección: se
//      usa el UUID devuelto para leer la notificación real en
//      gyste_notifications (columnas verificadas en el cliente de GYSTE,
//      index.html r98, línea 4248: id, user_id, actor_id, kind, message,
//      message_id, is_read, created_at).
//   2. Claves VAPID: llamé al RPC sin parámetros. Realidad:
//      gyste_push_keys_v2(proposed_public text, proposed_private text)
//      RETURNS jsonb. Corrección: se llama con proposed_public y
//      proposed_private en null (no se propone nada nuevo: se conservan
//      las claves existentes y nunca se generan otras).
//   3. Entrega: usé el campo job_token. Realidad: la función existente
//      usa el campo job. Corrección: la petición es {action:"deliver",
//      job}. Y cambié el orden de autenticación: exigía el JWT del
//      llamante antes de reclamar el trabajo. Realidad: la autorización
//      es el propio trabajo de entrega (el UUID del trabajo, reclamado
//      por RPC). Corrección: deliver NO exige JWT; subscribe/unsubscribe
//      sí (contrato del cliente, que envía su token).
//   4. Suscripciones: ordené por created_at. Realidad: esa columna no
//      existe en la tabla actual. Corrección: updated_at descendente y
//      device_id no nulo.
//   5. Privacidad: si el trabajo no traía remitente, usaba al llamante.
//      Error: sustituir una identidad desconocida por otra. Corrección:
//      el remitente real es notification.actor_id; se verifica el mensaje
//      asociado (message_id) y sus participantes (sender_id/recipient_id
//      de gyste_messages, columnas verificadas en el cliente), y el
//      bloqueo bilateral. La vista previa es la del mensaje (calculada
//      como el cliente) y la preferencia explícita de la suscripción; el
//      tipo es el kind real de la notificación.
//   6. Registro: declaraba aceptado un registro aunque el aviso de
//      prueba fallara. Corrección: si el aviso no llega (test != "sent"),
//      accepted:false. Los endpoints se re-validan antes de enviar.
//   7. SQL del límite: no habilitaba RLS en la tabla ni concedía el
//      permiso a service_role. Corrección: ENABLE RLS + GRANT a
//      service_role en push-rate-limit-v01.sql (la prohibición para
//      anon/authenticated se conserva).
//   8. Método: reconstruí partes por suposición. Corrección: esta v2.2
//      solo cambia lo necesario sobre la v2.1, y lo que no se puede
//      comprobar desde el repo se pregunta a ChatGPT (ver ADAPTAR).
//
// CONTRATO DE LA FUNCIÓN VIVA (confirmado por ChatGPT en Supabase):
//   GET  (sin cuerpo)  -> { publicKey }   (clave pública persistente,
//          obtenida por RPC gyste_push_keys_v2, no por variables).
//   POST { action:"subscribe", deviceId, endpoint, p256dh, auth, preview }
//       -> upsert de la suscripción y aviso de prueba (kind "test");
//          responde { ok:true, accepted:true, test:"sent" } SOLO si el
//          aviso llegó. Si rebota (404/410), borra la suscripción y
//          responde { accepted:false, code:"subscription_expired" }. Si
//          falla de otra forma, { accepted:false, code:"test_failed" }.
//   POST { action:"unsubscribe", deviceId } -> borra la suscripción.
//   POST { action:"deliver", job }  (SOLO esta forma de entrega)
//       -> reclama el trabajo con RPC gyste_push_claim_v2({job_token:
//          job}) que devuelve el UUID de la notificación; lee la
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
//   - Límite de envíos ATÓMICO en base de datos (RPC
//     gyste_push_rate_limit_check, ver push-rate-limit-v01.sql) y FAIL
//     CLOSED: si el límite falla o se alcanza, NO se envía nada.
//   - Máximo 5 dispositivos por destinatario.
//   - La respuesta nunca devuelve endpoints push ni errores de proveedores.
//   - job se valida como UUID antes de usarlo.
//
// ADAPTAR (lo único que no se puede confirmar desde el repo):
//   - gyste_push_keys_v2 devuelve jsonb con las claves. Se leen
//     public_key y private_key. Si el RPC usa otros nombres, corregir
//     getVapidKeys (una línea) y anotarlo en la #15. Si no hay claves,
//     500 vapid_missing y no se envía nada. ChatGPT: confirma los
//     nombres de campo del jsonb, por favor.
//   - El resto de columnas y firmas SÍ están verificadas (ver punto 1
//     y 5 arriba): gyste_notifications y gyste_messages se leen con las
//     columnas que usa el propio cliente de GYSTE.
//
// Variables de entorno (secretos de la función, nunca en el cliente):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
//   VAPID_SUBJECT (opcional, mailto:soporte@gyste.app por defecto)
//   PUSH_RATE_LIMIT_PER_HOUR (opcional, 30 por defecto)
//
// Respuestas (entrega):
//   200 { ok, sent, failed, expired_removed, results[] }
//   400 { ok:false, code:"invalid_input", ... } (incluye entrega libre)
//   401 { ok:false, code:"unauthenticated", ... } (solo subscribe/unsubscribe)
//   403 { ok:false, code:"blocked", ... } (bloqueo bilateral)
//   404 { ok:false, code:"no_subscription" | "invalid_job", ... }
//   429 { ok:false, code:"rate_limited", ... }
//   500 { ok:false, code:"vapid_missing" | "schema_mismatch" |
//         "rate_limit_unavailable" | "server_error", ... }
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
} from "./validators.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VAPID_SUBJECT =
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:soporte@gyste.app";
const RATE_LIMIT_PER_HOUR =
  Number(Deno.env.get("PUSH_RATE_LIMIT_PER_HOUR") ?? "30") || 30;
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
 * existentes y nunca se generan otras. Si el RPC no devuelve claves,
 * 500 vapid_missing y no se envía nada.
 * ADAPTAR: se leen public_key y private_key del jsonb. Si el RPC usa
 * otros nombres, corregir aquí (una línea). ChatGPT: confirma los
 * nombres de campo del jsonb, por favor.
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
  const publicKey = String(row.public_key ?? "");
  const privateKey = String(row.private_key ?? "");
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
  if (nError || !n) {
    console.error(
      "gyste-push-v2 notification read error:",
      nError ? nError.message : "sin fila",
    );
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
    const { data: p } = await client
      .from("gyste_profiles")
      .select("user_id,display_name,username")
      .eq("user_id", senderId)
      .maybeSingle();
    const prof = p as Record<string, unknown> | null;
    actorName = String(prof?.display_name || prof?.username || "");
  }
  const title = gysteNoticeLabel(actorName, noticeMessage);

  // Vista previa del mensaje asociado, solo si los participantes coinciden.
  let body = "";
  if (messageId) {
    const { data: m } = await client
      .from("gyste_messages")
      .select("id,sender_id,recipient_id,content,media_type")
      .eq("id", messageId)
      .eq("recipient_id", recipientId)
      .maybeSingle();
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
 * Se comprueban ambos sentidos con service role. Se deniega si la
 * consulta da error O si hay alguna fila. La conversación previa NO basta.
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
    console.error("gyste-push-v2 blocks check error:", error.message);
    return true; // fail closed: ante la duda, no enviar
  }
  return !!data && data.length > 0;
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

/** Envía un push a una suscripción. Devuelve "sent", "expired" o "failed". */
async function sendToSubscription(
  client: ServiceClient,
  sub: { id: unknown; endpoint: string; p256dh: string; auth: string },
  payload: Record<string, unknown>,
): Promise<"sent" | "expired" | "failed"> {
  const subscription = {
    endpoint: sub.endpoint,
    keys: { p256dh: sub.p256dh, auth: sub.auth },
  };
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
    console.error("gyste-push-v2 send failed:", (err as Error).message);
    return "failed";
  }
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

  // 6a. Reclamar el trabajo (RPC). Devuelve el UUID de la notificación.
  // Si no existe o ya se reclamó, no enviar.
  const claimed = await claimNotificationId(serviceClient, job);
  if (!claimed.ok) {
    return jsonResponse(req, 404, {
      ok: false,
      code: "invalid_job",
      message: "El trabajo (job) no existe o ya fue reclamado.",
    });
  }

  // 6b. Leer la notificación real y su contenido (remitente, título,
  // vista previa, tipo). Si no existe o es inválida, no enviar.
  const content = await readDeliveryContent(serviceClient, claimed.notificationId);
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

  // 6c. Límite de envíos ATÓMICO y FAIL CLOSED: si falla, NO se envía.
  // Solo si hay remitente real (actor_id). Una notificación del sistema
  // (sin actor) no la envía un usuario, así que no hay remitente que
  // limitar.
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

  // 6d. Bloqueo bilateral (gyste_blocks, ambos sentidos). La conversación
  // previa NO basta. Si la consulta da error o hay fila, no se envía.
  // Solo si hay remitente real.
  if (content.senderId && content.senderId !== content.recipientId) {
    if (await isBlocked(serviceClient, content.senderId, content.recipientId)) {
      return jsonResponse(req, 403, {
        ok: false,
        code: "blocked",
        message:
          "No se puede enviar la notificación: existe un bloqueo entre el remitente y el destinatario.",
      });
    }
  }

  // 6e. Claves VAPID persistentes (RPC).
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

  // 6f. Suscripciones del destinatario: MÁXIMO 5 dispositivos.
  // Orden: updated_at descendente (created_at NO existe en la tabla).
  // Solo dispositivos con device_id no nulo.
  const { data: subs, error: subsError } = await serviceClient
    .from("gyste_push_subscriptions")
    .select("id, device_id, endpoint, p256dh, auth, preview")
    .eq("user_id", content.recipientId)
    .not("device_id", "is", null)
    .order("updated_at", { ascending: false })
    .limit(MAX_DEVICES);
  if (subsError) {
    console.error("gyste-push-v2 subsError:", subsError.message);
    return jsonResponse(req, 500, {
      ok: false,
      code: "server_error",
      message:
        "No se pudieron leer las suscripciones push. El detalle quedó registrado en los registros de la función.",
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
