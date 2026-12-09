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
 *
 * v2.5 (Misión 1) — campos opcionales nuevos:
 * - receiptTokens: tokens de confirmación de alcance limitado (ver
 *   createReceiptToken), UNO POR ESTADO ({ received, opened }). Viajan
 *   SOLO en el payload del push (cifrado de extremo a extremo por Web
 *   Push hacia la suscripción del dispositivo): son la credencial que
 *   el SW presenta para confirmar ese estado de ESTA notificación en
 *   ESTE dispositivo. No son un JWT ni dan acceso a nada más.
 * - from: uid del actor, como dato de ENRUTADO para la tabla blanca de
 *   destinos del SW (ERROR 007): en kind "message" permite abrir esa
 *   conversación. No es contenido de mensaje. En kind "call" el actor
 *   viaja dentro de call.from.
 * - call: metadatos de invitación de llamada (kind "call"). Son datos
 *   de ENRUTADO (qué llamada abrir al tocar el aviso), no contenido de
 *   mensajes: viajan aunque preview sea false, para que el SW pueda
 *   abrir la llamada correcta. El NOMBRE de quien llama solo viaja en
 *   title, y title sigue gobernado por preview como siempre.
 * NUNCA se incluye una URL de destino libre: el SW resuelve el destino
 * contra su tabla blanca de destinos internos a partir de kind y de
 * estos identificadores (ERROR 007).
 */
