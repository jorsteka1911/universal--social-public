// GYSTE — Misión 1 (v2.5): pruebas ejecutables en Node.
//
// Ejecutar: node --test gyste-mision1-push-llamadas/tests/
//
// QUÉ SE EJECUTA DE VERDAD AQUÍ (lógica pura, sin red ni base de
// datos):
//   - Los tokens HMAC de confirmación del validators.ts REAL de la
//     función (importado tal cual): creación/verificación por estado,
//     manipulación de identificadores, caducidad.
//   - La máquina de estados de receipts del validators.ts REAL
//     (mergeReceipt / deliveryState): 4 estados, solo hacia adelante,
//     duplicados idempotentes.
//   - externalInviteDecision del módulo de reconexión REAL ya
//     parcheado: la caducidad única (expiresAt) manda; no hay 45 s
//     nuevos.
//   - buildPushPayload REAL: tokens por estado, from de enrutado,
//     metadatos de llamada, y ausencia de URL libre.
//   - La cola de confirmaciones del SW y su tabla blanca de destinos:
//     RÉPLICAS fieles de las funciones de sw.js (el SW no se puede
//     importar en Node), con IndexedDB y fetch simulados. Las
//     guardas estructurales del final comprueban que sw.js contiene
//     las expresiones clave de lo replicado.
// QUÉ NO COMPRUEBA (honesto): la función Deno contra Supabase, el SQL
// en Postgres, ni el SW en un navegador real. Eso es verificación en
// vivo de ChatGPT (ver INSTRUCCIONES_CHATGPT.md, protocolo).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createReceiptToken,
  verifyReceiptToken,
  mergeReceipt,
  deliveryState,
  buildPushPayload,
  failureKind,
  verifyDeviceSignature,
  deviceSignatureMessage,
  isValidDevicePublicKey,
} from "../gyste-push-v2/validators.ts";
import { externalInviteDecision } from "../gyste-call-reconnect-v01.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(dir, "..", name), "utf8");

const SECRET = "secreto-de-prueba-largo-y-aleatorio-0123456789";
const NID = "11111111-1111-4111-8111-111111111111";
const DID = "22222222-2222-4222-8222-222222222222";
const NOW_S = 1_700_000_000;

// ---------- 1. Recepción: tokens por (notificación, dispositivo, estado)

test("tokens: ida y vuelta por estado; un token por estado", async () => {
  const tr = await createReceiptToken(SECRET, NID, DID, "received", NOW_S);
  const to = await createReceiptToken(SECRET, NID, DID, "opened", NOW_S);
  assert.equal(typeof tr, "string");
  assert.equal(typeof to, "string");
  assert.notEqual(tr, to);
  assert.equal(await verifyReceiptToken(SECRET, tr, NID, DID, "received", NOW_S + 60), "ok");
  assert.equal(await verifyReceiptToken(SECRET, to, NID, DID, "opened", NOW_S + 60), "ok");
});

test("tokens: manipulación de identificadores — otra notificación, otro dispositivo, otro estado", async () => {
  const t = await createReceiptToken(SECRET, NID, DID, "received", NOW_S);
  const otherN = "33333333-3333-4333-8333-333333333333";
  const otherD = "44444444-4444-4444-8444-444444444444";
  assert.equal(await verifyReceiptToken(SECRET, t, otherN, DID, "received", NOW_S + 60), "bad_signature");
  assert.equal(await verifyReceiptToken(SECRET, t, NID, otherD, "received", NOW_S + 60), "bad_signature");
  // ERROR 008: el vale de "received" NO puede registrar un "opened".
  assert.equal(await verifyReceiptToken(SECRET, t, NID, DID, "opened", NOW_S + 60), "bad_signature");
  // Firma alterada y caducidad extendida a mano: rechazados.
  const parts = t.split(".");
  const forged = parts[0] + "." + parts[1] + "." + parts[2].slice(0, -1) + (parts[2].endsWith("A") ? "B" : "A");
  assert.equal(await verifyReceiptToken(SECRET, forged, NID, DID, "received", NOW_S + 60), "bad_signature");
  const forgedExp = parts[0] + "." + (NOW_S + 999999) + "." + parts[2];
  assert.equal(await verifyReceiptToken(SECRET, forgedExp, NID, DID, "received", NOW_S + 60), "bad_signature");
  assert.equal(await verifyReceiptToken("otro-secreto", t, NID, DID, "received", NOW_S + 60), "bad_signature");
});

