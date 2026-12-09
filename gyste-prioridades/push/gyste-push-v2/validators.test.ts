// supabase/functions/gyste-push-v2/validators.test.ts
//
// Pruebas de los validadores puros de gyste-push-v2 (Deno).
// Ejecutar: deno test --allow-none validators.test.ts
// Incluye PRUEBAS NEGATIVAS (lo que debe rechazarse), que es lo que pedía
// la revisión de ChatGPT. La lógica de estas pruebas se verificó además
// ejecutando el mismo validators.ts en node (ver REVISION_SEGURIDAD.md);
// el envoltorio Deno.test no se ejecutó aquí por no haber Deno.

import { assertEquals } from "jsr:@std/assert";
import {
  isSafeUrl,
  isValidUuid,
  isValidPushEndpoint,
  isValidPushKeys,
  buildPushPayload,
  gysteNoticeLabel,
  gysteNoticePreview,
  withRetry,
  // v2.4
  MAX_DELIVERY_ATTEMPTS,
  summarizeDeliveryResults,
  isAlreadySent,
  failureKind,
  retryDelayMs,
  isValidReceipt,
  // v2.4.1
  isValidCronSecret,
  classifyClaimRecordError,
  isDueRetry,
  selectDueJobs,
  resendDecision,
  STALE_SEND_CLAIM_MS,
  // v2.5 (Misión 1)
  createReceiptToken,
  verifyReceiptToken,
  isValidReceiptKind,
  mergeReceipt,
  deliveryState,
  RECEIPT_TOKEN_TTL_SECONDS,
  verifyDeviceSignature,
  deviceSignatureMessage,
  isValidDevicePublicKey,
  DEVICE_SIG_WINDOW_MS,
  // v2.4.2 (ERROR 002)
  RETRY_CLAIM_TTL_SECONDS,
  retryClaimDecision,
  canWriteRetryResult,
  classifyClaimRetryError,
} from "./validators.ts";

const ORIGINS = ["https://gyste2025.vercel.app", "https://gyste-app.vercel.app"];

// Claves de prueba con el formato real: p256dh 87 car. (65 bytes, 0x04),
// auth 22 car. (16 bytes). Generadas como base64url de bytes conocidos.
const P256DH_OK = "B" + "A".repeat(86); // 87 car.; primer byte 0x04 tras decodificar
const AUTH_OK = "A".repeat(22);

Deno.test("isSafeUrl: acepta rutas internas y dominios oficiales", () => {
  assertEquals(isSafeUrl("/chat?uid=1", ORIGINS), true);
  assertEquals(isSafeUrl("/icon-192.png", ORIGINS), true);
  assertEquals(isSafeUrl("https://gyste2025.vercel.app/avisos", ORIGINS), true);
  assertEquals(isSafeUrl("https://gyste-app.vercel.app", ORIGINS), true);
});

Deno.test("isSafeUrl: NEGATIVAS — rechaza externas y protocolo-relativas", () => {
  assertEquals(isSafeUrl("//evil.com/x", ORIGINS), false); // bypass corregido
  assertEquals(isSafeUrl("//gyste2025.vercel.app.evil.com/", ORIGINS), false);
  assertEquals(isSafeUrl("https://evil.com/", ORIGINS), false);
  assertEquals(isSafeUrl("https://gyste2025.vercel.app.evil.com/", ORIGINS), false);
  assertEquals(isSafeUrl("https://gyste2025.vercel.app@evil.com/", ORIGINS), false);
  assertEquals(isSafeUrl("javascript:alert(1)", ORIGINS), false);
  assertEquals(isSafeUrl("http://gyste2025.vercel.app/", ORIGINS), false);
});

Deno.test("isValidUuid: acepta UUID y rechaza manipulación de filtros", () => {
  assertEquals(isValidUuid("123e4567-e89b-12d3-a456-426614174000"), true);
  assertEquals(isValidUuid("123e4567-e89b-12d3-a456-42661417400"), false);
  assertEquals(isValidUuid("a,b),and(x.eq.1"), false);
  assertEquals(isValidUuid(""), false);
});

Deno.test("isValidPushEndpoint: acepta los tres anfitriones y rechaza el resto", () => {
  assertEquals(
    isValidPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"),
    true,
  );
  assertEquals(
    isValidPushEndpoint("https://updates.push.services.mozilla.com/abc"),
    true,
  );
  assertEquals(isValidPushEndpoint("https://web.push.apple.com/abc"), true);
});