export function buildPushPayload(input: {
  uid: string;
  deviceId: string;
  kind: PushKind;
  noticeId: string;
  title?: string;
  body?: string;
  preview: boolean;
  receiptTokens?: { received: string; opened: string };
  from?: string;
  call?: {
    callId: string;
    from: string;
    video: boolean;
    expiresAt: number;
  };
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
  if (input.receiptTokens) payload.receiptTokens = input.receiptTokens;
  if (input.from) payload.from = input.from;
  if (input.call) payload.call = input.call;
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
  // v2.5: la invitación de llamada ya caducó cuando se iba a entregar;
  // reimpulsarla no sirve (la llamada ya no existe).
  "call_expired",
  // v2.5 (ERROR 004): la invitación persistida ya no está vigente
  // (aceptada, rechazada, cancelada o marcada caducada en el servidor)
  // cuando se iba a entregar; tampoco sirve reimpulsarla.
  "call_not_live",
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

// ---- v2.4.1 (2026-12-09): correcciones de ChatGPT tras revisar la
// v2.4 contra el Supabase real: (1) device_id es UUID (corrección en
// los SQL, sin lógica aquí); (2) reclamación + registro en una sola
// transacción (RPC gyste_push_claim_record_v1; aquí solo se clasifica
// su error); (3) re-impulso programado (action "retry_due", protegida
// por secreto) y comprobación de receipts antes de reenviar una
// reclamación obsoleta. ----

/**
 * ¿Es válido el secreto de cron presentado en la cabecera x-cron-secret?
 * Solo si hay un secreto CONFIGURADO (expected no vacío) y el presentado
 * coincide exactamente. Sin secreto configurado, NADA es válido: la
 * acción retry_due queda desactivada (index.ts responde 503 antes de
 * llamar aquí). La comparación recorre siempre toda la cadena (tiempo
 * aproximadamente constante) para no filtrar el secreto por tiempos.
 */
export function isValidCronSecret(
  provided: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  if (!expected) return false;
  if (!provided) return false;
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i++) {
    diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Clasifica el error del RPC envoltorio gyste_push_claim_record_v1:
 * "missing_function" si el RPC no existe en Supabase (la migración
 * push-claim-record-v01.sql no se ha ejecutado: PostgREST devuelve
 * PGRST202; Postgres, el SQLSTATE 42883) u "other" para cualquier otro
 * error. La distinción importa: sin el envoltorio, la función NO debe
 * reclamar el trabajo sin atomicidad (responde 500
 * deployment_incomplete); con cualquier otro error, la transacción del
 * envoltorio se revirtió y el trabajo tampoco se consumió (500
 * claim_failed). En ambos casos el trabajo sigue reclamable.
 */
export type ClaimRecordErrorKind = "missing_function" | "other";

export function classifyClaimRecordError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): ClaimRecordErrorKind {
  if (!error) return "other";
  const code = String(error.code ?? "");
  if (code === "PGRST202" || code === "42883") return "missing_function";
  const message = String(error.message ?? "").toLowerCase();
  if (
    message.includes("gyste_push_claim_record_v1") &&
    (message.includes("could not find") ||
      message.includes("does not exist") ||
      message.includes("not found"))
  ) {
    return "missing_function";
  }
  return "other";
}

/**
 * ¿Le toca ya el re-impulso a esta fila de gyste_push_failed_deliveries?
 * Solo si está 'pending', no ha agotado los intentos
 * (MAX_DELIVERY_ATTEMPTS) y su hora de reintento ya llegó
 * (next_retry_at null = sin espera programada: le toca). Una fecha
 * ilegible no bloquea el re-impulso (se trata como vencida): la fila la
 * escribió la propia función y un dato corrupto no debe perder la
 * notificación. Es la MISMA regla que aplica la consulta de index.ts;
 * esta función pura la documenta y la prueba sin base de datos.
 */
export function isDueRetry(
  row: {
    status: string;
    attempt_count: number;
    next_retry_at: string | null;
  },
  nowMs: number,
): boolean {
  if (row.status !== "pending") return false;
  if (row.attempt_count >= MAX_DELIVERY_ATTEMPTS) return false;
  if (row.next_retry_at === null) return true;
  const t = Date.parse(row.next_retry_at);
  if (Number.isNaN(t)) return true;
  return t <= nowMs;
}

/**
 * Selecciona los trabajos vencidos de una lista de filas, en el orden
 * en que deben procesarse (primero los de hora de reintento más antigua;
 * los de next_retry_at null, los primeros; desempate por created_at) y
 * con el límite de lote indicado. La usa action "retry_due" sobre las
 * filas candidatas que lee de la tabla.
 */
export function selectDueJobs<
  T extends {
    status: string;
    attempt_count: number;
    next_retry_at: string | null;
    created_at?: string;
  },
>(rows: T[], nowMs: number, limit: number): T[] {
  const timeOf = (value: string | null | undefined): number => {
    if (!value) return 0;
    const t = Date.parse(value);
    return Number.isNaN(t) ? 0 : t;
  };
  return rows
    .filter((r) => isDueRetry(r, nowMs))
    .sort((a, b) => {
      const byRetry = timeOf(a.next_retry_at) - timeOf(b.next_retry_at);
      if (byRetry !== 0) return byRetry;
      return timeOf(a.created_at) - timeOf(b.created_at);
    })
    .slice(0, Math.max(limit, 0));
}

/**
 * Ventana tras la cual una reclamación de envío en estado 'sending' se
 * considera OBSOLETA (la función se cayó entre reclamar y marcar el
 * resultado): 10 minutos, la misma que la caducidad del trabajo y la
 * recuperación del RPC gyste_push_try_claim_send.
 */
export const STALE_SEND_CLAIM_MS = 600_000;

export type ResendDecision = "proceed" | "skip_receipt_confirmed";

/**
 * Antes de reenviar a un dispositivo: ¿hay que saltárselo porque el
 * teléfono YA confirmó la recepción? Solo en un caso muy concreto: la
 * fila del registro de entregas está en 'sending' OBSOLETA (el proceso
 * anterior se cayó después de enviar pero antes de marcar 'accepted')
 * Y existe un receipt para (notification_id, device_id). Entonces el
 * envío original SÍ llegó: index.ts marca la fila 'accepted' y no
 * reenvía. En cualquier otro caso, "proceed": la reclamación atómica
 * del RPC decide (si la fila ya es 'accepted', no se reenvía igualmente).
 * NOTA: esta regla no cierra del todo la ventana de duplicados — si el
 * proveedor aceptó pero el teléfono nunca confirmó (apagado, sin
 * cobertura, SW sin el cambio de receipt), el reenvío puede duplicar;
 * ver la documentación honesta en INSTRUCCIONES_PUSH.md §8.
 */
export function resendDecision(input: {
  logStatus: string | null | undefined;
  logSentAt: string | null | undefined;
  receiptExists: boolean;
  nowMs: number;
}): ResendDecision {
  if (input.logStatus !== "sending") return "proceed";
  if (!input.receiptExists) return "proceed";
  const t = input.logSentAt ? Date.parse(input.logSentAt) : NaN;
  if (Number.isNaN(t)) return "proceed";
  return input.nowMs - t > STALE_SEND_CLAIM_MS
    ? "skip_receipt_confirmed"
    : "proceed";
}

// ---- v2.5 (2026-12-09, Misión 1 de ChatGPT): confirmación de
// recepción REAL sin JWT en el service worker, con un token de alcance
// limitado por (notificación, dispositivo), y estados de recepción
// distinguidos (recibido / abierto). ----

/**
 * Vida del token de confirmación: 24 horas, ni más ni menos. Es la
 * misma que el TTL con el que se envían los push (24 h): un token más
 * corto caducaría antes de que un push almacenado por el proveedor
 * (teléfono apagado) llegara al dispositivo, y la confirmación sería
 * imposible precisamente en el caso que más importa distinguir. La
 * protección no descansa en la brevedad sino en el alcance (ver el
 * modelo de amenazas en INSTRUCCIONES_CHATGPT.md de la Misión 1): el
 * token solo confirma un estado de una notificación en un
 * dispositivo, la máquina de estados del servidor solo avanza y cada
 * transición se registra una sola vez, y el impacto máximo de un
 * token robado es un falso "recibido/abierto" de UNA notificación,
 * sin acceso a datos ni capacidad de envío.
 */
export const RECEIPT_TOKEN_TTL_SECONDS = 24 * 60 * 60;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytesStrict(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  return base64UrlToBytes(value);
}

async function receiptHmacKey(secret: string): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function receiptTokenMessage(
  noticeId: string,
  deviceId: string,
  kind: ReceiptKind,
  expSeconds: number,
): string {
  // Mensaje firmado: dominio + versión + el par (notificación,
  // dispositivo) + el ESTADO que confirma + la caducidad. Un token NO
  // sirve para otra notificación, otro dispositivo, OTRO ESTADO ni
  // otra caducidad: cambiar cualquier campo invalida la firma
  // (ERROR 008: el vale de "received" no puede registrar un "opened").
  return "gyste-receipt-v1\n" + noticeId + "\n" + deviceId + "\n" + kind +
    "\n" + String(expSeconds);
}

/**
 * Crea el token de confirmación de alcance limitado para UNA
 * notificación en UN dispositivo y UN estado ("received" u "opened":
 * se genera un token POR ESTADO; el de un estado no sirve para el
 * otro). Formato: "v1.<exp>.<firma base64url>" (HMAC-SHA256 con el
 * secreto PUSH_RECEIPT_SECRET de la función).
 * Alcance exacto: presentar este token solo autoriza a registrar ESE
 * estado de (noticeId, deviceId). No identifica al usuario ante
 * ninguna otra operación, no es un JWT y no abre ninguna otra acción
 * de la función. Sin secreto configurado devuelve null (la entrega
 * sigue; simplemente no hay confirmación por token).
 */
export async function createReceiptToken(
  secret: string | null | undefined,
  noticeId: string,
  deviceId: string,
  kind: ReceiptKind,
  nowSeconds: number,
  ttlSeconds: number = RECEIPT_TOKEN_TTL_SECONDS,
): Promise<string | null> {
  if (!secret) return null;
  if (!isValidUuid(noticeId) || !isValidUuid(deviceId)) return null;
  if (!isValidReceiptKind(kind)) return null;
  const exp = Math.floor(nowSeconds) + Math.max(60, Math.floor(ttlSeconds));
  const key = await receiptHmacKey(secret);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(receiptTokenMessage(noticeId, deviceId, kind, exp)),
  );
  return "v1." + exp + "." + bytesToBase64Url(new Uint8Array(signature));
}

export type ReceiptTokenVerdict =
  | "ok"
  | "not_configured"
  | "malformed"
  | "expired"
  | "bad_signature";

/**
 * Verifica un token de confirmación presentado por el service worker
 * para registrar el estado `kind`. Comprueba, en orden: que haya
 * secreto configurado, el formato, la caducidad y la firma HMAC sobre
 * (noticeId, deviceId, kind) PRESENTADOS (no sobre los que el llamante
 * diga que deberían ser: si el token se creó para otra notificación,
 * otro dispositivo u otro estado, la firma no coincide y se rechaza).
 * La comparación de la firma la hace crypto.subtle.verify (tiempo
 * constante en la plataforma).
 */
export async function verifyReceiptToken(
  secret: string | null | undefined,
  token: string | null | undefined,
  noticeId: string,
  deviceId: string,
  kind: ReceiptKind,
  nowSeconds: number,
): Promise<ReceiptTokenVerdict> {
  if (!secret) return "not_configured";
  if (!token || typeof token !== "string") return "malformed";
  if (!isValidReceiptKind(kind)) return "malformed";
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return "malformed";
  const exp = Number(parts[1]);
  if (!Number.isSafeInteger(exp) || exp <= 0) return "malformed";
  const signature = base64UrlToBytesStrict(parts[2]);
  if (!signature || signature.length !== 32) return "malformed";
  if (exp <= Math.floor(nowSeconds)) return "expired";
  if (!isValidUuid(noticeId) || !isValidUuid(deviceId)) return "malformed";
  const key = await receiptHmacKey(secret);
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    new TextEncoder().encode(receiptTokenMessage(noticeId, deviceId, kind, exp)),
  );
  return valid ? "ok" : "bad_signature";
}