test("tokens: caducidad, formato y secreto no configurado; dispositivos no autorizados", async () => {
  const t = await createReceiptToken(SECRET, NID, DID, "received", NOW_S, 3600);
  assert.equal(await verifyReceiptToken(SECRET, t, NID, DID, "received", NOW_S + 3599), "ok");
  // Tras caducar, el mismo vale se rechaza (ERROR 008).
  assert.equal(await verifyReceiptToken(SECRET, t, NID, DID, "received", NOW_S + 3600), "expired");
  assert.equal(await verifyReceiptToken(SECRET, "basura", NID, DID, "received", NOW_S), "malformed");
  assert.equal(await verifyReceiptToken(SECRET, "", NID, DID, "received", NOW_S), "malformed");
  assert.equal(await verifyReceiptToken(SECRET, null, NID, DID, "received", NOW_S), "malformed");
  assert.equal(await verifyReceiptToken("", t, NID, DID, "received", NOW_S), "not_configured");
  assert.equal(await createReceiptToken("", NID, DID, "received", NOW_S), null);
  // Un dispositivo que no es el del vale no puede usarlo (ya cubierto
  // por bad_signature arriba); y sin vale válido no hay registro: la
  // función responde 401 y no escribe (ver guardas estructurales).
});

// ---------- 2. Los cuatro estados, en orden y sin duplicados

test("estados: sent → accepted_by_provider → received → opened, sin inventar recepción", () => {
  assert.equal(deliveryState({ logStatus: null, receipt: null }), "unknown");
  assert.equal(deliveryState({ logStatus: "sending", receipt: null }), "sent");
  assert.equal(deliveryState({ logStatus: "accepted", receipt: null }), "accepted_by_provider");
  assert.equal(
    deliveryState({ logStatus: "accepted", receipt: { received_at: "2026-12-09T10:00:00.000Z", opened_at: null } }),
    "received",
  );
  assert.equal(
    deliveryState({ logStatus: "accepted", receipt: { received_at: "2026-12-09T10:00:00.000Z", opened_at: "2026-12-09T10:01:00.000Z" } }),
    "opened",
  );
});

test("mergeReceipt: misma notificación confirmada dos veces = un solo registro; solo hacia adelante", () => {
  const t1 = "2026-12-09T10:00:00.000Z";
  const t2 = "2026-12-09T10:05:00.000Z";
  const t3 = "2026-12-09T10:10:00.000Z";
  const r1 = mergeReceipt(null, "received", t1);
  assert.deepEqual(r1, { state: { received_at: t1, opened_at: null }, duplicate: false });
  const r2 = mergeReceipt(r1.state, "received", t2); // duplicado inocuo: no cambia la hora
  assert.deepEqual(r2, { state: { received_at: t1, opened_at: null }, duplicate: true });
  const r3 = mergeReceipt(r2.state, "opened", t2);
  assert.deepEqual(r3, { state: { received_at: t1, opened_at: t2 }, duplicate: false });
  const r4 = mergeReceipt(r3.state, "opened", t3);
  assert.deepEqual(r4, { state: { received_at: t1, opened_at: t2 }, duplicate: true });
  const r5 = mergeReceipt(r3.state, "received", t3); // tardío: no retrocede
  assert.deepEqual(r5.state, { received_at: t1, opened_at: t2 });
  const r6 = mergeReceipt(null, "opened", t1); // opened sin received: implica recibido
  assert.deepEqual(r6, { state: { received_at: t1, opened_at: t1 }, duplicate: false });
});

// ---------- 3. Cola persistente del SW (réplica fiel + IndexedDB simulada)

