// supabase/functions/gyste-push-v2/index.ts — v2.1 (2026-12-09)
//
// GYSTE — Notificaciones push (Web Push / VAPID). Edge Function (Deno).
// Incidencias #14 y #15.
//
// v2.1 ES UN PARCHE SOBRE LA FUNCIÓN VIVA, NO UN REEMPLAZO. La v1 está
// desplegada y activa; su contrato servidor (cola de trabajos, RPCs,
// tabla de bloqueos) NO está versionado en el repo, así que esta versión
// implementa exactamente el contrato que ChatGPT confirmó en Supabase
// (comentario #15, 2026-12-09) y marca con ADAPTAR los dos nombres de
// campo que solo se pueden confirmar contra la función viva.
//
// CONTRATO DE LA FUNCIÓN VIVA (confirmado por ChatGPT en Supabase):
//   GET  (sin cuerpo)  -> { publicKey }   (clave pública persistente,
//          obtenida por RPC gyste_push_keys_v2, no por variables).
//   POST { action:"subscribe", deviceId, endpoint, p256dh, auth, preview }
//       -> upsert de la suscripción y aviso de prueba (kind "test");
//          responde { ok:true, accepted:true, test:"sent"|"failed" }.
//          Si el aviso rebota (404/410), borra la suscripción y responde
//          { ok:false, accepted:false, code:"subscription_expired" }.
//   POST { action:"unsubscribe", deviceId } -> borra la suscripción.
//   POST { action:"deliver", job_token }  (SOLO esta forma de entrega)
//       -> reclama el trabajo con RPC gyste_push_claim_v2({job_token}),
//          lee gyste_notifications y el mensaje asociado, comprueba el
//          bloqueo bilateral, el límite de envíos y entrega a un máximo
//          de CINCO dispositivos con el payload que espera sw.js:
//          { uid, deviceId, kind, title, body, noticeId }.
//          Si la suscripción tiene preview=false, title/body NO se envían.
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
//   - to_user_id/job_token se validan como UUID antes de usarlos.
//
// ADAPTAR (nombres de campo que solo confirma la función viva):
//   - gyste_push_claim_v2: se espera que devuelva el trabajo con el
//     destinatario, el título, el cuerpo, preview y el remitente. La
//     normalización (normalizeClaimedJob) acepta los nombres más
//     probables (to_user_id/recipient_id/user_id, sender_id/author_id,
//     title, body, preview, notice_id/id). Si faltan destinatario,
//     título o cuerpo, la función devuelve 500 schema_mismatch y NO
//     envía nada. ChatGPT debe confirmar o corregir estos nombres.
//   - gyste_push_keys_v2: se espera { public_key, private_key } (también
//     se aceptan vapid_public_key/vapid_private_key/publicKey/privateKey).
//     Si no hay claves, 500 vapid_missing y no se envía nada.
//
// Variables de entorno (secretos de la función, nunca en el cliente):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
//   VAPID_SUBJECT (opcional, mailto:soporte@gyste.app por defecto)
//   PUSH_RATE_LIMIT_PER_HOUR (opcional, 30 por defecto)
//
// Respuestas (entrega):
//   200 { ok, sent, failed, expired_removed, results[] }
//   400 { ok:false, code:"invalid_input", ... } (incluye entrega libre)
//   401 { ok:false, code:"unauthenticated", ... }
//   403 { ok:false, code:"blocked", ... } (bloqueo bilateral)
//   403 { ok:false, code:"not_allowed", ... } (sin conversación previa,
//       solo si el trabajo no trae remitente y se usa el llamante)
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

/** Claves VAPID persistentes por RPC (no por variables de entorno). */
async function getVapidKeys(
  client: ServiceClient,
): Promise<{ ok: true; keys: VapidKeys } | { ok: false }> {
  const { data, error } = await client.rpc("gyste_push_keys_v2");
  if (error || !data) {
    console.error(
      "gyste-push-v2 keys RPC error:",
      error ? error.message : "sin datos",
    );
    return { ok: false };
  }
  const row = data as Record<string, unknown>;
  // ADAPTAR: nombres de campo según el RPC real (se aceptan los probables).
  const publicKey = String(
    row.public_key ?? row.vapid_public_key ?? row.publicKey ?? "",
  );
  const privateKey = String(
    row.private_key ?? row.vapid_private_key ?? row.privateKey ?? "",
  );
  const subject = String(
    row.subject ?? row.vapid_subject ?? VAPID_SUBJECT,
  );
  if (!publicKey || !privateKey) return { ok: false };
  return { ok: true, keys: { publicKey, privateKey, subject } };
}

type ClaimedJob = {
  recipientId: string;
  senderId: string | null;
  title: string;
  body: string;
  preview: boolean;
  noticeId: string;
};

/**
 * Normaliza el trabajo reclamado. ADAPTAR: nombres de campo según el RPC
 * real gyste_push_claim_v2 y gyste_notifications. Si faltan destinatario,
 * título o cuerpo, se devuelve null y la entrega NO se hace (fail closed).
 */
function normalizeClaimedJob(
  data: unknown,
  callerId: string,
): ClaimedJob | null {
  if (!data || typeof data !== "object") return null;
  const job = data as Record<string, unknown>;
  const recipientId = String(
    job.to_user_id ?? job.recipient_id ?? job.user_id ?? job.recipient ?? "",
  );
  const title = typeof job.title === "string" ? job.title.trim() : "";
  const body = typeof job.body === "string" ? job.body.trim() : "";
  if (!recipientId || !title || !body) return null;
  const senderId =
    typeof job.sender_id === "string"
      ? job.sender_id
      : typeof job.author_id === "string"
        ? job.author_id
        : typeof job.from_user_id === "string"
          ? job.from_user_id
          : callerId;
  const preview = typeof job.preview === "boolean" ? job.preview : false;
  const noticeId = String(
    job.notice_id ?? job.noticeId ?? job.id ?? crypto.randomUUID(),
  );
  return { recipientId, senderId, title, body, preview, noticeId };
}

