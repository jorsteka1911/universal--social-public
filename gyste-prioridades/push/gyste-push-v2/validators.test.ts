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