// Réplica de enqueueReceipt/flushReceipts de sw.js con almacenes en
// memoria en lugar de IndexedDB y un fetch inyectable. La lógica de
// deduplicación (clave noticeId+":"+estado), la etiqueta uid, la
// firma del dispositivo al enviar (si hay firmante) y el destino de
// cada entrada (200 → borrar; 4xx salvo 429 → almacén "dead" como no
// confirmable; 0/429/5xx → conservar) es la misma que la del SW.
function makeReceiptQueue(fetchImpl, signer = null) {
  const store = new Map();
  const dead = new Map();
  const queue = {
    store,
    dead,
    async enqueue(entry) {
      store.set(entry.noticeId + ":" + entry.state, {
        key: entry.noticeId + ":" + entry.state,
        noticeId: entry.noticeId,
        deviceId: entry.deviceId,
        token: entry.token,
        state: entry.state,
        uid: entry.uid || null,
        queuedAt: Date.now(),
      });
      await queue.flush();
    },
    async flush() {
      for (const e of [...store.values()]) {
        let status = 0;
        const body = { ...e };
        if (signer) {
          const ts = Date.now();
          body.deviceTs = ts;
          body.deviceSig = await signer(e.noticeId, e.state, ts);
        }
        try {
          const res = await fetchImpl(body);
          status = res.status;
        } catch {
          status = 0;
        }
        if (status === 200) {
          store.delete(e.key);
        } else if (status >= 400 && status < 500 && status !== 429) {
          store.delete(e.key);
          dead.set(e.key, { ...e, reason: "http_" + status });
        }
      }
    },
  };
  return queue;
}

test("cola SW: deduplicación por (notificación, estado)", async () => {
  // La garantía de la cola: dos encolados de la MISMA confirmación
  // antes de vaciar (p. ej. el push llega dos veces sin red) son UNA
  // sola entrada y UN solo envío al volver la conexión. Si la primera
  // ya se envió, una repetición posterior la resuelve el SERVIDOR
  // (mergeReceipt: duplicate, sin cambios) — probado en el grupo 2.
  let online = false;
  const sent = [];
  const q = makeReceiptQueue(async (e) => {
    if (!online) throw new Error("sin red");
    sent.push(e);
    return { status: 200 };
  });
  await q.enqueue({ noticeId: NID, deviceId: DID, token: "tok-r", state: "received" });
  await q.enqueue({ noticeId: NID, deviceId: DID, token: "tok-r", state: "received" }); // misma confirmación otra vez
  await q.enqueue({ noticeId: NID, deviceId: DID, token: "tok-o", state: "opened" }); // otro estado: otra entrada
  assert.equal(q.store.size, 2);
  online = true;
  await q.flush();
  assert.equal(sent.filter((e) => e.state === "received").length, 1);
  assert.equal(sent.filter((e) => e.state === "opened").length, 1);
  assert.equal(q.store.size, 0);
});

test("cola SW: pérdida de conexión — lo encolado sin red se envía al volver", async () => {
  let online = false;
  const sent = [];
  const q = makeReceiptQueue(async (e) => {
    if (!online) throw new Error("sin red");
    sent.push(e);
    return { status: 200 };
  });
  await q.enqueue({ noticeId: NID, deviceId: DID, token: "tok-r", state: "received" });
  await q.enqueue({ noticeId: NID, deviceId: DID, token: "tok-o", state: "opened" });
  assert.equal(q.store.size, 2); // sin red: quedan guardadas (persistentes)
  assert.equal(sent.length, 0);
  online = true;
  await q.flush(); // vuelve la conexión: se envían las dos
  assert.equal(sent.length, 2);
  assert.equal(q.store.size, 0);
});

