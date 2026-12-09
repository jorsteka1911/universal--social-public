// Pruebas estáticas de los SQL nuevos de la v2.4 y la v2.4.1 (Node).
// Ejecutar: node --test push/sql-v24-checks.test.mjs
//
// QUÉ COMPRUEBA (real): que cada archivo SQL contiene las piezas que
// exige el diseño v2.4/v2.4.1 (tablas, restricciones únicas, RLS,
// permisos, bloqueo atómico, recuperación de reclamaciones obsoletas,
// tipos uuid de device_id, el envoltorio transaccional de reclamación
// y el SQL de cron con marcadores).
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
  assert.match(sql, /device_id uuid not null/);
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
  assert.match(sql, /grant execute on function public\.gyste_push_try_claim_send\(uuid, uuid, bigint\)\s*\n?\s*to service_role/);
  assert.match(sql, /revoke execute on function public\.gyste_push_try_claim_send\(uuid, uuid, bigint\)\s*\n?\s*from public, anon, authenticated/);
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
  assert.match(sql, /grant execute on function public\.gyste_push_subscribe_upsert\(uuid, uuid, text, text, text, boolean, int\)\s*\n?\s*to service_role/);
  assert.match(sql, /revoke execute on function public\.gyste_push_subscribe_upsert\(uuid, uuid, text, text, text, boolean, int\)\s*\n?\s*from public, anon, authenticated/);
});

test("v2.4 push-receipts-v01.sql: confirmación de recepción real", () => {
  const sql = read("push-receipts-v01.sql");
  assert.match(sql, /create table if not exists public\.gyste_push_receipts/);
  assert.match(sql, /device_id uuid not null/);
  assert.match(sql, /primary key \(notice_id, device_id\)/);
  assert.match(sql, /user_id uuid not null/);
  assert.match(sql, /received_at timestamptz not null default now\(\)/);
  assert.match(sql, /alter table public\.gyste_push_receipts enable row level security/);
  assert.match(sql, /gyste_push_receipts_user_idx/);
});

