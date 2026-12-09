// Pruebas del modelo de concurrencia de la recuperación push (Node).
// Ejecutar: node --test push/retry-claim-model.test.mjs
//
// QUÉ ES: un modelo en memoria de la tabla gyste_push_failed_deliveries
// que ejecuta, con las reglas REALES de cada versión, los escenarios de
// concurrencia del ERROR 002 de ChatGPT (dos procesos de recuperación
// simultáneos sobre el mismo trabajo). No toca ninguna base de datos:
// las reglas de decisión son las funciones puras de validators.ts
// (retryClaimDecision / canWriteRetryResult / isDueRetry), que son las
// mismas que aplican los RPC de push-retry-claim-v01.sql y la
// actualización condicionada de index.ts.
//
// - El modelo "v2.4.1" reproduce la lógica anterior TAL CUAL era:
//   leer la fila (foto), comprobar 'pending' en memoria, escribir el
//   contador incrementado con un UPDATE sin condiciones y escribir el
//   resultado final igual. Demuestra el fallo: doble procesamiento,
//   incremento perdido y último escritor gana con una foto vieja.
// - El modelo "v2.4.2" aplica la regla nueva: reclamar antes de
//   procesar (decisión + token + incremento en la misma operación) y
//   escribir el resultado solo si el token sigue vigente.
// QUÉ NO COMPRUEBA (honesto): que el SQL se ejecute en Postgres ni que
// PostgREST aplique las condiciones igual que el modelo. Eso solo se
// verifica en Supabase (el SQL trae su propia comprobación rápida con
// asserts, y el protocolo en vivo está en INSTRUCCIONES_PUSH.md §6
// paso 16).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_DELIVERY_ATTEMPTS,
  RETRY_CLAIM_TTL_SECONDS,
  retryClaimDecision,
  canWriteRetryResult,
  isDueRetry,
} from "./gyste-push-v2/validators.ts";

const NOW = Date.parse("2026-12-09T12:00:00.000Z");
const iso = (ms) => new Date(ms).toISOString();

function makeRow(overrides = {}) {
  return {
    job: "00000000-0000-0000-0000-000000000007",
    status: "pending",
    attempt_count: 2,
    last_error: null,
    next_retry_at: null,
    claim_token: null,
    claim_claimed_at: null,
    claim_expires_at: null,
    ...overrides,
  };
}

// ---------- Modelo v2.4.1 (la lógica anterior, reproducida) ----------
// readFailedDelivery + processRetryJob + updateFailedDelivery +
// runDelivery.finish de la v2.4.1: lectura y escrituras SEPARADAS y
// sin ninguna condición de estado ni de propietario.
function oldRead(row) {
  return { ...row }; // la foto que ve el proceso
}
function oldWriteIncrement(row, snapshot) {
  row.attempt_count = snapshot.attempt_count + 1; // UPDATE sin WHERE de estado
}
function oldWriteResult(row, patch) {
  Object.assign(row, patch); // UPDATE sin WHERE de estado: pisa lo que haya
}

test("v2.4.1 (falla reproducida): dos procesos leen el mismo trabajo y lo procesan los dos", () => {
  const row = makeRow();
  let processings = 0;
  // Proceso A (retry_due del cron) y proceso B (retry manual) leen la
  // MISMA fila 'pending' con attempt_count 2 antes de que ninguno
  // escriba nada: es exactamente el solape del ERROR 002.
  const snapA = oldRead(row);
  const snapB = oldRead(row);
  assert.equal(snapA.status, "pending");
  assert.equal(snapB.status, "pending");
  // Ambos pasan la comprobación en memoria y ambos escriben el
  // incremento calculado desde su foto (2 + 1).
  oldWriteIncrement(row, snapA);
  processings++;
  oldWriteIncrement(row, snapB);
  processings++;
  // FALLO 1: hubo DOS procesamientos completos del mismo trabajo.
  assert.equal(processings, 2);
  // FALLO 2: el contador dice 3, no 4: un incremento se perdió (cada
  // proceso escribió el mismo valor desde su foto).
  assert.equal(row.attempt_count, 3);
  // FALLO 3: el resultado final lo decide el último en escribir,
  // aunque su foto sea vieja. A terminó bien ('sent'); B, que vio los
  // dispositivos como "ya enviados/en curso", termina después y
  // RESUCITA el trabajo a 'pending': se volverá a procesar entero.
  oldWriteResult(row, { status: "sent", last_error: null, next_retry_at: null });
  oldWriteResult(row, {
    status: "pending",
    last_error: "send_failed",
    next_retry_at: iso(NOW + 300_000),
  });
  assert.equal(row.status, "pending");
});

