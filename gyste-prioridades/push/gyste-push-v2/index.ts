// supabase/functions/gyste-push-v2/index.ts
//
// GYSTE — Notificaciones push (Web Push / VAPID).
// Edge Function de Supabase (Deno). Incidencia #14 y #15.
//
// Qué hace: recibe una petición autenticada (el remitente envía un mensaje
// a otro usuario) y entrega una notificación Web Push a TODAS las
// suscripciones registradas del destinatario. Si una suscripción expiró
// (el servicio push responde 404 o 410), la elimina de la tabla y lo
// informa en la respuesta. No inventa suscripciones ni envía a nadie
// que no tenga una suscripción registrada.
//
// Seguridad:
// - Solo acepta POST con un JWT válido de Supabase Auth (el despliegue
//   usa la verificación JWT por defecto de Supabase; además la función
//   vuelve a comprobar el usuario con auth.getUser).
// - El remitente solo puede notificar a alguien con quien ya tiene una
//   conversación en gyste_messages, o a sí mismo (prueba). Esto impide
//   que un usuario autenticado envíe push a desconocidos. La comprobación
//   se puede desactivar con la variable PUSH_REQUIRE_MESSAGE=false si el
//   esquema de gyste_messages difiere y aún no se ha adaptado (ver
//   INSTRUCCIONES_PUSH.md). Si la consulta falla por columnas inexistentes,
//   la función devuelve 500 con el código "schema_mismatch" y un mensaje
//   genérico; nunca permite en silencio.
// - PUSH_REQUIRE_MESSAGE=false es SOLO una medida temporal de diagnóstico:
//   con la comprobación desactivada, cualquier usuario autenticado puede
//   enviar push a cualquier otro. Debe volver a "true" (o eliminarse la
//   variable) en cuanto se confirme el esquema de gyste_messages.
// - Sin limitación de envíos por usuario: un remitente autenticado puede
//   llamar a la función muchas veces seguidas y saturar de notificaciones
//   a un contacto. Es un hueco conocido (ver REVISION_SEGURIDAD.md):
//   hay que añadir un límite (por remitente y día) antes de comercializar.
// - La respuesta nunca devuelve los endpoints push del destinatario (son
//   credenciales del dispositivo): solo el identificador de fila y el estado.
// - El cliente debe mostrar title/body como texto plano, nunca como HTML.
// - to_user_id se valida como UUID antes de usarlo en el filtro de
//   PostgREST, y el icono se valida igual que la URL (ruta interna o
//   dominio oficial).
// - La URL de destino solo puede ser una ruta interna de GYSTE (empieza
//   por "/") o uno de los dos dominios oficiales. No se aceptan URLs
//   externas arbitrarias (evita usar la notificación como redirección).
//
// Variables de entorno (secretos de la función, nunca en el cliente):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (p. ej. mailto:soporte@gyste.app)
//   PUSH_REQUIRE_MESSAGE (opcional, "true" por defecto)
//
// Petición (POST, JSON):
//   {
//     "to_user_id": "uuid-del-destinatario",
//     "title": "Nuevo mensaje de Ana",
//     "body": "Hola, ¿cómo estás?",
//     "url": "/chat?uid=...",        // opcional, ruta interna de GYSTE
//     "tag": "mensaje",             // opcional, agrupa notificaciones
//     "icon": "/icon-192.png"       // opcional
//   }
//
// Respuestas:
//   200 { ok, sent, failed, expired_removed, results[] } — entrega hecha
//       (results indica por suscripción: sent / expired / failed).
//   404 { ok:false, code:"no_subscription", ... } — el destinatario no
//       tiene ninguna suscripción push registrada.
//   400 { ok:false, code:"invalid_input", ... } — faltan campos o son inválidos.
//   401 { ok:false, code:"unauthenticated", ... } — sin JWT válido.
//   403 { ok:false, code:"not_allowed", ... } — remitente sin conversación
//       previa con el destinatario.
//   500 { ok:false, code:"vapid_missing" | "schema_mismatch" | "server_error", ... }

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "https://esm.sh/web-push@3.6.7";

// Dominios oficiales de GYSTE (orígenes permitidos para CORS y para la URL).
const ALLOWED_ORIGINS = [
  "https://gyste2025.vercel.app",
  "https://gyste-app.vercel.app",
];

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT =
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:soporte@gyste.app";
const PUSH_REQUIRE_MESSAGE =
  (Deno.env.get("PUSH_REQUIRE_MESSAGE") ?? "true").toLowerCase() !== "false";

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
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

// La URL de destino solo puede ser una ruta interna o un dominio oficial.
function isSafeUrl(url: string): boolean {
  if (url.startsWith("/")) return true;
  return ALLOWED_ORIGINS.some((origin) => url.startsWith(origin + "/") || url === origin);
}