test("cola SW: rechazo permanente (401/403) descarta a «dead» sin bucle; 5xx conserva", async () => {
  const q401 = makeReceiptQueue(async () => ({ status: 401 }));
  await q401.enqueue({ noticeId: NID, deviceId: DID, token: "tok", state: "received", uid: NID });
  assert.equal(q401.store.size, 0); // token caducado/inválido: no reintentar eternamente
  assert.equal(q401.dead.size, 1); // queda anotada como NO CONFIRMABLE (ERROR 005)
  assert.equal([...q401.dead.values()][0].reason, "http_401");
  await q401.flush(); // un vaciado posterior no la resucita ni la reenvía
  assert.equal(q401.store.size, 0);
  const q500 = makeReceiptQueue(async () => ({ status: 500 }));
  await q500.enqueue({ noticeId: NID, deviceId: DID, token: "tok", state: "received" });
  assert.equal(q500.store.size, 1); // fallo del servidor: se conserva para reintentar
  assert.equal(q500.dead.size, 0);
});

test("cola SW: la entrada lleva la etiqueta uid de su cuenta de origen (ERROR 005)", async () => {
  let online = false;
  const sent = [];
  const q = makeReceiptQueue(async (body) => {
    if (!online) throw new Error("sin red");
    sent.push(body);
    return { status: 200 };
  });
  await q.enqueue({ noticeId: NID, deviceId: DID, token: "tok", state: "received", uid: DID });
  assert.equal([...q.store.values()][0].uid, DID);
  online = true;
  await q.flush();
  assert.equal(sent[0].uid, DID); // la etiqueta viaja con la entrada; el servidor no la usa como identidad
});

// ---------- 4. Tabla blanca de destinos del SW (réplica fiel, ERROR 007)

const GYSTE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function resolveDestination(p) {
  if (p && p.kind === "call" && p.call && GYSTE_UUID.test(p.call.callId || "") && GYSTE_UUID.test(p.call.from || "") && typeof p.call.video === "boolean" && Number.isFinite(p.call.expiresAt)) {
    return { type: "call", callId: p.call.callId, from: p.call.from, video: p.call.video, expiresAt: p.call.expiresAt, noticeId: typeof p.noticeId === "string" ? p.noticeId : "" };
  }
  if (p && p.kind === "message" && GYSTE_UUID.test(p.from || "")) {
    return { type: "chat", from: p.from };
  }
  return { type: "notices" };
}

test("destinos: mensaje → su conversación; llamada → su invitación; resto → avisos", () => {
  assert.deepEqual(resolveDestination({ kind: "message", from: DID }), { type: "chat", from: DID });
  const callDest = resolveDestination({ kind: "call", noticeId: NID, call: { callId: NID, from: DID, video: true, expiresAt: 1700000045000 } });
  assert.equal(callDest.type, "call");
  assert.equal(callDest.callId, NID);
  assert.deepEqual(resolveDestination({ kind: "follow" }), { type: "notices" });
  assert.deepEqual(resolveDestination({ kind: "test" }), { type: "notices" });
  assert.deepEqual(resolveDestination({}), { type: "notices" });
  assert.deepEqual(resolveDestination(null), { type: "notices" });
});

test("destinos: NUNCA una URL arbitraria del payload; identificadores inválidos → avisos", () => {
  // Un payload manipulado con URLs libres no cambia el destino.
  assert.deepEqual(
    resolveDestination({ kind: "message", from: DID, url: "https://evil.example/phish", path: "//evil.example" }),
    { type: "chat", from: DID },
  );
  assert.deepEqual(resolveDestination({ url: "https://evil.example" }), { type: "notices" });
  assert.deepEqual(resolveDestination({ kind: "message", from: "no-es-uuid", url: "/avisos" }), { type: "notices" });
  assert.deepEqual(
    resolveDestination({ kind: "call", call: { callId: "x", from: DID, video: true, expiresAt: 1 } }),
    { type: "notices" },
  );
  // Y el payload que construye la función nunca lleva url/path.
  const p = buildPushPayload({ uid: NID, deviceId: DID, kind: "message", noticeId: NID, preview: true, title: "A", body: "B", from: DID });
  assert.equal("url" in p, false);
  assert.equal("path" in p, false);
});

// ---------- 5. Caducidad única de la invitación (ERROR 003)