Deno.test("isValidPushEndpoint: NEGATIVAS", () => {
  assertEquals(isValidPushEndpoint("http://fcm.googleapis.com/abc"), false);
  assertEquals(isValidPushEndpoint("https://evil.com/abc"), false);
  assertEquals(isValidPushEndpoint("https://fcm.googleapis.com.evil.com/abc"), false);
  assertEquals(isValidPushEndpoint("https://user:pass@fcm.googleapis.com/abc"), false);
  assertEquals(isValidPushEndpoint("https://fcm.googleapis.com:8443/abc"), false);
  assertEquals(isValidPushEndpoint("https://fcm.googleapis.com/abc#frag"), false);
  assertEquals(isValidPushEndpoint("no-es-una-url"), false);
});

Deno.test("isValidPushKeys: acepta claves con el formato real", () => {
  assertEquals(isValidPushKeys(P256DH_OK, AUTH_OK), true);
});

Deno.test("isValidPushKeys: NEGATIVAS — longitudes y primer byte", () => {
  assertEquals(isValidPushKeys("A".repeat(86), AUTH_OK), false);
  assertEquals(isValidPushKeys(P256DH_OK, "A".repeat(21)), false);
  assertEquals(isValidPushKeys("A".repeat(87), AUTH_OK), false); // primer byte no 0x04
  assertEquals(isValidPushKeys("", ""), false);
});

Deno.test("buildPushPayload: con preview incluye title/body; sin preview no", () => {
  const withPreview = buildPushPayload({
    uid: "u1",
    deviceId: "d1",
    kind: "message",
    noticeId: "n1",
    title: "Ana",
    body: "Hola",
    preview: true,
  });
  assertEquals(withPreview, {
    uid: "u1",
    deviceId: "d1",
    kind: "message",
    noticeId: "n1",
    title: "Ana",
    body: "Hola",
  });

  const withoutPreview = buildPushPayload({
    uid: "u1",
    deviceId: "d1",
    kind: "message",
    noticeId: "n1",
    title: "Ana",
    body: "Hola",
    preview: false,
  });
  assertEquals(withoutPreview, {
    uid: "u1",
    deviceId: "d1",
    kind: "message",
    noticeId: "n1",
  });
});

Deno.test("buildPushPayload: aviso de prueba (kind test) sin contenido", () => {
  assertEquals(
    buildPushPayload({
      uid: "u1",
      deviceId: "d1",
      kind: "test",
      noticeId: "n2",
      preview: true,
    }),
    { uid: "u1", deviceId: "d1", kind: "test", noticeId: "n2" },
  );
});

Deno.test("gysteNoticeLabel: misma lógica que el cliente (nombre + mensaje)", () => {
  assertEquals(gysteNoticeLabel("Ana", "te ha enviado un mensaje"), "Ana te ha enviado un mensaje");
  assertEquals(gysteNoticeLabel("", "te ha enviado un mensaje"), "Una persona te ha enviado un mensaje");
  assertEquals(gysteNoticeLabel("Ana", ""), "Ana ha enviado un aviso");
  assertEquals(gysteNoticeLabel("", ""), "Una persona ha enviado un aviso");
});

Deno.test("gysteNoticePreview: etiqueta por tipo de medio + cuerpo, 240 car.", () => {
  assertEquals(
    gysteNoticePreview({ content: "Hola, ¿cómo estás?", media_type: null }),
    "Hola, ¿cómo estás?",
  );
  assertEquals(
    gysteNoticePreview({ content: "Escucha esto", media_type: "audio/ogg" }),
    "Mensaje de voz · Escucha esto",
  );
  assertEquals(
    gysteNoticePreview({ content: "", media_type: "image/jpeg" }),
    "Fotografía",
  );
  assertEquals(
    gysteNoticePreview({ content: "Mira", media_type: "video/mp4" }),
    "Vídeo · Mira",
  );
  assertEquals(gysteNoticePreview({ content: "", media_type: null }), "");
  assertEquals(
    gysteNoticePreview({ content: "x".repeat(300), media_type: null }).length,
    240,
  );
});

Deno.test("withRetry: reintenta los fallos temporales y devuelve el éxito", async () => {
  let calls = 0;
  const delays: number[] = [];
  const result = await withRetry(
    async () => {
      calls++;
      if (calls < 3) throw new Error("fallo temporal");
      return "ok";
    },
    3,
    [500, 1000, 2000],
    async (ms) => {
      delays.push(ms);
    },
  );
  assertEquals(result, "ok");
  assertEquals(calls, 3);
  assertEquals(delays, [500, 1000]);
});