Deno.serve(async (req: Request) => {
  // Preflight CORS.
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResponse(req, 405, {
      ok: false,
      code: "method_not_allowed",
      message: "Esta función solo acepta POST.",
    });
  }

  // 1. Variables imprescindibles.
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
        "Faltan las claves VAPID (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) en los secretos de la función. Generarlas con: npx web-push generate-vapid-keys",
    });
  }

  // 2. Cuerpo de la petición.
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse(req, 400, {
      ok: false,
      code: "invalid_input",
      message: "El cuerpo debe ser JSON válido.",
    });
  }
  const toUserId = typeof payload.to_user_id === "string" ? payload.to_user_id.trim() : "";
  const title = typeof payload.title === "string" ? payload.title.trim() : "";
  const body = typeof payload.body === "string" ? payload.body.trim() : "";
  const url = typeof payload.url === "string" ? payload.url.trim() : "";
  const tag = typeof payload.tag === "string" ? payload.tag.trim() : "gyste";
  const icon = typeof payload.icon === "string" ? payload.icon.trim() : "/icon-192.png";

  if (!toUserId || !title || !body) {
    return jsonResponse(req, 400, {
      ok: false,
      code: "invalid_input",
      message:
        "Faltan campos obligatorios: to_user_id, title y body son necesarios.",
    });
  }
  if (title.length > 100 || body.length > 200) {
    return jsonResponse(req, 400, {
      ok: false,
      code: "invalid_input",
      message: "El título no puede pasar de 100 caracteres ni el cuerpo de 200.",
    });
  }
  // to_user_id debe ser un UUID válido: se usa dentro del filtro .or() de
  // PostgREST y un valor con comas o paréntesis podría manipular el filtro.
  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!UUID_RE.test(toUserId)) {
    return jsonResponse(req, 400, {
      ok: false,
      code: "invalid_input",
      message: "to_user_id debe ser un UUID válido.",
    });
  }
  if (tag.length > 50) {
    return jsonResponse(req, 400, {
      ok: false,
      code: "invalid_input",
      message: "El tag no puede pasar de 50 caracteres.",
    });
  }
  // El icono, como la URL, solo puede ser una ruta interna o un dominio
  // oficial: un icono externo arbitrario podría usarse para rastrear al
  // destinatario. El valor por defecto ("/icon-192.png") es seguro.
  if (icon && !isSafeUrl(icon)) {
    return jsonResponse(req, 400, {
      ok: false,
      code: "invalid_input",
      message:
        "El icono debe ser una ruta interna de GYSTE (empieza por /) o uno de sus dos dominios oficiales.",
    });
  }
  if (url && !isSafeUrl(url)) {
    return jsonResponse(req, 400, {
      ok: false,
      code: "invalid_input",
      message:
        "La URL de destino debe ser una ruta interna de GYSTE (empieza por /) o uno de sus dos dominios oficiales.",
    });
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

  // 4. Regla anti-abuso: el remitente solo notifica a alguien con quien ya
  // tiene una conversación, o a sí mismo (prueba). Se salta si
  // PUSH_REQUIRE_MESSAGE=false.
  // NOTA PARA CHATGPT: las columnas de gyste_messages deben confirmarse en
  // el repo. Si son distintas (p. ej. from_id/to_id), adaptar esta consulta
  // y NO desactivar la comprobación sin más. Si la consulta falla por
  // columnas inexistentes, la función devuelve 500 "schema_mismatch".
  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  if (PUSH_REQUIRE_MESSAGE && senderId !== toUserId) {
    const { data: convo, error: convoError } = await serviceClient
      .from("gyste_messages")
      .select("id")
      .or(
        `and(sender_id.eq.${senderId},recipient_id.eq.${toUserId}),and(sender_id.eq.${toUserId},recipient_id.eq.${senderId})`,
      )
      .limit(1);
    if (convoError) {
      // No devolver el mensaje de error de la base de datos al cliente:
      // puede revelar detalles del esquema. Se registra en el servidor.
      console.error("gyste-push-v2 schema_mismatch:", convoError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "schema_mismatch",
        message:
          "No se pudo comprobar la conversación previa en gyste_messages. Adapta los nombres de columna (sender_id/recipient_id) a los reales del repositorio, o pon PUSH_REQUIRE_MESSAGE=false solo como medida temporal. El detalle quedó registrado en los registros de la función.",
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

  // 5. Suscripciones del destinatario (cliente de servicio: la RLS no
  // bloquea al service_role, y el destinatario nunca ve suscripciones ajenas).
  const { data: subs, error: subsError } = await serviceClient
    .from("gyste_push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", toUserId);
  if (subsError) {
    // No devolver el mensaje de error de la base de datos al cliente.
    console.error("gyste-push-v2 subsError:", subsError.message);
    return jsonResponse(req, 500, {
      ok: false,
      code: "server_error",
      message:
        "No se pudieron leer las suscripciones push. Comprueba que existe la tabla gyste_push_subscriptions (ver push-subscriptions-v01.sql). El detalle quedó registrado en los registros de la función.",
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

  // 6. Enviar a cada suscripción. Las expiradas (404/410) se eliminan.
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  const notification = JSON.stringify({ title, body, url: url || "/", tag, icon });
  const results: Array<Record<string, string>> = [];
  let sent = 0;
  let failed = 0;
  let expiredRemoved = 0;

  for (const sub of subs) {
    const subscription = {
      endpoint: sub.endpoint as string,
      keys: { p256dh: sub.p256dh as string, auth: sub.auth as string },
    };
    try {
      await webpush.sendNotification(subscription, notification, { TTL: 86400 });
      sent++;
      // Nunca devolver el endpoint push del destinatario: es una
      // credencial del dispositivo. Solo su identificador de fila.
      results.push({ subscription_id: sub.id as string, status: "sent" });
    } catch (err) {
      const statusCode =
        (err as { statusCode?: number }).statusCode ??
        (err as { status?: number }).status ?? 0;
      if (statusCode === 404 || statusCode === 410) {
        // Suscripción expirada o revocada: eliminarla para no reintentarla.
        await serviceClient
          .from("gyste_push_subscriptions")
          .delete()
          .eq("id", sub.id);
        expiredRemoved++;
        results.push({
          subscription_id: sub.id as string,
          status: "expired",
          action: "suscripción eliminada de la tabla",
        });
      } else {
        failed++;
        results.push({
          subscription_id: sub.id as string,
          status: "failed",
          error: (err as Error).message ?? "error desconocido del servicio push",
        });
      }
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