test("invitación externa: expiresAt manda; el receptor NO reinicia 45 s; caducada nunca conecta", () => {
  const start = 1_700_000_000_000;
  const invite = { id: NID, from: DID, video: false, expiresAt: start + 45000 };
  // A los 30 s de emitirse: viva, y quedan 15 s (no 45 nuevos).
  assert.deepEqual(externalInviteDecision(invite, start + 30000), { state: "live", remainingMs: 15000 });
  // A los 45 s exactos y después: llamada perdida.
  assert.deepEqual(externalInviteDecision(invite, start + 45000), { state: "expired", remainingMs: 0 });
  assert.deepEqual(externalInviteDecision(invite, start + 120000), { state: "expired", remainingMs: 0 });
  // Datos inválidos: no se usa.
  assert.equal(externalInviteDecision({ id: "x", from: DID, video: false, expiresAt: start + 1000 }, start).state, "invalid");
  assert.equal(externalInviteDecision(null, start).state, "invalid");
  assert.equal(externalInviteDecision({ id: NID, from: DID, video: false, expiresAt: NaN }, start).state, "invalid");
});

test("invitación externa: el estado persistido manda (ERROR 004) — resuelta en el servidor = no vigente", () => {
  const start = 1_700_000_000_000;
  const base = { id: NID, from: DID, video: false, expiresAt: start + 45000 };
  // pending + dentro de plazo: viva.
  assert.equal(externalInviteDecision({ ...base, status: "pending" }, start + 10000).state, "live");
  // Cualquier otro estado: ya no está vigente aunque no haya caducado.
  for (const status of ["accepted", "rejected", "cancelled", "expired"]) {
    assert.equal(externalInviteDecision({ ...base, status }, start + 10000).state, "not_live", status);
  }
  // Sin estado consultado (degradación documentada): manda expiresAt.
  assert.equal(externalInviteDecision(base, start + 10000).state, "live");
});

// ---------- 5b. Prueba de posesión del dispositivo (ERROR 003)

// Réplica del firmado del SW (sw.js signReceipt): MISMO formato de
// mensaje que deviceSignatureMessage del servidor, construido aquí a
// mano para comprobar que ambos lados coinciden cadena a cadena.
function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return Buffer.from(s, "binary").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function makeDevice() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  return { pair, publicKeyB64: b64url(spki) };
}
async function swSign(privateKey, noticeId, state, tsMs) {
  const message = new TextEncoder().encode("gyste-device-v1\n" + noticeId + "\n" + state + "\n" + tsMs);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, message);
  return b64url(new Uint8Array(sig));
}

test("posesión: la firma del dispositivo verifica contra su pública (validators REAL + WebCrypto)", async () => {
  const dev = await makeDevice();
  assert.equal(isValidDevicePublicKey(dev.publicKeyB64), true);
  assert.equal(isValidDevicePublicKey("basura"), false);
  const now = Date.now();
  const sig = await swSign(dev.pair.privateKey, NID, "received", now);
  assert.equal(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.publicKeyB64, signatureB64Url: sig, noticeId: NID, kind: "received", timestampMs: now, nowMs: now + 1000 }),
    "ok",
  );
  // El mensaje del servidor y el del SW coinciden cadena a cadena:
  assert.equal(deviceSignatureMessage(NID, "received", now), "gyste-device-v1\n" + NID + "\nreceived\n" + now);
});

test("posesión: un vale copiado a OTRO teléfono no puede firmar — firma de otra clave, otro estado u otra notificación se rechazan", async () => {
  const dev = await makeDevice();
  const thief = await makeDevice(); // otro teléfono: tiene el vale, no la clave
  const now = Date.now();
  const sigThief = await swSign(thief.pair.privateKey, NID, "received", now);
  assert.equal(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.publicKeyB64, signatureB64Url: sigThief, noticeId: NID, kind: "received", timestampMs: now, nowMs: now }),
    "bad_signature",
  );
  const sig = await swSign(dev.pair.privateKey, NID, "received", now);
  // La firma es por ESTADO: la de "received" no confirma "opened".
  assert.equal(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.publicKeyB64, signatureB64Url: sig, noticeId: NID, kind: "opened", timestampMs: now, nowMs: now }),
    "bad_signature",
  );
  // Y por NOTIFICACIÓN: la de una no confirma otra.
  assert.equal(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.publicKeyB64, signatureB64Url: sig, noticeId: DID, kind: "received", timestampMs: now, nowMs: now }),
    "bad_signature",
  );
});