Deno.test("withRetry: si todo falla, lanza el último error (no lo traga)", async () => {
  let calls = 0;
  let caught: unknown = null;
  try {
    await withRetry(
      async () => {
        calls++;
        throw new Error("fallo " + calls);
      },
      3,
      [500, 1000, 2000],
      async () => {},
    );
  } catch (err) {
    caught = err;
  }
  assertEquals(calls, 3);
  assertEquals((caught as Error).message, "fallo 3");
});

Deno.test("withRetry: no reintenta si la primera llamada tiene éxito", async () => {
  let calls = 0;
  const result = await withRetry(async () => {
    calls++;
    return 42;
  });
  assertEquals(result, 42);
  assertEquals(calls, 1);
});

// ---- v2.4: recuperación, idempotencia y confirmación por dispositivo ----

Deno.test("v2.4 MAX_DELIVERY_ATTEMPTS: 5 intentos como máximo por trabajo", () => {
  assertEquals(MAX_DELIVERY_ATTEMPTS, 5);
});

Deno.test("v2.4 summarizeDeliveryResults: cuenta por dispositivo, con duplicados", () => {
  assertEquals(
    summarizeDeliveryResults([
      { status: "accepted" },
      { status: "accepted" },
      { status: "failed" },
      { status: "expired" },
      { status: "skipped_duplicate" },
    ]),
    {
      sent: 2,
      accepted_by_provider: 2,
      failed: 1,
      expired_removed: 1,
      skipped_duplicates: 1,
    },
  );
});

Deno.test("v2.4 summarizeDeliveryResults: vacío y estados desconocidos no se cuentan", () => {
  assertEquals(summarizeDeliveryResults([]), {
    sent: 0,
    accepted_by_provider: 0,
    failed: 0,
    expired_removed: 0,
    skipped_duplicates: 0,
  });
  assertEquals(
    summarizeDeliveryResults([
      { status: "accepted" },
      // @ts-expect-error estado desconocido: no debe contarse ni romper
      { status: "misterioso" },
    ]),
    {
      sent: 1,
      accepted_by_provider: 1,
      failed: 0,
      expired_removed: 0,
      skipped_duplicates: 0,
    },
  );
});

Deno.test("v2.4 isAlreadySent: solo 'accepted' bloquea el reenvío", () => {
  assertEquals(isAlreadySent("accepted"), true);
  assertEquals(isAlreadySent("failed"), false);
  assertEquals(isAlreadySent("expired"), false);
  assertEquals(isAlreadySent("sending"), false);
  assertEquals(isAlreadySent(null), false);
  assertEquals(isAlreadySent(undefined), false);
  assertEquals(isAlreadySent(""), false);
});

Deno.test("v2.4 failureKind: terminales frente a reintentables", () => {
  assertEquals(failureKind("blocked"), "terminal");
  assertEquals(failureKind("no_subscription"), "terminal");
  assertEquals(failureKind("all_expired"), "terminal");
  assertEquals(failureKind("schema_mismatch"), "terminal");
  assertEquals(failureKind("invalid_job"), "terminal");
  assertEquals(failureKind("max_attempts_reached"), "terminal");
  assertEquals(failureKind("send_failed"), "retryable");
  assertEquals(failureKind("read_failed"), "retryable");
  assertEquals(failureKind("rate_limited"), "retryable");
  assertEquals(failureKind("rate_limit_unavailable"), "retryable");
  assertEquals(failureKind("vapid_missing"), "retryable");
  assertEquals(failureKind("server_error"), "retryable");
  assertEquals(failureKind("delivery_log_unavailable"), "retryable");
  // Código desconocido: reintentable (acotado por MAX_DELIVERY_ATTEMPTS).
  assertEquals(failureKind("codigo_que_no_existe"), "retryable");
});

Deno.test("v2.4 retryDelayMs: retroceso creciente 1 min / 5 min / 15 min / 60 min", () => {
  assertEquals(retryDelayMs(1), 60_000);
  assertEquals(retryDelayMs(2), 300_000);
  assertEquals(retryDelayMs(3), 900_000);
  assertEquals(retryDelayMs(4), 3_600_000);
  assertEquals(retryDelayMs(5), 3_600_000);
  assertEquals(retryDelayMs(10), 3_600_000);
  assertEquals(retryDelayMs(0), 60_000);
  assertEquals(retryDelayMs(-1), 60_000);
});

Deno.test("v2.4 isValidReceipt: exige noticeId y deviceId como UUID", () => {
  const uuid = "123e4567-e89b-12d3-a456-426614174000";
  assertEquals(isValidReceipt(uuid, uuid), true);
  assertEquals(isValidReceipt("no-es-uuid", uuid), false);
  assertEquals(isValidReceipt(uuid, "no-es-uuid"), false);
  assertEquals(isValidReceipt("", ""), false);
});