/**
 * Tipos de confirmación que acepta la acción "receipt": "received" (el
 * SW mostró la notificación: el push LLEGÓ al dispositivo) y "opened"
 * (el usuario la tocó). Son los dos estados que solo el dispositivo
 * conoce; los otros dos estados del ciclo (enviado y aceptado por el
 * proveedor) los registra el servidor en gyste_push_delivery_log.
 */
export type ReceiptKind = "received" | "opened";

export function isValidReceiptKind(value: unknown): value is ReceiptKind {
  return value === "received" || value === "opened";
}

export type ReceiptRowState = {
  received_at: string | null;
  opened_at: string | null;
};

/**
 * Fusiona una confirmación nueva con el estado guardado de
 * (noticeId, deviceId), sin duplicar ni retroceder:
 * - "received" con received_at ya puesto → duplicado (sin cambios).
 * - "opened" con opened_at ya puesto → duplicado (sin cambios).
 * - "opened" sin fila previa → crea el estado con received_at Y
 *   opened_at a la misma hora (abrir implica que llegó; el SW envía
 *   "received" antes, pero si esa confirmación se perdió, la apertura
 *   no debe quedar sin registrar).
 * - "received" sobre una fila que solo tenía "opened" (no debería
 *   pasar) → completa received_at sin tocar opened_at.
 * Devuelve el estado resultante y si la confirmación era un duplicado.
 * Es la regla que aplica index.ts al hacer el upsert; esta función
 * pura la documenta y la prueba sin base de datos.
 */