test("v2.4.1 (falla reproducida): el orden inverso da por enviado lo que falló", () => {
  const row = makeRow();
  // A procesa y falla de verdad (queda 'pending' con retroceso).
  oldWriteResult(row, {
    status: "pending",
    last_error: "send_failed",
    next_retry_at: iso(NOW + 300_000),
  });
  // B, con su foto vieja, escribe después su conclusión ('sent',
  // porque los dispositivos le salieron "ya enviados" por la
  // reclamación en curso de A): el trabajo queda 'sent' aunque el
  // único envío real falló. Estado inconsistente, notificación
  // potencialmente perdida sin dejar rastro.
  oldWriteResult(row, { status: "sent", last_error: null, next_retry_at: null });
  assert.equal(row.status, "sent");
});

// ---------- Modelo v2.4.2 (la regla nueva, con las funciones reales) ----------

let tokenSeq = 0;
// Equivalente en memoria de gyste_push_claim_retry_v1: decisión con
// retryClaimDecision y, si es "claim", token nuevo + incremento +
// caducidad en la MISMA operación. Si es "exhausted", la fila pasa a
// 'dead' en la misma operación (como hace el RPC).
function newClaim(row, nowMs) {
  const decision = retryClaimDecision(row, nowMs);
  if (decision === "exhausted") {
    row.status = "dead";
    row.last_error = "max_attempts_reached";
    row.next_retry_at = null;
    row.claim_token = null;
    row.claim_claimed_at = null;
    row.claim_expires_at = null;
    return { outcome: "exhausted" };
  }
  if (decision !== "claim") return { outcome: decision };
  const token = "token-" + ++tokenSeq;
  row.attempt_count += 1;
  row.claim_token = token;
  row.claim_claimed_at = iso(nowMs);
  row.claim_expires_at = iso(nowMs + RETRY_CLAIM_TTL_SECONDS * 1000);
  return { outcome: "claimed", token };
}
// Equivalente en memoria de la actualización condicionada de
// updateFailedDeliveryClaimed (release: true): solo escribe si el
// token sigue vigente (canWriteRetryResult) y libera la reclamación.
function newWriteResult(row, token, patch, nowMs) {
  if (!canWriteRetryResult(row, token, nowMs)) return false;
  Object.assign(row, patch, {
    claim_token: null,
    claim_claimed_at: null,
    claim_expires_at: null,
  });
  return true;
}

test("v2.4.2: dos procesos compiten y solo uno reclama y procesa", () => {
  const row = makeRow();
  let processings = 0;
  const a = newClaim(row, NOW);
  assert.equal(a.outcome, "claimed");
  processings++;
  // El segundo proceso NO recibe el trabajo: está en curso.
  const b = newClaim(row, NOW);
  assert.equal(b.outcome, "in_progress");
  // Solo hubo un procesamiento y el contador subió una sola vez (2->3).
  assert.equal(processings, 1);
  assert.equal(row.attempt_count, 3);
  // El propietario escribe el resultado y libera la reclamación.
  assert.equal(
    newWriteResult(row, a.token, { status: "sent", last_error: null, next_retry_at: null }, NOW),
    true,
  );
  assert.equal(row.status, "sent");
  assert.equal(row.claim_token, null);
  // Y ya no es reclamable: dejó de estar 'pending'.
  assert.equal(newClaim(row, NOW).outcome, "not_pending");
});