// ---- v2.4.1: envoltorio transaccional, retry_due y receipts ----

Deno.test("v2.4.1 isValidCronSecret: solo vale el secreto exacto y configurado", () => {
  assertEquals(isValidCronSecret("secreto-largo-123", "secreto-largo-123"), true);
  assertEquals(isValidCronSecret("secreto-largo-124", "secreto-largo-123"), false);
  assertEquals(isValidCronSecret("corto", "secreto-largo-123"), false);
  assertEquals(isValidCronSecret("", "secreto-largo-123"), false);
  assertEquals(isValidCronSecret(null, "secreto-largo-123"), false);
  assertEquals(isValidCronSecret(undefined, "secreto-largo-123"), false);
  // Sin secreto configurado, NADA es válido (retry_due desactivado).
  assertEquals(isValidCronSecret("secreto-largo-123", ""), false);
  assertEquals(isValidCronSecret("secreto-largo-123", null), false);
  assertEquals(isValidCronSecret("secreto-largo-123", undefined), false);
  assertEquals(isValidCronSecret("", ""), false);
});

Deno.test("v2.4.1 classifyClaimRecordError: función no encontrada frente a otros errores", () => {
  // PostgREST: la función no está en la caché del esquema.
  assertEquals(
    classifyClaimRecordError({
      code: "PGRST202",
      message:
        "Could not find the function public.gyste_push_claim_record_v1(job_token) in the schema cache",
    }),
    "missing_function",
  );
  // Postgres: undefined_function.
  assertEquals(
    classifyClaimRecordError({
      code: "42883",
      message: "function public.gyste_push_claim_record_v1(uuid) does not exist",
    }),
    "missing_function",
  );
  // Solo por el mensaje, sin código.
  assertEquals(
    classifyClaimRecordError({
      message: "Could not find the function gyste_push_claim_record_v1 in the schema cache",
    }),
    "missing_function",
  );
  // Otros errores: NO son "función no encontrada".
  assertEquals(
    classifyClaimRecordError({ code: "23505", message: "duplicate key value" }),
    "other",
  );
  assertEquals(
    classifyClaimRecordError({ code: "PGRST301", message: "Database connection error" }),
    "other",
  );
  assertEquals(classifyClaimRecordError({ message: "fetch failed" }), "other");
  assertEquals(classifyClaimRecordError(null), "other");
  assertEquals(classifyClaimRecordError(undefined), "other");
  assertEquals(classifyClaimRecordError({}), "other");
});

Deno.test("v2.4.1 isDueRetry/selectDueJobs: vencidos, orden y límite de lote", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const past = "2026-12-09T11:00:00.000Z";
  const future = "2026-12-09T13:00:00.000Z";
  assertEquals(isDueRetry({ status: "pending", attempt_count: 1, next_retry_at: past }, now), true);
  assertEquals(isDueRetry({ status: "pending", attempt_count: 1, next_retry_at: null }, now), true);
  assertEquals(isDueRetry({ status: "pending", attempt_count: 1, next_retry_at: future }, now), false);
  assertEquals(isDueRetry({ status: "sent", attempt_count: 1, next_retry_at: past }, now), false);
  assertEquals(isDueRetry({ status: "dead", attempt_count: 1, next_retry_at: past }, now), false);
  // Intentos agotados: ya no se re-impulsa aunque la hora haya llegado.
  assertEquals(
    isDueRetry({ status: "pending", attempt_count: MAX_DELIVERY_ATTEMPTS, next_retry_at: past }, now),
    false,
  );
  const rows = [
    { job: "tarde", status: "pending", attempt_count: 1, next_retry_at: "2026-12-09T11:30:00.000Z", created_at: "2026-12-09T10:00:00.000Z" },
    { job: "sin-espera", status: "pending", attempt_count: 1, next_retry_at: null, created_at: "2026-12-09T10:05:00.000Z" },
    { job: "temprano", status: "pending", attempt_count: 2, next_retry_at: "2026-12-09T10:30:00.000Z", created_at: "2026-12-09T09:00:00.000Z" },
    { job: "futuro", status: "pending", attempt_count: 1, next_retry_at: future, created_at: "2026-12-09T09:30:00.000Z" },
    { job: "enviado", status: "sent", attempt_count: 1, next_retry_at: past, created_at: "2026-12-09T09:15:00.000Z" },
  ];
  // Orden: sin hora (null) primero, luego la hora más antigua; el
  // futuro y el ya enviado quedan fuera.
  assertEquals(
    selectDueJobs(rows, now, 20).map((r) => r.job),
    ["sin-espera", "temprano", "tarde"],
  );
  // Límite de lote.
  assertEquals(
    selectDueJobs(rows, now, 2).map((r) => r.job),
    ["sin-espera", "temprano"],
  );
  assertEquals(selectDueJobs(rows, now, 0), []);
  assertEquals(selectDueJobs([], now, 20), []);
});