export function mergeReceipt(
  existing: ReceiptRowState | null,
  kind: ReceiptKind,
  nowIso: string,
): { state: ReceiptRowState; duplicate: boolean } {
  const state: ReceiptRowState = {
    received_at: existing?.received_at ?? null,
    opened_at: existing?.opened_at ?? null,
  };
  if (kind === "received") {
    if (state.received_at) return { state, duplicate: true };
    state.received_at = nowIso;
    return { state, duplicate: false };
  }
  // kind === "opened"
  if (state.opened_at) return { state, duplicate: true };
  state.opened_at = nowIso;
  if (!state.received_at) state.received_at = nowIso;
  return { state, duplicate: false };
}

/**
 * Estado global de una notificación en un dispositivo, a partir de lo
 * que el servidor tiene guardado. Los CUATRO estados que pide la
 * Misión 1, en orden:
 *   "sent"                 → hay intento de envío registrado
 *                            (gyste_push_delivery_log en 'sending', o
 *                            el trabajo de entrega existe);
 *   "accepted_by_provider" → el proveedor push aceptó el envío
 *                            (delivery_log en 'accepted');
 *   "received"             → el dispositivo confirmó la recepción
 *                            (gyste_push_receipts.received_at);
 *   "opened"               → el usuario tocó la notificación
 *                            (gyste_push_receipts.opened_at).
 * La función devuelve el estado MÁS AVANZADO demostrable con los datos
 * dados ("unknown" si no hay ningún dato). No inventa estados: sin
 * receipt del dispositivo, nunca devuelve "received" ni "opened".
 */
