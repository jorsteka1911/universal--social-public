// Pruebas estáticas de los SQL nuevos de la v2.4 (Node).
// Ejecutar: node --test push/sql-v24-checks.test.mjs
//
// QUÉ COMPRUEBA (real): que cada archivo SQL contiene las piezas que
// exige el diseño v2.4 (tablas, restricciones únicas, RLS, permisos,
// bloqueo atómico, recuperación de reclamaciones obsoletas).
// QUÉ NO COMPRUEBA (honesto): que el SQL se ejecute bien en Postgres.
// Eso solo se puede verificar ejecutándolo en el editor SQL de Supabase
// (ChatGPT): cada archivo incluye su propia comprobación rápida con
// UUID de prueba y limpieza. Sin Supabase aquí, estas pruebas son
// estáticas, no una ejecución.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(dir, name), "utf8");

test("v2.4 push-failed-deliveries-v01.sql: tabla duradera de trabajos fallidos", () => {
  const sql = read("push-failed-deliveries-v01.sql");
  assert.match(sql, /create table if not exists public\.gyste_push_failed_deliveries/);
  assert.match(sql, /job uuid not null unique/);
  assert.match(sql, /notification_id uuid not null/);
  assert.match(sql, /recipient_id uuid/);
  assert.match(sql, /sender_id uuid/);
  assert.match(sql, /check \(status in \('pending', 'sent', 'dead'\)\)/);
  assert.match(sql, /attempt_count int not null default 0/);
  assert.match(sql, /next_retry_at timestamptz/);
  assert.match(sql, /alter table public\.gyste_push_failed_deliveries enable row level security/);
  assert.match(sql, /gyste_push_failed_deliveries_retry_idx/);
  assert.match(sql, /status, next_retry_at, created_at/);
});

test("v2.4 push-delivery-log-v01.sql: idempotencia por (notification_id, device_id)", () => {
  const sql = read("push-delivery-log-v01.sql");
  assert.match(sql, /create table if not exists public\.gyste_push_delivery_log/);
  assert.match(sql, /primary key \(notification_id, device_id\)/);
  assert.match(sql, /check \(status in \('sending', 'accepted', 'expired', 'failed'\)\)/);
  assert.match(sql, /alter table public\.gyste_push_delivery_log enable row level security/);
  assert.match(sql, /create or replace function public\.gyste_push_try_claim_send/);
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public/);
  assert.match(sql, /on conflict \(notification_id, device_id\) do update/);
  // Recuperación de reclamaciones obsoletas: solo 'sending' de hace más de 10 minutos.
  assert.match(sql, /status = 'sending'/);
  assert.match(sql, /sent_at < now\(\) - interval '10 minutes'/);
  assert.match(sql, /returning 1/);
  assert.match(sql, /select exists \(select 1 from claimed\)/);
  assert.match(sql, /grant execute on function public\.gyste_push_try_claim_send\(uuid, text, bigint\)\s*\n?\s*to service_role/);
  assert.match(sql, /revoke execute on function public\.gyste_push_try_claim_send\(uuid, text, bigint\)\s*\n?\s*from public, anon, authenticated/);
});

test("v2.4 push-subscribe-atomic-v01.sql: límite atómico de suscripciones", () => {
  const sql = read("push-subscribe-atomic-v01.sql");
  assert.match(sql, /create or replace function public\.gyste_push_subscribe_upsert/);
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public/);
  // Bloqueo por usuario: sin él, dos peticiones simultáneas pasarían el límite.
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /hashtext\('gyste_push_subscribe:' \|\| p_user_id::text\)/);
  // Actualizar el dispositivo existente no cuenta como nuevo.
  assert.match(sql, /where user_id = p_user_id and device_id = p_device_id/);
  assert.match(sql, /if found then\s*\n?\s*return 'ok'/);
  // Recuento dentro de la transacción y devolución de 'limit'.
  assert.match(sql, /select count\(\*\) into v_count/);
  assert.match(sql, /if v_count >= p_limit then\s*\n?\s*return 'limit'/);
  // Duplicado simultáneo del mismo dispositivo: unique_violation.
  assert.match(sql, /exception when unique_violation then/);
  assert.match(sql, /grant execute on function public\.gyste_push_subscribe_upsert\(uuid, text, text, text, text, boolean, int\)\s*\n?\s*to service_role/);
  assert.match(sql, /revoke execute on function public\.gyste_push_subscribe_upsert\(uuid, text, text, text, text, boolean, int\)\s*\n?\s*from public, anon, authenticated/);
});

test("v2.4 push-receipts-v01.sql: confirmación de recepción real", () => {
  const sql = read("push-receipts-v01.sql");
  assert.match(sql, /create table if not exists public\.gyste_push_receipts/);
  assert.match(sql, /primary key \(notice_id, device_id\)/);
  assert.match(sql, /user_id uuid not null/);
  assert.match(sql, /received_at timestamptz not null default now\(\)/);
  assert.match(sql, /alter table public\.gyste_push_receipts enable row level security/);
  assert.match(sql, /gyste_push_receipts_user_idx/);
});

test("v2.4 los 4 SQL nuevos no borran datos reales: solo limpian sus filas de prueba", () => {
  for (const name of [
    "push-failed-deliveries-v01.sql",
    "push-delivery-log-v01.sql",
    "push-subscribe-atomic-v01.sql",
    "push-receipts-v01.sql",
  ]) {
    const sql = read(name);
    assert.doesNotMatch(sql, /^\s*drop table/m);
    // Cada `delete from` del archivo debe ser la limpieza de su fila de
    // prueba (UUID de prueba 00000000-... en la misma sentencia). Un
    // delete sin ese UUID sería un borrado de datos reales.
    const deletes = [...sql.matchAll(/delete from[\s\S]{0,200}?;/gi)];
    for (const m of deletes) {
      assert.match(
        m[0],
        /00000000-0000-0000-0000-00000000000\d/,
        `${name}: un delete no limpia solo su fila de prueba: ${m[0].slice(0, 80)}`,
      );
    }
  }
});