Deno.test("v2.4.1 resendDecision: receipt + reclamación obsoleta = no reenviar", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const stale = new Date(now - STALE_SEND_CLAIM_MS - 1000).toISOString();
  const fresh = new Date(now - 60_000).toISOString();
  // El caso de la mitigación: 'sending' obsoleta y receipt existente.
  assertEquals(
    resendDecision({ logStatus: "sending", logSentAt: stale, receiptExists: true, nowMs: now }),
    "skip_receipt_confirmed",
  );
  // Sin receipt: se procede (la reclamación atómica decide).
  assertEquals(
    resendDecision({ logStatus: "sending", logSentAt: stale, receiptExists: false, nowMs: now }),
    "proceed",
  );
  // Reclamación reciente (otro envío en curso): no es el caso obsoleto.
  assertEquals(
    resendDecision({ logStatus: "sending", logSentAt: fresh, receiptExists: true, nowMs: now }),
    "proceed",
  );
  // Otros estados o sin fila: la reclamación atómica decide igualmente.
  assertEquals(
    resendDecision({ logStatus: "accepted", logSentAt: stale, receiptExists: true, nowMs: now }),
    "proceed",
  );
  assertEquals(
    resendDecision({ logStatus: "expired", logSentAt: stale, receiptExists: true, nowMs: now }),
    "proceed",
  );
  assertEquals(
    resendDecision({ logStatus: null, logSentAt: null, receiptExists: true, nowMs: now }),
    "proceed",
  );
  assertEquals(
    resendDecision({ logStatus: "sending", logSentAt: null, receiptExists: true, nowMs: now }),
    "proceed",
  );
  assertEquals(
    resendDecision({ logStatus: "sending", logSentAt: "no-es-una-fecha", receiptExists: true, nowMs: now }),
    "proceed",
  );
});

// ---- v2.5 (Misión 1): tokens de confirmación por (notificación,
// dispositivo, estado), fusión de estados y máquina de 4 estados. ----

const SECRET = "secreto-de-prueba-largo-y-aleatorio-0123456789";
const NID = "11111111-1111-4111-8111-111111111111";
const DID = "22222222-2222-4222-8222-222222222222";
const NOW_S = 1_700_000_000;

Deno.test("v2.5 createReceiptToken/verifyReceiptToken: ida y vuelta por estado", async () => {
  const tReceived = await createReceiptToken(SECRET, NID, DID, "received", NOW_S);
  const tOpened = await createReceiptToken(SECRET, NID, DID, "opened", NOW_S);
  assertEquals(typeof tReceived, "string");
  assertEquals(typeof tOpened, "string");
  assertEquals(tReceived === tOpened, false); // un token por estado
  assertEquals(await verifyReceiptToken(SECRET, tReceived, NID, DID, "received", NOW_S + 60), "ok");
  assertEquals(await verifyReceiptToken(SECRET, tOpened, NID, DID, "opened", NOW_S + 60), "ok");
  // TTL por defecto: 24 h (RECEIPT_TOKEN_TTL_SECONDS), como el TTL del push.
  assertEquals(RECEIPT_TOKEN_TTL_SECONDS, 86400);
  const exp = Number((tReceived as string).split(".")[1]);
  assertEquals(exp, NOW_S + 86400);
});