export type DeliveryState =
  | "unknown"
  | "sent"
  | "accepted_by_provider"
  | "received"
  | "opened";

export function deliveryState(input: {
  logStatus: string | null | undefined;
  receipt: ReceiptRowState | null | undefined;
}): DeliveryState {
  if (input.receipt?.opened_at) return "opened";
  if (input.receipt?.received_at) return "received";
  if (input.logStatus === "accepted") return "accepted_by_provider";
  if (input.logStatus === "sending" || input.logStatus === "expired") {
    return "sent";
  }
  return "unknown";
}

/**
 * ── Prueba de posesión del dispositivo (Misión 1, ERROR 003) ────────
 *
 * El vale HMAC anterior demuestra que el SERVIDOR emitió la
 * confirmación para (notificación, dispositivo), pero un vale copiado
 * podría presentarlo otro teléfono: el UUID del dispositivo no es una
 * prueba de posesión. Por eso, al suscribirse, el cliente genera un
 * par de claves ECDSA P-256 con WebCrypto cuya clave PRIVADA es NO
 * extraíble y queda guardada en el IndexedDB del navegador (la maneja
 * el service worker); la clave PÚBLICA (formato SPKI, base64url) viaja
 * con la suscripción y el servidor la guarda junto a ella
 * (gyste_push_subscriptions.device_public_key).
 *
 * Cada confirmación por vale lleva además una firma del dispositivo
 * sobre el mensaje EXACTO:
 *     "gyste-device-v1\n<noticeId>\n<estado>\n<instante ms>"
 * verificable contra la pública guardada. Un vale robado sin la clave
 * privada NO puede producir esa firma: eso es la prueba de posesión.
 *
 * Niveles (sin bloquear a nadie):
 *  - Si la suscripción tiene clave pública registrada, la firma es
 *    OBLIGATORIA: sin ella o inválida, la confirmación se rechaza.
 *  - Si no la tiene (navegador sin WebCrypto al suscribirse, o
 *    suscripción anterior a esta versión), se acepta el vale solo y
 *    queda registrado con un nivel menor ("token" en vez de
 *    "token+device" en la columna de auditoría `via`).
 *  - La firma lleva su propio instante: fuera de una ventana de
 *    ±DEVICE_SIG_WINDOW_MS se rechaza como reutilización antigua. La
 *    máquina de estados (mergeReceipt) hace el resto: aunque una
 *    firma válida se repitiera, registraría el mismo estado una vez.
 */
export const DEVICE_SIG_WINDOW_MS = 10 * 60 * 1000;

export function deviceSignatureMessage(
  noticeId: string,
  kind: ReceiptKind,
  timestampMs: number,
): string {
  return `gyste-device-v1\n${noticeId}\n${kind}\n${timestampMs}`;
}