test("posesión: firma ausente = missing; firma antigua reutilizada = stale; formato roto = malformed", async () => {
  const dev = await makeDevice();
  const now = Date.now();
  assert.equal(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.publicKeyB64, signatureB64Url: null, noticeId: NID, kind: "received", timestampMs: now, nowMs: now }),
    "missing",
  );
  const old = now - 11 * 60 * 1000; // 11 minutos: fuera de la ventana de ±10 min
  const sigOld = await swSign(dev.pair.privateKey, NID, "received", old);
  assert.equal(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.publicKeyB64, signatureB64Url: sigOld, noticeId: NID, kind: "received", timestampMs: old, nowMs: now }),
    "stale",
  );
  assert.equal(
    await verifyDeviceSignature({ publicKeySpkiB64Url: dev.publicKeyB64, signatureB64Url: "%%%", noticeId: NID, kind: "received", timestampMs: now, nowMs: now }),
    "malformed",
  );
});

// ---------- 6. Payload de llamada y guardas estructurales

test("payload: tokens por estado + llamada; sin preview no viaja el nombre", () => {
  const p = buildPushPayload({
    uid: NID, deviceId: DID, kind: "call", noticeId: NID, preview: false,
    title: "Ana te está llamando", body: "Videollamada entrante",
    receiptTokens: { received: "tok-r", opened: "tok-o" },
    call: { callId: NID, from: DID, video: true, expiresAt: 1700000045000 },
  });
  assert.equal(p.title, undefined); // preview off: el nombre no sale del servidor
  assert.equal(p.body, undefined);
  assert.deepEqual(p.receiptTokens, { received: "tok-r", opened: "tok-o" });
  assert.deepEqual(p.call, { callId: NID, from: DID, video: true, expiresAt: 1700000045000 });
  assert.equal(failureKind("call_expired"), "terminal");
  assert.equal(failureKind("call_not_live"), "terminal");
});