Deno.test("v2.5 verifyReceiptToken: NEGATIVAS — manipulación de identificadores y de estado", async () => {
  const t = await createReceiptToken(SECRET, NID, DID, "received", NOW_S);
  const otherNotice = "33333333-3333-4333-8333-333333333333";
  const otherDevice = "44444444-4444-4444-8444-444444444444";
  // Token de OTRA notificación o de OTRO dispositivo: firma no coincide.
  assertEquals(await verifyReceiptToken(SECRET, t, otherNotice, DID, "received", NOW_S + 60), "bad_signature");
  assertEquals(await verifyReceiptToken(SECRET, t, NID, otherDevice, "received", NOW_S + 60), "bad_signature");
  // El vale de "received" NO puede registrar "opened" (ERROR 008).
  assertEquals(await verifyReceiptToken(SECRET, t, NID, DID, "opened", NOW_S + 60), "bad_signature");
  // Firma alterada (último carácter cambiado).
  const parts = (t as string).split(".");
  const forged = parts[0] + "." + parts[1] + "." + parts[2].slice(0, -1) + (parts[2].endsWith("A") ? "B" : "A");
  assertEquals(await verifyReceiptToken(SECRET, forged, NID, DID, "received", NOW_S + 60), "bad_signature");
  // Caducidad manipulada (exp extendido a mano): la firma cubre el exp.
  const forgedExp = parts[0] + "." + (NOW_S + 999999) + "." + parts[2];
  assertEquals(await verifyReceiptToken(SECRET, forgedExp, NID, DID, "received", NOW_S + 60), "bad_signature");
  // Secreto distinto.
  assertEquals(await verifyReceiptToken("otro-secreto", t, NID, DID, "received", NOW_S + 60), "bad_signature");
});

Deno.test("v2.5 verifyReceiptToken: caducidad, formato y secreto no configurado", async () => {
  const t = await createReceiptToken(SECRET, NID, DID, "received", NOW_S, 3600);
  assertEquals(await verifyReceiptToken(SECRET, t, NID, DID, "received", NOW_S + 3599), "ok");
  assertEquals(await verifyReceiptToken(SECRET, t, NID, DID, "received", NOW_S + 3600), "expired");
  assertEquals(await verifyReceiptToken(SECRET, "basura", NID, DID, "received", NOW_S), "malformed");
  assertEquals(await verifyReceiptToken(SECRET, "", NID, DID, "received", NOW_S), "malformed");
  assertEquals(await verifyReceiptToken(SECRET, null, NID, DID, "received", NOW_S), "malformed");
  assertEquals(await verifyReceiptToken(SECRET, t, "no-uuid", DID, "received", NOW_S), "malformed");
  assertEquals(await verifyReceiptToken("", t, NID, DID, "received", NOW_S), "not_configured");
  assertEquals(await createReceiptToken("", NID, DID, "received", NOW_S), null);
  assertEquals(await createReceiptToken(SECRET, "no-uuid", DID, "received", NOW_S), null);
});

Deno.test("v2.5 mergeReceipt: transiciones solo hacia adelante, una sola vez, sin duplicados", () => {
  const t1 = "2026-12-09T10:00:00.000Z";
  const t2 = "2026-12-09T10:05:00.000Z";
  const t3 = "2026-12-09T10:10:00.000Z";
  // received primero: crea el estado.
  const r1 = mergeReceipt(null, "received", t1);
  assertEquals(r1, { state: { received_at: t1, opened_at: null }, duplicate: false });
  // Repetir el mismo estado con el mismo vale: idempotente e inocuo
  // (no cambia la hora registrada).
  const r2 = mergeReceipt(r1.state, "received", t2);
  assertEquals(r2, { state: { received_at: t1, opened_at: null }, duplicate: true });
  // opened después: avanza, conserva received_at.
  const r3 = mergeReceipt(r2.state, "opened", t2);
  assertEquals(r3, { state: { received_at: t1, opened_at: t2 }, duplicate: false });
  // opened otra vez: duplicado inocuo.
  const r4 = mergeReceipt(r3.state, "opened", t3);
  assertEquals(r4, { state: { received_at: t1, opened_at: t2 }, duplicate: true });
  // Un "received" tardío tras "opened" no retrocede nada.
  const r5 = mergeReceipt(r3.state, "received", t3);
  assertEquals(r5.state, { received_at: t1, opened_at: t2 });
  assertEquals(r5.duplicate, true);
  // opened sin received previo (la confirmación de recepción se
  // perdió): implica recibido a la misma hora, no queda sin registrar.
  const r6 = mergeReceipt(null, "opened", t1);
  assertEquals(r6, { state: { received_at: t1, opened_at: t1 }, duplicate: false });
});

Deno.test("v2.5 deliveryState: los cuatro estados, sin inventar recepción", () => {
  assertEquals(deliveryState({ logStatus: null, receipt: null }), "unknown");
  assertEquals(deliveryState({ logStatus: "sending", receipt: null }), "sent");
  assertEquals(deliveryState({ logStatus: "accepted", receipt: null }), "accepted_by_provider");
  // Sin receipt del dispositivo NUNCA se afirma "received"/"opened".
  assertEquals(
    deliveryState({ logStatus: "accepted", receipt: { received_at: "2026-12-09T10:00:00.000Z", opened_at: null } }),
    "received",
  );
  assertEquals(
    deliveryState({ logStatus: "accepted", receipt: { received_at: "2026-12-09T10:00:00.000Z", opened_at: "2026-12-09T10:01:00.000Z" } }),
    "opened",
  );
});