/** Una clave pública ECDSA P-256 en SPKI ocupa 91 bytes. */
export function isValidDevicePublicKey(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 100 || value.length > 140) {
    return false;
  }
  const bytes = base64UrlToBytesStrict(value);
  return bytes !== null && bytes.length === 91;
}

export type DeviceProofVerdict =
  | "ok" // firma válida y dentro de la ventana
  | "missing" // no se presentó firma/instante
  | "malformed" // formato imposible (clave, firma o instante)
  | "stale" // instante fuera de la ventana (posible reutilización)
  | "bad_signature"; // la firma no corresponde a la clave del dispositivo

export async function verifyDeviceSignature(input: {
  publicKeySpkiB64Url: string;
  signatureB64Url: string | null | undefined;
  noticeId: string;
  kind: ReceiptKind;
  timestampMs: number | null | undefined;
  nowMs: number;
}): Promise<DeviceProofVerdict> {
  if (
    input.signatureB64Url == null || input.timestampMs == null
  ) {
    return "missing";
  }
  if (
    !isValidDevicePublicKey(input.publicKeySpkiB64Url) ||
    !Number.isFinite(input.timestampMs)
  ) {
    return "malformed";
  }
  if (
    Math.abs(input.nowMs - input.timestampMs) > DEVICE_SIG_WINDOW_MS
  ) {
    return "stale";
  }
  const signature = base64UrlToBytesStrict(input.signatureB64Url);
  const spki = base64UrlToBytesStrict(input.publicKeySpkiB64Url);
  if (!signature || !spki) return "malformed";
  try {
    const key = await crypto.subtle.importKey(
      "spki",
      spki as BufferSource,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const message = new TextEncoder().encode(
      deviceSignatureMessage(input.noticeId, input.kind, input.timestampMs),
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      signature as BufferSource,
      message,
    );
    return valid ? "ok" : "bad_signature";
  } catch {
    return "malformed";
  }
}

// ---- v2.4.2 (2026-12-09): reclamación atómica de los trabajos de
// recuperación (ERROR 002 de ChatGPT) ----
//
// En la v2.4.1, el camino de recuperación (acciones "retry" y
// "retry_due") LEÍA la fila de gyste_push_failed_deliveries y DESPUÉS
// escribía el contador de intentos incrementado y el resultado con
// actualizaciones sin condiciones: dos procesos simultáneos podían
// leer la misma fila 'pending', procesarla los dos y pisarse el
// resultado (contador incorrecto, estado inconsistente, operaciones
// repetidas). Desde la v2.4.2 el trabajo se RECLAMA antes de
// procesarlo con los RPC gyste_push_claim_retry_v1 /
// gyste_push_claim_due_retries_v1 (ver push-retry-claim-v01.sql), que
// en una sola operación atómica comprueban el estado, incrementan el
// contador y ponen un token propietario con caducidad. Las dos
// funciones puras de aquí son la MISMA regla que aplican los RPC, en
// forma ejecutable y probada: retryClaimDecision decide si una fila
// puede reclamarse, y canWriteRetryResult decide si una escritura de
// resultado está autorizada (token vigente). Los RPC son la
// implementación real (atómica, en la base de datos); estas funciones
// fijan la semántica y permiten probarla sin Postgres.

/**
 * Caducidad de la reclamación de un trabajo de recuperación, en
 * segundos (5 minutos). La reclamación debe cubrir de sobra un
 * procesamiento completo (el envío tiene sus propios reintentos con
 * espera: 3 intentos con 500 ms + 1 s entre ellos, más las consultas
 * con withRetry) y a la vez ser corta para que un proceso caído no
 * bloquee el trabajo mucho tiempo: si caduca, otro proceso puede
 * reclamarlo y terminarlo. Es el mismo valor que la función pasa a
 * los RPC como p_ttl_seconds.
 */
export const RETRY_CLAIM_TTL_SECONDS = 300;

export type RetryClaimDecision =
  | "claim"
  | "exhausted"
  | "in_progress"
  | "not_pending";

/**
 * Decide qué pasa cuando un proceso quiere reclamar un trabajo de
 * recuperación, a partir de la foto de su fila:
 * - "not_pending": la fila no existe o ya no está 'pending' (ya se
 *   entregó o terminó): no hay nada que re-impulsar.
 * - "in_progress": otro proceso tiene una reclamación VIGENTE (hay
 *   token y su caducidad está en el futuro): este proceso NO debe
 *   procesar el trabajo ni tocar la fila. Se comprueba ANTES que el
 *   agotamiento de intentos a propósito: el propietario puede estar
 *   procesando justo el último intento permitido.
 * - "exhausted": sin reclamación vigente y con los intentos agotados:
 *   la fila pasa a 'dead' (lo hace el propio RPC, en la misma
 *   operación) y no se procesa.
 * - "claim": sin reclamación vigente (nunca reclamada — filas de la
 *   v2.4.1 sin columnas de reclamación — o reclamación caducada) y con
 *   intentos disponibles: puede reclamarse.
 * Una caducidad ilegible se trata como caducada (no bloquea para
 * siempre un trabajo por un dato corrupto).
 */
export function retryClaimDecision(
  row: {
    status: string;
    attempt_count: number;
    claim_token?: string | null;
    claim_expires_at?: string | null;
  } | null | undefined,
  nowMs: number,
  maxAttempts: number = MAX_DELIVERY_ATTEMPTS,
): RetryClaimDecision {
  if (!row || row.status !== "pending") return "not_pending";
  if (row.claim_token) {
    const expiresMs = Date.parse(row.claim_expires_at ?? "");
    if (Number.isFinite(expiresMs) && expiresMs > nowMs) {
      return "in_progress";
    }
  }
  if (row.attempt_count >= maxAttempts) return "exhausted";
  return "claim";
}

/**
 * ¿Puede el proceso dueño de `claimToken` escribir el resultado de un
 * re-impulso sobre esta fila? SOLO si la fila sigue teniendo SU token
 * y la reclamación no ha caducado. Si el token no coincide (otro
 * proceso reclamó el trabajo después) o la reclamación caducó, la
 * escritura debe rechazarse (en la base de datos: la actualización
 * condicionada afecta a 0 filas) y el proceso debe tratar el trabajo
 * como perdido: no escribe nada y no pisa el resultado del
 * propietario actual. Es la regla que aplica
 * updateFailedDeliveryClaimed en index.ts.
 */
export function canWriteRetryResult(
  row: {
    claim_token?: string | null;
    claim_expires_at?: string | null;
  } | null | undefined,
  claimToken: string,
  nowMs: number,
): boolean {
  if (!row || !claimToken) return false;
  if (row.claim_token !== claimToken) return false;
  const expiresMs = Date.parse(row.claim_expires_at ?? "");
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

export type ClaimRetryErrorKind = "missing_function" | "other";

/**
 * Clasifica el error de los RPC de reclamación de la recuperación
 * (gyste_push_claim_retry_v1 / gyste_push_claim_due_retries_v1): si la
 * función no existe en la base de datos (la migración
 * push-retry-claim-v01.sql no se ha ejecutado), "missing_function" y
 * el llamante responde deployment_incomplete SIN procesar nada (no se
 * recurre al camino sin reclamación de la v2.4.1). Es la
 * generalización de classifyClaimRecordError para cualquier nombre de
 * función. Mismos códigos que allí: PGRST202 (PostgREST: función no
 * encontrada en el esquema expuesto) y 42883 (Postgres: función
 * inexistente).
 */
export function classifyClaimRetryError(
  error: { code?: string; message?: string } | null | undefined,
  functionName: string,
): ClaimRetryErrorKind {
  if (!error) return "other";
  if (error.code === "PGRST202" || error.code === "42883") {
    return "missing_function";
  }
  const message = error.message ?? "";
  if (
    message.includes(functionName) &&
    (message.includes("Could not find the function") ||
      message.includes("does not exist"))
  ) {
    return "missing_function";
  }
  return "other";
}