test("estructural: la función v2.5 exige token por estado + fila de entrega antes de registrar", () => {
  const fn = read("gyste-push-v2/index.ts");
  assert.match(fn, /verifyReceiptToken\(/);
  assert.match(fn, /receiptKind,/); // la firma cubre el estado presentado
  assert.match(fn, /gyste_push_delivery_log/);
  assert.match(fn, /receipt_not_delivered/);
  assert.match(fn, /invalid_receipt_token/);
  assert.match(fn, /receipt_token_not_configured/);
  assert.match(fn, /createReceiptToken\(/);
  assert.match(fn, /gyste_call_invites/);
  assert.match(fn, /call_expired/);
  assert.match(fn, /PUSH_RECEIPT_SECRET/);
  // La vía por token NO pasa por el bloque de JWT obligatorio.
  assert.match(fn, /receiptByToken/);
  // ERROR 003: solo "accepted" vale como entregado; la suscripción
  // debe seguir activa y ser del destinatario; con clave registrada,
  // la firma del dispositivo es obligatoria.
  assert.match(fn, /logStatus !== "accepted"/);
  assert.match(fn, /receipt_subscription_inactive/);
  assert.match(fn, /verifyDeviceSignature\(/);
  assert.match(fn, /device_proof_failed/);
  assert.match(fn, /token\+device/);
  // ERROR 004: invitación no vigente en el servidor no se entrega.
  assert.match(fn, /call_not_live/);
  // La suscripción guarda la clave pública del dispositivo.
  assert.match(fn, /isValidDevicePublicKey\(payload\.devicePublicKey\)/);
  assert.match(fn, /device_public_key: payload\.devicePublicKey/);
});

test("estructural: sw.js — tabla blanca, cola persistente y sin URLs del payload", () => {
  const sw = read("sw.js");
  assert.match(sw, /function resolveDestination\(p\)/);
  assert.match(sw, /gyste-push-receipts-v1/);
  assert.match(sw, /entry\.noticeId\+":"\+entry\.state/);
  assert.match(sw, /status>=400&&status<500&&status!==429/);
  assert.match(sw, /GYSTE_CALL_INTENT/);
  assert.match(sw, /GYSTE_OPEN_CHAT/);
  assert.match(sw, /GYSTE_FLUSH_RECEIPTS/);
  assert.match(sw, /receiptTokens/);
  // ERROR 003/005: el SW firma con la clave del dispositivo al enviar
  // y anota los rechazos permanentes en "dead" sin reintentar.
  assert.match(sw, /createObjectStore\("keys"\)/);
  assert.match(sw, /createObjectStore\("dead"/);
  assert.match(sw, /function signReceipt|signReceipt\(/);
  assert.match(sw, /deviceSig/);
  assert.match(sw, /moveToDead\(e,"http_"\+status\)/);
  assert.match(sw, /uid:entry\.uid\|\|null/);
  // El SW no navega jamás a una URL leída del payload:
  assert.doesNotMatch(sw, /openWindow\(p\./);
  assert.doesNotMatch(sw, /p\.url/);
  assert.doesNotMatch(sw, /data\.path/);
  // Ni guarda JWT/credenciales: no aparece ninguna clave de larga duración.
  assert.doesNotMatch(sw, /access_token|refresh_token|service_role/i);
});

test("estructural: SQL nuevo — receipts v02 e invitaciones con RLS", () => {
  const r = read("push-receipts-v02.sql");
  assert.match(r, /add column if not exists opened_at timestamptz/);
  assert.match(r, /add column if not exists via text/);
  const c = read("push-call-invites-v01.sql");
  assert.match(c, /create table if not exists public\.gyste_call_invites/);
  assert.match(c, /references public\.gyste_notifications\(id\) on delete cascade/);
  assert.match(c, /alter table public\.gyste_call_invites enable row level security/);
  assert.match(c, /caller_id = auth\.uid\(\)/);
  assert.match(c, /expires_at timestamptz not null/);
  // ERROR 004: estado persistido con guarda de transiciones y lectura
  // solo del destinatario; el endurecimiento can_contact queda como
  // bloque marcado hasta que ChatGPT confirme la firma.
  assert.match(c, /status text not null default 'pending'/);
  assert.match(c, /gyste_call_invites_guard/);
  assert.match(c, /recipient_id = auth\.uid\(\)/);
  assert.match(c, /can_contact/);
  // ERROR 003: la clave pública del dispositivo vive con la suscripción.
  const k = read("push-subscriptions-device-key-v01.sql");
  assert.match(k, /add column if not exists device_public_key text/);
  assert.match(k, /gyste_push_subscriptions/);
});

test("estructural: el parche de cliente lleva la intención, la caducidad y la creación de invitación", () => {
  const patch = read("gyste-mision1-cliente.patch");
  assert.match(patch, /gyste-call-intent-v1/);
  assert.match(patch, /externalInvite/);
  assert.match(patch, /externalInviteDecision/);
  assert.match(patch, /gysteCreateCallInvite/);
  assert.match(patch, /gyste-call-start/);
  assert.match(patch, /GYSTE_CALL_INTENT/);
  assert.match(patch, /startedAt\+45000/);
  // El temporizador de la invitación externa es el tiempo restante:
  assert.match(patch, /setTimer\(c,decision\.remainingMs\)/);
  // ERROR 003: la app genera la clave del dispositivo y la envía al
  // suscribirse; la privada es no extraíble (generateKey con false).
  assert.match(patch, /gysteEnsureDeviceKey/);
  assert.match(patch, /devicePublicKey/);
  assert.match(patch, /generateKey\(\{name:"ECDSA",namedCurve:"P-256"\},false/);
  // ERROR 004: la app consulta la invitación persistida con su sesión
  // y mantiene su estado al aceptar/rechazar/cancelar.
  assert.match(patch, /from\("gyste_call_invites"\)\.select\("status,expires_at"\)/);
  assert.match(patch, /gyste-call-accepted/);
  assert.match(patch, /gyste-call-rejected/);
  assert.match(patch, /not_live/);
});
