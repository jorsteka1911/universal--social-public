// supabase/functions/gyste-push-v2/index.ts — v2.0 (2026-12-09)
//
// GYSTE — Notificaciones push (Web Push / VAPID). Edge Function (Deno).
// Incidencias #14 y #15.
//
// v2.0 ES UNA ADAPTACIÓN, NO UN REEMPLAZO. La v1 ya está desplegada y
// activa en Supabase, y el cliente de GYSTE (index.html + sw.js) ya tiene
// un contrato con ella. La v1.0 de Muse (commit c5f538d) rompía ese
// contrato y se retira. Esta versión conserva el contrato exacto:
//
//   GET  (sin cuerpo)  -> { publicKey }   (la clave pública VAPID)
//   POST { action:"subscribe", deviceId, endpoint, p256dh, auth, preview }
//       -> guarda la suscripción y envía un aviso de prueba;
//          responde { ok:true, accepted:true, test:"sent"|"failed" }.
//          Si el aviso rebota (404/410), borra la suscripción y responde
//          { ok:false, accepted:false, code:"subscription_expired" }.
//   POST { action:"unsubscribe", deviceId }
//       -> borra la suscripción de ese dispositivo. { ok:true, removed }.
//   POST { to_user_id, title, body, url?, icon? }  (entrega)
//       -> envía a TODAS las suscripciones del destinatario. El payload
//          es el que espera sw.js: { uid, deviceId, kind, title, body,
//          noticeId }. Si la suscripción tiene preview=false, title/body
//          NO se envían: el SW muestra el texto genérico y el contenido
//          del mensaje nunca sale del servidor hacia ese dispositivo.
//
// Correcciones de v2.0 respecto a v1.0 (revisión de ChatGPT, 2026-12-09):
//   - Se conserva GET publicKey, subscribe/unsubscribe, deviceId, preview,
//     accepted y el aviso de prueba. La v1.0 solo aceptaba POST de entrega
//     y su payload habría sido descartado en silencio por sw.js.
//   - ELIMINADO el bypass PUSH_REQUIRE_MESSAGE=false. La comprobación
//     anti-abuso (conversación previa en gyste_messages) SIEMPRE está
//     activa, salvo enviarse a uno mismo. Si las columnas de
//     gyste_messages son distintas, hay que adaptar la consulta; nunca
//     desactivar la comprobación. Si la consulta falla, la función
//     devuelve 500 "schema_mismatch" y no envía nada.
//   - isSafeUrl corregido: "//evil.com/x" (protocolo-relativa) se rechaza.
//     La v1.0 lo aceptaba como ruta interna. Ver validators.ts.
//   - Validación de endpoints y claves de suscripción con la misma regla
//     que el cliente (anfitriones FCM/Mozilla/Apple; p256dh 65 bytes con
//     primer byte 0x04; auth 16 bytes). Ver validators.ts.
//   - LÍMITE DE ENVÍOS: 30 entregas por remitente y hora (variable
//     PUSH_RATE_LIMIT_PER_HOUR; tabla gyste_push_rate_limits, ver
//     push-subscriptions-v02-migracion-compatible.sql). Sin límite, un
//     usuario autenticado podía saturar a un contacto. 429 si se pasa.
//   - La respuesta ya no incluye mensajes de error de los proveedores
//     push (quedan en console.error). Tampoco devuelve endpoints.
//   - Las claves VAPID deben ser las EXISTENTES (las que usó la v1 para
//     registrar las suscripciones actuales). NO generar unas nuevas:
//     con claves nuevas, las suscripciones registradas dejarían de
//     funcionar y todos los usuarios tendrían que volver a aceptar las
//     notificaciones.
//
// Variables de entorno (secretos de la función, nunca en el cliente):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (las EXISTENTES, ver arriba)
//   VAPID_SUBJECT (p. ej. mailto:soporte@gyste.app)
//   PUSH_RATE_LIMIT_PER_HOUR (opcional, 30 por defecto)
//
// Respuestas (entrega):
//   200 { ok, sent, failed, expired_removed, results[] }
//   404 { ok:false, code:"no_subscription", ... }
//   400 { ok:false, code:"invalid_input", ... }
//   401 { ok:false, code:"unauthenticated", ... }
//   403 { ok:false, code:"not_allowed", ... }
//   429 { ok:false, code:"rate_limited", ... }
//   500 { ok:false, code:"vapid_missing" | "schema_mismatch" | "server_error", ... }
//
// NO PROBADO AQUÍ: no hay Deno ni Supabase en este entorno. El despliegue
// y la verificación en vivo (dos cuentas, prueba de registro, aviso de
// prueba, entrega con preview on/off, 404/410, límite) son de ChatGPT
// (ver INSTRUCCIONES_PUSH.md y VERIFICACION_EN_VIVO_15.md).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "https://esm.sh/web-push@3.6.7";
import {
  ALLOWED_ORIGINS,
  isSafeUrl,
  isValidUuid,
  isValidPushEndpoint,
  isValidPushKeys,
  buildPushPayload,
} from "./validators.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT =
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:soporte@gyste.app";
const RATE_LIMIT_PER_HOUR =
  Number(Deno.env.get("PUSH_RATE_LIMIT_PER_HOUR") ?? "30") || 30;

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