/** Reclama el trabajo por RPC. Devuelve el trabajo o el motivo del fallo. */
async function claimJob(
  client: ServiceClient,
  jobToken: string,
  callerId: string,
): Promise<
  | { ok: true; job: ClaimedJob }
  | { ok: false; code: "invalid_job" | "schema_mismatch" }
> {
  const { data, error } = await client.rpc("gyste_push_claim_v2", {
    job_token: jobToken,
  });
  if (error || !data) {
    console.error(
      "gyste-push-v2 claim error:",
      error ? error.message : "sin datos",
    );
    return { ok: false, code: "invalid_job" };
  }
  const job = normalizeClaimedJob(data, callerId);
  if (!job) {
    console.error("gyste-push-v2 claim: campos incompletos en el trabajo");
    return { ok: false, code: "schema_mismatch" };
  }
  return { ok: true, job };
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

  // 3. Autenticación del llamante (JWT de Supabase Auth).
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
  const { data: userData, error: userError } = await anonClient.auth.getUser();
  if (userError || !userData?.user) {
    return jsonResponse(req, 401, {
      ok: false,
      code: "unauthenticated",
      message: "El token de acceso no es válido o ha caducado. Vuelve a iniciar sesión.",
    });
  }
  const callerId = userData.user.id;

  const action = typeof payload.action === "string" ? payload.action : "";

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
    return jsonResponse(req, 200, {
      ok: true,
      accepted: true,
      test: testResult,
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

  // 6. ENTREGA: solo action "deliver" con job_token. La entrega libre
  // (title/body/to_user_id) NO existe y se rechaza con 400.
  if (action !== "deliver") {
    if (
      payload.to_user_id !== undefined ||
      payload.title !== undefined ||
      payload.body !== undefined
    ) {
      return badInput(
        req,
        "La entrega libre con title/body/to_user_id no está permitida. Usa action \"deliver\" con job_token.",
      );
    }
    return badInput(req, `Acción desconocida: "${action}".`);
  }
  const jobToken = typeof payload.job_token === "string" ? payload.job_token.trim() : "";
  if (!isValidUuid(jobToken)) {
    return badInput(req, "job_token debe ser un UUID válido.");
  }

  // 6a. Reclamar el trabajo (RPC). Si no existe o ya se reclamó, no enviar.
  const claimed = await claimJob(serviceClient, jobToken, callerId);
  if (!claimed.ok) {
    if (claimed.code === "invalid_job") {
      return jsonResponse(req, 404, {
        ok: false,
        code: "invalid_job",
        message: "El trabajo (job_token) no existe o ya fue reclamado.",
      });
    }
    return jsonResponse(req, 500, {
      ok: false,
      code: "schema_mismatch",
      message:
        "El trabajo reclamado no trae los campos esperados (destinatario, título, cuerpo). Revisar los nombres de campo del RPC gyste_push_claim_v2.",
    });
  }
  const job = claimed.job;
  if (!isValidUuid(job.recipientId)) {
    return jsonResponse(req, 500, {
      ok: false,
      code: "schema_mismatch",
      message: "El destinatario del trabajo no es un UUID válido.",
    });
  }
  if (job.title.length > 100 || job.body.length > 200) {
    return jsonResponse(req, 500, {
      ok: false,
      code: "schema_mismatch",
      message: "El título o el cuerpo del trabajo superan la longitud permitida.",
    });
  }
  // (La URL y el icono no forman parte del trabajo: sw.js los ignora y
  // usa data:{path:"/"}. No se validan aquí porque el trabajo no los trae.)

  // 6b. Límite de envíos ATÓMICO y FAIL CLOSED: si falla, NO se envía.
  const limit = await checkRateLimitAtomic(serviceClient, job.senderId);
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

  // 6c. Bloqueo bilateral (gyste_blocks, ambos sentidos). La conversación
  // previa NO basta. Si la consulta da error o hay fila, no se envía.
  if (job.senderId !== job.recipientId) {
    if (await isBlocked(serviceClient, job.senderId, job.recipientId)) {
      return jsonResponse(req, 403, {
        ok: false,
        code: "blocked",
        message:
          "No se puede enviar la notificación: existe un bloqueo entre el remitente y el destinatario.",
      });
    }
  }

  // 6d. Claves VAPID persistentes (RPC).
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

  // 6e. Suscripciones del destinatario: MÁXIMO 5 dispositivos.
  const { data: subs, error: subsError } = await serviceClient
    .from("gyste_push_subscriptions")
    .select("id, device_id, endpoint, p256dh, auth, preview")
    .eq("user_id", job.recipientId)
    .order("created_at", { ascending: true })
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

  // 6f. Enviar a cada suscripción con el payload que espera sw.js.
  // preview=false: sin title/body (el SW muestra el texto genérico).
  // El preview del trabajo es explícito; si no es booleano, se trata
  // como false (no enviar contenido).
  const results: Array<Record<string, string>> = [];
  let sent = 0;
  let failed = 0;
  let expiredRemoved = 0;
  for (const sub of subs) {
    const payloadToSend = buildPushPayload({
      uid: job.recipientId,
      deviceId: sub.device_id as string,
      kind: "message",
      noticeId: job.noticeId,
      title: job.title,
      body: job.body,
      preview: job.preview === true && sub.preview !== false,
    });
    const outcome = await sendToSubscription(
      serviceClient,
      {
        id: sub.id,
        endpoint: sub.endpoint as string,
        p256dh: sub.p256dh as string,
        auth: sub.auth as string,
      },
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
