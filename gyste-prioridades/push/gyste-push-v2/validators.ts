// supabase/functions/gyste-push-v2/validators.ts
//
// Validadores puros de gyste-push-v2 (sin APIs de Deno ni de Supabase).
// Se prueban con validators.test.ts (Deno) y la misma lógica se ejecuta
// en node para verificarla aquí (node --test con type-stripping).
// v2.0 (2026-12-09): adaptación al contrato v1 existente (ver index.ts).
// Corrección principal: isSafeUrl rechazaba solo URLs externas con
// esquema, pero aceptaba "//evil.com/x" (protocolo-relativa) porque
// empezaba por "/". Eso era un bypass real. Ahora "//" se rechaza.

// Dominios oficiales de GYSTE.
export const ALLOWED_ORIGINS: string[] = [
  "https://gyste2025.vercel.app",
  "https://gyste-app.vercel.app",
];

// Anfitriones push permitidos (los mismos que valida el cliente de GYSTE
// en push-subscription-validation.mjs).
export const ALLOWED_PUSH_HOSTS: string[] = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
];

/**
 * ¿Es segura una URL de destino (url/icono de la notificación)?
 * Solo: ruta interna "/..." (una sola barra) o uno de los dos dominios
 * oficiales. Se rechazan las URLs protocolo-relativas ("//evil.com/x"),
 * que el navegador resolvería como https://evil.com/x.
 */
export function isSafeUrl(url: string, allowedOrigins: string[] = ALLOWED_ORIGINS): boolean {
  if (url.startsWith("//")) return false;
  if (url.startsWith("/")) return true;
  return allowedOrigins.some((origin) => url === origin || url.startsWith(origin + "/"));
}

/** ¿Es un UUID con el formato esperado? */
export function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/**
 * ¿Es un endpoint push válido (misma regla que el cliente)?
 * https, sin usuario/contraseña, sin puerto, sin hash, y anfitrión en la
 * lista permitida (FCM, Mozilla, Apple).
 */
export function isValidPushEndpoint(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (u.username || u.password || u.port || u.hash) return false;
  return ALLOWED_PUSH_HOSTS.includes(u.hostname);
}

function base64UrlToBytes(value: string): Uint8Array | null {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/") +
      "=".repeat((4 - (value.length % 4)) % 4);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * ¿Son válidas las claves de la suscripción (misma regla que el cliente)?
 * p256dh: 87 caracteres base64url = 65 bytes, primer byte 0x04.
 * auth: 22 caracteres base64url = 16 bytes.
 */
export function isValidPushKeys(p256dh: string, auth: string): boolean {
  if (p256dh.length !== 87 || auth.length !== 22) return false;
  const p = base64UrlToBytes(p256dh);
  const a = base64UrlToBytes(auth);
  if (!p || p.length !== 65 || p[0] !== 0x04) return false;
  if (!a || a.length !== 16) return false;
  return true;
}

export type PushKind = string; // el tipo REAL de la notificación (p. ej. "message")

/**
 * Vista previa del aviso, con la MISMA lógica que el cliente de GYSTE
 * (index.html, gysteNoticePreview): etiqueta por tipo de medio + cuerpo
 * del mensaje, recortado a 240 caracteres. El cliente solo la calcula
 * cuando el mensaje asociado pertenece al remitente y al destinatario
 * de la notificación; esa comprobación la hace index.ts, no esta función.
 */
export function gysteNoticePreview(message: {
  content?: unknown;
  media_type?: unknown;
}): string {
  const type = String(message.media_type ?? "");
  const body = String(message.content ?? "").trim();
  const label = type.startsWith("audio/")
    ? "Mensaje de voz"
    : type.startsWith("image/")
      ? "Fotografía"
      : type.startsWith("video/")
        ? "Vídeo"
        : "";
  return Array.from(label ? (body ? label + " · " + body : label) : body)
    .slice(0, 240)
    .join("");
}

/**
 * Título del aviso, con la MISMA lógica que el cliente de GYSTE
 * (index.html, gysteNoticeLabel): "{nombre del actor} {texto del aviso}".
 * Si no hay nombre, "Una persona"; si no hay texto, "ha enviado un aviso".
 */
export function gysteNoticeLabel(actorName: string, message: string): string {
  return (actorName || "Una persona") + " " + String(message || "ha enviado un aviso");
}

/**
 * Reintenta una operación asíncrona hasta N veces, con esperas crecientes.
 * Solo para operaciones de LECTURA o sin efectos secundarios (leer las
 * claves, leer la notificación, leer las suscripciones, comprobar el
 * bloqueo). NO se usa para el RPC de límite (tiene efecto secundario:
 * incrementa el contador) ni para reclamar el trabajo (lo consume).
 * El `delay` es inyectable para poder probar la lógica sin esperar.
 * La reclamación del trabajo tiene una caducidad de 10 minutos, así que
 * los reintentos deben caber en esa ventana (3 intentos con 500 ms, 1 s
 * y 2 s = ~3,5 s como máximo).
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
  delaysMs: number[] = [500, 1000, 2000],
  delay: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  let lastError: unknown = null;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < attempts - 1 && i < delaysMs.length) {
        await delay(delaysMs[i]);
      }
    }
  }
  throw lastError;
}

/**
 * Construye el payload que espera el service worker de GYSTE (sw.js).
 * El SW descarta silenciosamente cualquier push sin uid/deviceId que
 * coincidan con el dispositivo activo. Si preview es false, NO se incluyen
 * title/body: el SW muestra entonces el texto genérico ("Tienes actividad
 * nueva. Abre GYSTE para consultarla.") y el contenido del mensaje nunca
 * sale del servidor hacia ese dispositivo.
 */
export function buildPushPayload(input: {
  uid: string;
  deviceId: string;
  kind: PushKind;
  noticeId: string;
  title?: string;
  body?: string;
  preview: boolean;
}): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    uid: input.uid,
    deviceId: input.deviceId,
    kind: input.kind,
    noticeId: input.noticeId,
  };
  if (input.preview) {
    if (input.title !== undefined) payload.title = input.title;
    if (input.body !== undefined) payload.body = input.body;
  }
  return payload;
}