/** Límite de entregas por remitente (ventana fija de 1 hora). */
async function checkRateLimit(
  client: ServiceClient,
  senderId: string,
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - 60 * 60 * 1000);
  const { data, error } = await client
    .from("gyste_push_rate_limits")
    .select("window_start, count")
    .eq("sender_id", senderId)
    .maybeSingle();
  if (error || !data) {
    // Si la tabla no existe o falla la lectura, no romper el envío, pero
    // dejar constancia: el límite no está activo hasta ejecutar la migración.
    if (error) {
      console.error("gyste-push-v2 rateLimit read error:", error.message);
    } else {
      await client.from("gyste_push_rate_limits").insert({
        sender_id: senderId,
        window_start: now.toISOString(),
        count: 1,
      });
    }
    return { allowed: true };
  }
  if (new Date(data.window_start as string).getTime() < windowStart.getTime()) {
    await client
      .from("gyste_push_rate_limits")
      .update({ window_start: now.toISOString(), count: 1 })
      .eq("sender_id", senderId);
    return { allowed: true };
  }
  if ((data.count as number) >= RATE_LIMIT_PER_HOUR) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(
        (new Date(data.window_start as string).getTime() + 60 * 60 * 1000 -
          now.getTime()) / 1000,
      ),
    );
    return { allowed: false, retryAfterSeconds };
  }
  await client
    .from("gyste_push_rate_limits")
    .update({ count: (data.count as number) + 1 })
    .eq("sender_id", senderId);
  return { allowed: true };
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
      // Suscripción expirada: borrarla si tiene id de fila conocido.
      if (sub.id !== null && sub.id !== undefined) {
        await client.from("gyste_push_subscriptions").delete().eq("id", sub.id);
      }
      return "expired";
    }
    // El detalle del proveedor queda solo en los registros del servidor.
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
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    return jsonResponse(req, 500, {
      ok: false,
      code: "vapid_missing",
      message:
        "Faltan las claves VAPID (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) en los secretos de la función. Deben ser las claves EXISTENTES de la v1, no unas nuevas (ver cabecera).",
    });
  }

  // 1. GET sin cuerpo: el cliente pide la clave pública VAPID.
  if (req.method === "GET") {
    return jsonResponse(req, 200, { publicKey: VAPID_PUBLIC_KEY });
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

  // 3. Autenticación del remitente (JWT de Supabase Auth).
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return jsonResponse(req, 401, {
      ok: false,
      code: "unauthenticated",
      message:
        "Falta el token de acceso (Authorization: Bearer <token>). El remitente debe haber iniciado sesión.",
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
  const senderId = userData.user.id;

  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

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
          user_id: senderId,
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
    // Aviso de prueba: el SW muestra "Notificaciones activadas. Este es tu
    // aviso de prueba." (kind "test"). Si rebota, la suscripción no sirve.
    const noticeId = crypto.randomUUID();
    const testResult = await sendToSubscription(
      serviceClient,
      { id: null, endpoint, p256dh, auth },
      buildPushPayload({
        uid: senderId,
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
        .eq("user_id", senderId)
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
      .eq("user_id", senderId)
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

  // 6. ENTREGA (sin action, o action "deliver").
  if (action !== "" && action !== "deliver") {
    return badInput(req, `Acción desconocida: "${action}".`);
  }
  const toUserId = typeof payload.to_user_id === "string" ? payload.to_user_id.trim() : "";
  const title = typeof payload.title === "string" ? payload.title.trim() : "";
  const body = typeof payload.body === "string" ? payload.body.trim() : "";
  const url = typeof payload.url === "string" ? payload.url.trim() : "";
  const icon = typeof payload.icon === "string" ? payload.icon.trim() : "/icon-192.png";
  if (!toUserId || !title || !body) {
    return badInput(
      req,
      "Faltan campos obligatorios: to_user_id, title y body son necesarios.",
    );
  }
  if (title.length > 100 || body.length > 200) {
    return badInput(
      req,
      "El título no puede pasar de 100 caracteres ni el cuerpo de 200.",
    );
  }
  // to_user_id debe ser un UUID válido: se usa dentro del filtro .or() de
  // PostgREST y un valor con comas o paréntesis podría manipular el filtro.
  if (!isValidUuid(toUserId)) {
    return badInput(req, "to_user_id debe ser un UUID válido.");
  }
  if (url && !isSafeUrl(url)) {
    return badInput(
      req,
      "La URL de destino debe ser una ruta interna de GYSTE (empieza por /) o uno de sus dos dominios oficiales.",
    );
  }
  if (icon && !isSafeUrl(icon)) {
    return badInput(
      req,
      "El icono debe ser una ruta interna de GYSTE (empieza por /) o uno de sus dos dominios oficiales.",
    );
  }

  // 6a. Límite de envíos por remitente (30/hora por defecto).
  const limit = await checkRateLimit(serviceClient, senderId);
  if (!limit.allowed) {
    return jsonResponse(req, 429, {
      ok: false,
      code: "rate_limited",
      message:
        `Has alcanzado el límite de ${RATE_LIMIT_PER_HOUR} notificaciones por hora. Inténtalo de nuevo en ${limit.retryAfterSeconds ?? 60} segundos.`,
      retry_after_seconds: limit.retryAfterSeconds ?? 60,
    });
  }

  // 6b. Regla anti-abuso: el remitente solo notifica a alguien con quien ya
  // tiene una conversación, o a sí mismo (prueba). SIN BYPASS: ya no existe
  // PUSH_REQUIRE_MESSAGE=false. Si las columnas de gyste_messages son
  // distintas (p. ej. from_id/to_id), adaptar esta consulta; nunca
  // desactivar la comprobación. Si la consulta falla, 500 y no se envía.
  if (senderId !== toUserId) {
    const { data: convo, error: convoError } = await serviceClient
      .from("gyste_messages")
      .select("id")
      .or(
        `and(sender_id.eq.${senderId},recipient_id.eq.${toUserId}),and(sender_id.eq.${toUserId},recipient_id.eq.${senderId})`,
      )
      .limit(1);
    if (convoError) {
      console.error("gyste-push-v2 schema_mismatch:", convoError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "schema_mismatch",
        message:
          "No se pudo comprobar la conversación previa en gyste_messages. Adapta los nombres de columna (sender_id/recipient_id) a los reales del repositorio. El detalle quedó registrado en los registros de la función.",
      });
    }
    if (!convo || convo.length === 0) {
      return jsonResponse(req, 403, {
        ok: false,
        code: "not_allowed",
        message:
          "No puedes enviar notificaciones push a este usuario porque no tenéis ninguna conversación previa. Envía primero un mensaje dentro de GYSTE.",
      });
    }
  }

  // 6c. Suscripciones del destinatario.
  const { data: subs, error: subsError } = await serviceClient
    .from("gyste_push_subscriptions")
    .select("id, device_id, endpoint, p256dh, auth, preview")
    .eq("user_id", toUserId);
  if (subsError) {
    console.error("gyste-push-v2 subsError:", subsError.message);
    return jsonResponse(req, 500, {
      ok: false,
      code: "server_error",
      message:
        "No se pudieron leer las suscripciones push. Comprueba que existe la tabla gyste_push_subscriptions (ver push-subscriptions-v02-migracion-compatible.sql). El detalle quedó registrado en los registros de la función.",
    });
  }
  if (!subs || subs.length === 0) {
    return jsonResponse(req, 404, {
      ok: false,
      code: "no_subscription",
      message:
        "El destinatario no tiene ninguna suscripción push registrada. Debe abrir GYSTE, aceptar las notificaciones y registrar su dispositivo (permiso + service worker + suscripción VAPID).",
    });
  }

  // 6d. Enviar a cada suscripción con el payload que espera sw.js.
  // preview=false: sin title/body (el SW muestra el texto genérico).
  const noticeId = crypto.randomUUID();
  const results: Array<Record<string, string>> = [];
  let sent = 0;
  let failed = 0;
  let expiredRemoved = 0;
  for (const sub of subs) {
    const payloadToSend = buildPushPayload({
      uid: toUserId,
      deviceId: sub.device_id as string,
      kind: "message",
      noticeId,
      title,
      body,
      preview: sub.preview !== false,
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