test("v2.4.2: el proceso antiguo no puede escribir tras caducar su reclamación", () => {
  const row = makeRow();
  const a = newClaim(row, NOW);
  assert.equal(a.outcome, "claimed");
  // A tarda más que la caducidad (300 s): su reclamación vence.
  const later = NOW + (RETRY_CLAIM_TTL_SECONDS + 1) * 1000;
  // B reclama el mismo trabajo (nuevo token, contador 3->4).
  const b = newClaim(row, later);
  assert.equal(b.outcome, "claimed");
  assert.notEqual(b.token, a.token);
  assert.equal(row.attempt_count, 4);
  // A por fin termina y trata de escribir su resultado: RECHAZADO
  // (0 filas en el SQL real). El estado no se mueve.
  assert.equal(
    newWriteResult(row, a.token, { status: "sent", last_error: null, next_retry_at: null }, later),
    false,
  );
  assert.equal(row.status, "pending");
  assert.equal(row.claim_token, b.token);
  // B, el propietario actual, sí escribe.
  assert.equal(
    newWriteResult(row, b.token, { status: "sent", last_error: null, next_retry_at: null }, later),
    true,
  );
  assert.equal(row.status, "sent");
});

test("v2.4.2: escritura con token ajeno o sin token, rechazada", () => {
  const row = makeRow();
  const a = newClaim(row, NOW);
  assert.equal(a.outcome, "claimed");
  assert.equal(
    newWriteResult(row, "token-ajeno", { status: "dead" }, NOW),
    false,
  );
  assert.equal(newWriteResult(row, "", { status: "dead" }, NOW), false);
  // Nada cambió: ni el estado ni la reclamación del propietario.
  assert.equal(row.status, "pending");
  assert.equal(row.claim_token, a.token);
});

test("v2.4.2: agotado pasa a 'dead' una sola vez; con propietario vivo no se toca", () => {
  const row = makeRow({ attempt_count: MAX_DELIVERY_ATTEMPTS });
  assert.equal(newClaim(row, NOW).outcome, "exhausted");
  assert.equal(row.status, "dead");
  assert.equal(newClaim(row, NOW).outcome, "not_pending");
  // Con una reclamación VIVA y el contador al máximo (el propietario
  // está procesando el último intento), la decisión es in_progress:
  // nadie lo marca 'dead' por debajo.
  const busy = makeRow({
    attempt_count: MAX_DELIVERY_ATTEMPTS,
    claim_token: "token-vivo",
    claim_expires_at: iso(NOW + 60_000),
  });
  assert.equal(newClaim(busy, NOW).outcome, "in_progress");
  assert.equal(busy.status, "pending");
});

test("v2.4.2: retry manual y lote programado no se pisan (escenario de ChatGPT)", () => {
  // El lote (retry_due) solo reclama trabajos VENCIDOS (isDueRetry) y
  // reclamables (retryClaimDecision); el retry manual reclama aunque
  // la hora no haya llegado (semántica de la v2.4.1, conservada).
  const due = makeRow({ job: "job-vencido", next_retry_at: iso(NOW - 1000) });
  const notDue = makeRow({ job: "job-futuro", next_retry_at: iso(NOW + 3_600_000) });
  const batchClaim = (rows, nowMs) =>
    rows.filter(
      (r) => isDueRetry(r, nowMs) && retryClaimDecision(r, nowMs) === "claim",
    );
  // 1ª pasada del lote: reclama el vencido; el futuro queda fuera.
  const first = batchClaim([due, notDue], NOW);
  assert.deepEqual(first.map((r) => r.job), ["job-vencido"]);
  const claimedDue = newClaim(due, NOW);
  assert.equal(claimedDue.outcome, "claimed");
  // El retry manual llega durante el lote: el trabajo vencido ya
  // tiene propietario -> in_progress; el futuro sí lo puede reclamar
  // (el manual fuerza el re-impulso, como en la v2.4.1).
  assert.equal(newClaim(due, NOW).outcome, "in_progress");
  assert.equal(newClaim(notDue, NOW).outcome, "claimed");
  // 2ª pasada del lote (solapada con la 1ª): no reclama NADA de lo
  // que ya tiene propietario.
  assert.deepEqual(batchClaim([due, notDue], NOW), []);
});