test("v2.4 + v2.4.1 los SQL no borran datos reales: solo limpian sus filas de prueba", () => {
  for (const name of [
    "push-failed-deliveries-v01.sql",
    "push-delivery-log-v01.sql",
    "push-subscribe-atomic-v01.sql",
    "push-receipts-v01.sql",
    "push-claim-record-v01.sql",
    "push-cron-retry-v01.sql",
    "push-retry-claim-v01.sql",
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

test("v2.4.1 device_id es uuid en todos los SQL (hecho verificado por ChatGPT en Supabase)", () => {
  // Ningún archivo del paquete debe declarar device_id como text donde
  // se refiere al dispositivo de la tabla real de suscripciones.
  const badPatterns = [
    /device_id text not null/,
    /p_device_id text/,
    /add column if not exists device_id text/,
  ];
  for (const name of [
    "push-delivery-log-v01.sql",
    "push-receipts-v01.sql",
    "push-subscribe-atomic-v01.sql",
    "push-subscriptions-v02-migracion-compatible.sql",
  ]) {
    const sql = read(name);
    for (const bad of badPatterns) {
      assert.doesNotMatch(sql, bad, `${name}: sigue un tipo text para device_id: ${bad}`);
    }
  }
  // La tabla real: la migración compatible crea/corrige device_id uuid.
  const mig = read("push-subscriptions-v02-migracion-compatible.sql");
  assert.match(mig, /add column if not exists device_id uuid/);
  // Corrección idempotente si alguna tabla se creó con text (bloque DO
  // que consulta information_schema y convierte con USING ...::uuid).
  for (const name of [
    "push-delivery-log-v01.sql",
    "push-receipts-v01.sql",
    "push-subscriptions-v02-migracion-compatible.sql",
  ]) {
    const sql = read(name);
    assert.match(sql, /information_schema\.columns/, `${name}: falta la corrección idempotente de tipo`);
    assert.match(sql, /using device_id::uuid/, `${name}: falta la conversión segura a uuid`);
  }
  // Los RPC reciben p_device_id uuid y descartan la sobrecarga text
  // antigua (si no, PostgREST podría resolver la llamada a la text).
  const log = read("push-delivery-log-v01.sql");
  assert.match(log, /p_device_id uuid/);
  assert.match(log, /drop function if exists public\.gyste_push_try_claim_send\(uuid, text, bigint\)/);
  const up = read("push-subscribe-atomic-v01.sql");
  assert.match(up, /p_device_id uuid/);
  assert.match(up, /drop function if exists public\.gyste_push_subscribe_upsert\(uuid, text, text, text, text, boolean, int\)/);
});

test("v2.4.1 push-claim-record-v01.sql: envoltorio transaccional reclamar + registrar", () => {
  const sql = read("push-claim-record-v01.sql");
  assert.match(sql, /create or replace function public\.gyste_push_claim_record_v1/);
  assert.match(sql, /job_token uuid/);
  assert.match(sql, /returns uuid/);
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public/);
  // Dentro de la MISMA función (una sola transacción): primero reclama
  // con el RPC existente y, si devuelve UUID, inserta el registro.
  assert.match(sql, /v_notification_id := public\.gyste_push_claim_v2\(job_token\)/);
  assert.match(sql, /if v_notification_id is null then\s*\n?\s*return null/);
  assert.match(sql, /insert into public\.gyste_push_failed_deliveries/);
  assert.match(sql, /on conflict \(job\) do nothing/);
  assert.match(sql, /return v_notification_id/);
  // Permisos: solo service_role, como el resto de RPC del paquete.
  assert.match(sql, /grant execute on function public\.gyste_push_claim_record_v1\(uuid\)\s*\n?\s*to service_role/);
  assert.match(sql, /revoke execute on function public\.gyste_push_claim_record_v1\(uuid\)\s*\n?\s*from public, anon, authenticated/);
});

test("v2.4.1 push-cron-retry-v01.sql: pg_cron + pg_net con marcadores, sin secretos reales", () => {
  const sql = read("push-cron-retry-v01.sql");
  assert.match(sql, /create extension if not exists pg_cron/);
  assert.match(sql, /create extension if not exists pg_net/);
  assert.match(sql, /cron\.schedule\(/);
  assert.match(sql, /'gyste-push-retry-due'/);
  assert.match(sql, /net\.http_post\(/);
  assert.match(sql, /"action": "retry_due"/);
  assert.match(sql, /x-cron-secret/);
  // Marcadores claros para lo que ChatGPT debe rellenar; ningún secreto
  // real en el archivo.
  assert.match(sql, /<RELLENAR: SUPABASE_ANON_KEY>/);
  assert.match(sql, /<RELLENAR: PUSH_CRON_SECRET>/);
  // Re-ejecutable sin duplicar el trabajo y con instrucciones de
  // desactivación (rollback).
  assert.match(sql, /cron\.unschedule\('gyste-push-retry-due'\)/);
  assert.match(sql, /cron\.job/);
});

test("v2.4.2 push-retry-claim-v01.sql: reclamación atómica de la recuperación y escrituras con token", () => {
  const sql = read("push-retry-claim-v01.sql");
  const s = sql.replace(/\s+/g, " ").toLowerCase();
  // Columnas de reclamación, añadidas sin romper la v2.4.1/v2.5.
  assert.match(s, /alter table public\.gyste_push_failed_deliveries add column if not exists claim_token uuid/);
  assert.match(s, /add column if not exists claim_claimed_at timestamptz/);
  assert.match(s, /add column if not exists claim_expires_at timestamptz/);
  // Los dos RPC existen, SECURITY DEFINER con search_path fijo.
  assert.match(s, /create or replace function public\.gyste_push_claim_retry_v1\( p_job uuid, p_max_attempts int, p_ttl_seconds int \)/);
  assert.match(s, /create or replace function public\.gyste_push_claim_due_retries_v1\( p_limit int, p_max_attempts int, p_ttl_seconds int \)/);
  assert.equal((s.match(/security definer/g) ?? []).length >= 2, true);
  assert.equal((s.match(/set search_path = public/g) ?? []).length >= 2, true);
  // Reclamación individual: bloqueo de la fila (FOR UPDATE) para que la
  // decisión y la escritura sean una sola operación.
  assert.match(s, /for update/);
  // Reclamación en lote: SKIP LOCKED (dos procesos nunca reciben la
  // misma fila) y token generado en el servidor.
  assert.match(s, /for update skip locked/);
  assert.match(s, /claim_token = gen_random_uuid\(\)/);
  // La condición de reclamación vigente se comprueba en la propia
  // operación: token + caducidad en el futuro = NO reclamable.
  assert.match(s, /v_row\.claim_token is not null and v_row\.claim_expires_at is not null and v_row\.claim_expires_at > now\(\)/);
  assert.match(s, /claim_token is null or claim_expires_at is null or claim_expires_at <= now\(\)/);
  // El contador se incrementa DENTRO de la reclamación, no en una
  // escritura separada posterior.
  assert.match(s, /set attempt_count = attempt_count \+ 1, claim_token = v_token/);
  assert.match(s, /v_token := gen_random_uuid\(\)/);
  assert.match(s, /attempt_count = f\.attempt_count \+ 1/);
  // Intentos agotados: la misma operación pasa la fila a 'dead'.
  assert.match(s, /status = 'dead', last_error = 'max_attempts_reached'/);
  // Solo service_role puede reclamar; nadie más.
  assert.match(s, /revoke execute on function public\.gyste_push_claim_retry_v1\(uuid, int, int\) from public, anon, authenticated/);
  assert.match(s, /grant execute on function public\.gyste_push_claim_retry_v1\(uuid, int, int\) to service_role/);
  assert.match(s, /revoke execute on function public\.gyste_push_claim_due_retries_v1\(int, int, int\) from public, anon, authenticated/);
  assert.match(s, /grant execute on function public\.gyste_push_claim_due_retries_v1\(int, int, int\) to service_role/);
  // index.ts: el camino de recuperación usa los RPC y las escrituras
  // condicionadas por token, y ya no lee la fila por separado.
  const idx = read("gyste-push-v2/index.ts").replace(/\s+/g, " ").toLowerCase();
  assert.match(idx, /gyste_push_claim_retry_v1/);
  assert.match(idx, /gyste_push_claim_due_retries_v1/);
  assert.match(idx, /\.eq\("claim_token", claimtoken\)/);
  assert.match(idx, /\.gt\("claim_expires_at", new date\(\)\.toisostring\(\)\)/);
  assert.equal(idx.includes("readfaileddelivery"), false);
  assert.equal(idx.includes("retry_due_candidates"), false);
});