// ---- v2.4 (2026-12-09): recuperación de trabajos fallidos,
// idempotencia por (notification_id, device_id), confirmación por
// dispositivo y límite atómico de suscripciones. ----

/** Número máximo de intentos de entrega de un trabajo (1 inicial + re-impulsos). */
export const MAX_DELIVERY_ATTEMPTS = 5;

/**
 * Estado por dispositivo en la respuesta de deliver/retry.
 * "accepted" = el PROVEEDOR push aceptó el envío (HTTP 201 de
 * web-push). NO significa "recibido en el teléfono": eso solo lo sabe
 * el cliente (ver action "receipt"). "skipped_duplicate" = este
 * dispositivo ya aceptó esta notificación antes (idempotencia).
 */
export type DeliveryResultStatus =
  | "accepted"
  | "expired"
  | "failed"
  | "skipped_duplicate";

/**
 * Resume los resultados por dispositivo de una entrega en los
 * contadores de la respuesta. "sent" se conserva por compatibilidad
 * con la v2.3 (es el mismo número que "accepted_by_provider").
 * Un estado desconocido no se cuenta (no se inventa un resultado).
 */
export function summarizeDeliveryResults(
  results: Array<{ status: DeliveryResultStatus }>,
): {
  sent: number;
  accepted_by_provider: number;
  failed: number;
  expired_removed: number;
  skipped_duplicates: number;
} {
  let accepted = 0;
  let failed = 0;
  let expired = 0;
  let skipped = 0;
  for (const r of results) {
    if (r.status === "accepted") accepted++;
    else if (r.status === "failed") failed++;
    else if (r.status === "expired") expired++;
    else if (r.status === "skipped_duplicate") skipped++;
  }
  return {
    sent: accepted,
    accepted_by_provider: accepted,
    failed,
    expired_removed: expired,
    skipped_duplicates: skipped,
  };
}

/**
 * ¿Ya se envió esta notificación a este dispositivo? Solo un registro
 * con status "accepted" (el proveedor aceptó el push) bloquea el
 * reenvío. Un "failed", "expired" o "sending" NO bloquea: el reintento
 * puede volver a intentarlo (y un "expired" significa además que la
 * suscripción se borrará). Sin registro (null/undefined), no se envió.
 * NOTA: en la función (index.ts) esta regla la aplica el RPC
 * gyste_push_try_claim_send de forma atómica (ver
 * push-delivery-log-v01.sql); esta función pura documenta y prueba la
 * regla sin tocar la base de datos.
 */
export function isAlreadySent(logStatus: string | null | undefined): boolean {
  return logStatus === "accepted";
}

/**
 * Clasifica un código de fallo de entrega: "terminal" (reintentarlo no
 * sirve: bloqueo, sin suscripción, contenido inválido, intentos
 * agotados) o "retryable" (puede recuperarse: fallo temporal, límite,
 * claves, registro de entregas). El re-impulso solo reintenta los
 * "retryable"; los "terminal" se marcan como terminados. Un código
 * desconocido se trata como "retryable" (acotado por
 * MAX_DELIVERY_ATTEMPTS): es más seguro reintentar un fallo que no se
 * entiende que dar por perdida una notificación.
 */
export type FailureKind = "terminal" | "retryable";

const TERMINAL_FAILURE_CODES = new Set([
  "blocked",
  "no_subscription",
  "all_expired",
  "schema_mismatch",
  "invalid_job",
  "max_attempts_reached",
]);

export function failureKind(code: string): FailureKind {
  return TERMINAL_FAILURE_CODES.has(code) ? "terminal" : "retryable";
}

/**
 * Espera antes del siguiente re-impulso, con retroceso creciente
 * (backoff): 1 min, 5 min, 15 min y 60 min. `failedAttempts` es el
 * número de intentos que ya han fallado (1 tras el primer fallo).
 * A partir del 4.º intento fallido, la espera es siempre de 60 min.
 */
export function retryDelayMs(failedAttempts: number): number {
  const delays = [60_000, 300_000, 900_000, 3_600_000];
  const index = Math.min(
    Math.max(failedAttempts - 1, 0),
    delays.length - 1,
  );
  return delays[index];
}

/**
 * ¿Es válida una confirmación de recepción (receipt)? noticeId y
 * deviceId deben ser UUID. La comprobación de que la notificación
 * pertenece al llamante la hace index.ts (no esta función pura).
 */
export function isValidReceipt(noticeId: string, deviceId: string): boolean {
  return isValidUuid(noticeId) && isValidUuid(deviceId);
}