Deno.test("v2.5 buildPushPayload: tokens por estado, from de enrutado y llamada sin URL libre", () => {
  const base = { uid: NID, deviceId: DID, kind: "call", noticeId: NID, preview: false };
  const p = buildPushPayload({
    ...base,
    receiptTokens: { received: "tok-r", opened: "tok-o" },
    call: { callId: NID, from: DID, video: true, expiresAt: 1700000045000 },
  });
  // Los metadatos de enrutado viajan aunque preview sea false; el
  // contenido (title/body) no.
  assertEquals(p.title, undefined);
  assertEquals(p.body, undefined);
  assertEquals((p.receiptTokens as { received: string }).received, "tok-r");
  assertEquals((p.call as { callId: string }).callId, NID);
  // Nunca hay una URL de destino en el payload: el SW resuelve contra
  // su tabla blanca (ERROR 007).
  assertEquals("url" in p, false);
  assertEquals("path" in p, false);
  const m = buildPushPayload({ uid: NID, deviceId: DID, kind: "message", noticeId: NID, preview: true, title: "A", body: "B", from: DID });
  assertEquals(m.from, DID);
  assertEquals(m.title, "A");
});

Deno.test("v2.5 failureKind: call_expired es terminal", () => {
  assertEquals(failureKind("call_expired"), "terminal");
  assertEquals(failureKind("call_not_live"), "terminal");
  assertEquals(isValidReceiptKind("received"), true);
  assertEquals(isValidReceiptKind("opened"), true);
  assertEquals(isValidReceiptKind("delivered"), false);
  assertEquals(isValidReceiptKind(""), false);
});

// ── v2.5 (Misión 1, ERROR 003): prueba de posesión del dispositivo.
// Las mismas aserciones se ejecutan en Node en
// tests/mision1.test.mjs (grupos "posesión: ..."); aquí quedan para
// la batería Deno de ChatGPT.
function b64urlOf(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function makeDeviceKeys() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  );
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  return { pair, pub: b64urlOf(spki) };
}
async function signAsDevice(privateKey: CryptoKey, noticeId: string, kind: "received" | "opened", ts: number) {
  const msg = new TextEncoder().encode(deviceSignatureMessage(noticeId, kind, ts));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, msg);
  return b64urlOf(new Uint8Array(sig));
}

Deno.test("v2.5 device proof: la firma del dispositivo verifica; otra clave, otro estado u otra notificación no", async () => {
  const dev = await makeDeviceKeys();
  const other = await makeDeviceKeys();
  assertEquals(isValidDevicePublicKey(dev.pub), true);
  assertEquals(isValidDevicePublicKey("basura"), false);
  const now = Date.now();
  const sig = await signAsDevice(dev.pair.privateKey, NID, "received", now);
  assertEquals(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.pub, signatureB64Url: sig, noticeId: NID, kind: "received", timestampMs: now, nowMs: now }),
    "ok",
  );
  const sigOther = await signAsDevice(other.pair.privateKey, NID, "received", now);
  assertEquals(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.pub, signatureB64Url: sigOther, noticeId: NID, kind: "received", timestampMs: now, nowMs: now }),
    "bad_signature",
  );
  assertEquals(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.pub, signatureB64Url: sig, noticeId: NID, kind: "opened", timestampMs: now, nowMs: now }),
    "bad_signature",
  );
  assertEquals(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.pub, signatureB64Url: sig, noticeId: DID, kind: "received", timestampMs: now, nowMs: now }),
    "bad_signature",
  );
});

Deno.test("v2.5 device proof: ausente = missing; fuera de ventana = stale; rota = malformed", async () => {
  const dev = await makeDeviceKeys();
  const now = Date.now();
  assertEquals(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.pub, signatureB64Url: null, noticeId: NID, kind: "received", timestampMs: now, nowMs: now }),
    "missing",
  );
  const old = now - DEVICE_SIG_WINDOW_MS - 60000;
  const sigOld = await signAsDevice(dev.pair.privateKey, NID, "received", old);
  assertEquals(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.pub, signatureB64Url: sigOld, noticeId: NID, kind: "received", timestampMs: old, nowMs: now }),
    "stale",
  );
  assertEquals(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.pub, signatureB64Url: "%%%", noticeId: NID, kind: "received", timestampMs: now, nowMs: now }),
    "malformed",
  );
});

// ---------- v2.4.2: reclamación atómica de la recuperación ----------

Deno.test("v2.4.2 retryClaimDecision: quién puede reclamar un trabajo", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const future = new Date(now + 60_000).toISOString();
  const past = new Date(now - 60_000).toISOString();
  const base = { status: "pending", attempt_count: 2, claim_token: null, claim_expires_at: null };
  // Sin fila o no pendiente: nada que re-impulsar.
  assertEquals(retryClaimDecision(null, now), "not_pending");
  assertEquals(retryClaimDecision({ ...base, status: "sent" }, now), "not_pending");
  assertEquals(retryClaimDecision({ ...base, status: "dead" }, now), "not_pending");
  // Pendiente, nunca reclamado (fila de la v2.4.1): reclamable.
  assertEquals(retryClaimDecision(base, now), "claim");
  // Reclamación vigente de otro proceso: en curso, no tocar.
  assertEquals(
    retryClaimDecision({ ...base, claim_token: "tok-a", claim_expires_at: future }, now),
    "in_progress",
  );
  // Reclamación caducada: recuperable por otro proceso.
  assertEquals(
    retryClaimDecision({ ...base, claim_token: "tok-a", claim_expires_at: past }, now),
    "claim",
  );
  // Token sin caducidad legible: no bloquea para siempre.
  assertEquals(
    retryClaimDecision({ ...base, claim_token: "tok-a", claim_expires_at: "no-es-fecha" }, now),
    "claim",
  );
  assertEquals(
    retryClaimDecision({ ...base, claim_token: "tok-a", claim_expires_at: null }, now),
    "claim",
  );
  // Intentos agotados sin reclamación vigente: a 'dead', no se procesa.
  assertEquals(
    retryClaimDecision({ ...base, attempt_count: MAX_DELIVERY_ATTEMPTS }, now),
    "exhausted",
  );
  assertEquals(
    retryClaimDecision({ ...base, attempt_count: MAX_DELIVERY_ATTEMPTS, claim_token: "tok-a", claim_expires_at: past }, now),
    "exhausted",
  );
  // Intentos agotados PERO con reclamación vigente: el propietario puede
  // estar procesando el último intento; manda "in_progress".
  assertEquals(
    retryClaimDecision({ ...base, attempt_count: MAX_DELIVERY_ATTEMPTS, claim_token: "tok-a", claim_expires_at: future }, now),
    "in_progress",
  );
  // La caducidad configurada es 300 s (5 minutos).
  assertEquals(RETRY_CLAIM_TTL_SECONDS, 300);
});

Deno.test("v2.4.2 canWriteRetryResult: solo el propietario vigente escribe", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const future = new Date(now + 60_000).toISOString();
  const past = new Date(now - 1_000).toISOString();
  const row = { claim_token: "tok-a", claim_expires_at: future };
  assertEquals(canWriteRetryResult(row, "tok-a", now), true);
  // Token ajeno (el trabajo cambió de manos): rechazada.
  assertEquals(canWriteRetryResult(row, "tok-b", now), false);
  // Token vacío o fila ausente: rechazada.
  assertEquals(canWriteRetryResult(row, "", now), false);
  assertEquals(canWriteRetryResult(null, "tok-a", now), false);
  // Reclamación caducada aunque el token coincida: rechazada.
  assertEquals(canWriteRetryResult({ claim_token: "tok-a", claim_expires_at: past }, "tok-a", now), false);
  // Caducidad ilegible: rechazada (no se escribe sin poder comprobar).
  assertEquals(canWriteRetryResult({ claim_token: "tok-a", claim_expires_at: "no-es-fecha" }, "tok-a", now), false);
});

Deno.test("v2.4.2 classifyClaimRetryError: migración ausente = fail closed", () => {
  const fn = "gyste_push_claim_retry_v1";
  assertEquals(classifyClaimRetryError({ code: "PGRST202" }, fn), "missing_function");
  assertEquals(classifyClaimRetryError({ code: "42883" }, fn), "missing_function");
  assertEquals(
    classifyClaimRetryError({ message: `Could not find the function public.${fn}(p_job, p_max_attempts, p_ttl_seconds) in the schema cache` }, fn),
    "missing_function",
  );
  // El mensaje nombra OTRA función: no es la nuestra.
  assertEquals(
    classifyClaimRetryError({ message: "Could not find the function public.otra_funcion(x) in the schema cache" }, fn),
    "other",
  );
  assertEquals(classifyClaimRetryError({ code: "23505", message: "duplicate key" }, fn), "other");
  assertEquals(classifyClaimRetryError(null, fn), "other");
  assertEquals(classifyClaimRetryError(undefined, fn), "other");
});
