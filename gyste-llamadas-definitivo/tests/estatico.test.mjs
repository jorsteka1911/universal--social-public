// ════════════════════════════════════════════════════════════════════
// GYSTE — Comprobaciones estructurales (REALES, sobre los archivos
// entregados) de la Misión Definitiva de Llamadas (r107): la
// migración SQL, su restauración, el parche de cliente y los
// módulos. No ejecutan SQL ni la app: verifican que lo entregado
// contiene (y no contiene) exactamente lo que el diseño declara.
// ════════════════════════════════════════════════════════════════════
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

const sql = read("gyste-call-invites-definitivo-v02.sql");
const rollback = read("gyste-call-invites-definitivo-v02-rollback.sql");
const patch = read("gyste-llamadas-definitivo.patch");
const v02 = read("gyste-calls-v02.mjs");
const reconnect = read("gyste-call-reconnect-v01.mjs");

test("SQL v02: creación solo por RPC con can_contact real y bloqueo bilateral", () => {
  assert.match(sql, /gyste_private\.can_contact\(p_recipient_id\)/);
  assert.match(sql, /blocker_id = v_uid and blocked_id = p_recipient_id/);
  assert.match(sql, /blocker_id = p_recipient_id and blocked_id = v_uid/);
  assert.equal((sql.match(/security definer/g) || []).length, 4);
  for (const fn of [
    "gyste_call_invite_create",
    "gyste_call_invite_accept",
    "gyste_call_invite_reject",
    "gyste_call_invite_cancel",
  ]) {
    assert.match(sql, new RegExp("create or replace function public\\." + fn));
    assert.match(sql, new RegExp("grant execute on function public\\." + fn));
  }
  // Caducidad sellada por el servidor, 45 s (INVITE_TTL_MS).
  assert.match(sql, /now\(\) \+ interval '45 seconds'/);
});

test("SQL v02: SELECT de ambas partes y NINGUNA escritura directa del cliente", () => {
  assert.match(
    sql,
    /create policy gyste_call_invites_select[\s\S]*?using \(recipient_id = auth\.uid\(\) or caller_id = auth\.uid\(\)\)/,
  );
  assert.doesNotMatch(sql, /create policy gyste_call_invites_insert/);
  assert.doesNotMatch(sql, /create policy gyste_call_invites_update/);
  assert.match(sql, /revoke insert, update, delete on public\.gyste_call_invites from anon, authenticated/);
  // Anti-duplicados: índice único parcial sobre pendientes.
  assert.match(sql, /create unique index if not exists gyste_call_invites_one_live_per_pair[\s\S]*?where status = 'pending'/);
});

test("SQL v02: el CHECK de kinds admite 'call' y la precondición can_contact va primero", () => {
  assert.match(sql, /''follow'',''comment'',''like'',''message'',''call''/);
  const idxPre = sql.indexOf("can_contact");
  const idxCheck = sql.indexOf("Ampliar la restricción de kinds");
  assert.ok(idxPre > -1 && idxCheck > idxPre, "la precondición precede a los cambios");
});

test("Rollback: retira RPC e índice y restaura el estado v01 sin tocar el push", () => {
  for (const fn of [
    "gyste_call_invite_create",
    "gyste_call_invite_accept",
    "gyste_call_invite_reject",
    "gyste_call_invite_cancel",
  ]) {
    assert.match(rollback, new RegExp("drop function if exists public\\." + fn));
  }
  assert.match(rollback, /drop index if exists public\.gyste_call_invites_one_live_per_pair/);
  // Restaura la SELECT v01 (solo destinatario) y las políticas de escritura v01.
  assert.match(rollback, /create policy gyste_call_invites_select[\s\S]*?using \(recipient_id = auth\.uid\(\)\)/);
  assert.match(rollback, /create policy gyste_call_invites_insert/);
  // No ejecuta DDL contra lo instalado por ChatGPT (solo lo nombra
  // en la cabecera como "no se toca").
  assert.doesNotMatch(rollback, /(drop|alter)\s+(table|function|index)[^;]*gyste_push/i);
  assert.doesNotMatch(rollback, /(drop|alter)\s+(table|function)[^;]*gyste_blocks/i);
});

test("Parche de cliente: todo el ciclo de invitaciones va por RPC", () => {
  for (const fn of [
    "gyste_call_invite_create",
    "gyste_call_invite_accept",
    "gyste_call_invite_reject",
    "gyste_call_invite_cancel",
  ]) {
    assert.match(patch, new RegExp(fn));
  }
  // No queda ninguna escritura directa del cliente.
  assert.doesNotMatch(patch, /gyste_notifications"\)\.insert/);
  assert.doesNotMatch(patch, /gyste_call_invites"\)\.insert/);
  assert.doesNotMatch(patch, /gyste_call_invites"\)\.update/);
  // Meta de la entrega y eventos de ciclo de vida.
  assert.match(patch, /2026-12-09-r107-calls-definitive/);
  for (const ev of [
    "gyste-call-start",
    "gyste-call-accepted",
    "gyste-call-rejected",
    "gyste-call-end",
  ]) {
    assert.match(patch, new RegExp(ev));
  }
});

test("Motor v02 definitivo: eventos, invitación externa y lo de r106 intacto", () => {
  for (const ev of [
    "gyste-call-start",
    "gyste-call-accepted",
    "gyste-call-rejected",
    "gyste-call-end",
  ]) {
    assert.match(v02, new RegExp('"' + ev + '"'));
  }
  assert.match(v02, /externalInviteDecision/);
  assert.match(v02, /const ext=opts\?\.externalInvite/);
  // r106 se conserva: watchdog, rondas, bloqueo de cámara, vigilancia
  // de bloqueos y el tema individual desactivado explícitamente.
  assert.match(v02, /armWatchdog/);
  assert.match(v02, /answerDecision/);
  assert.match(v02, /flipLock\.tryBegin\(\)/);
  assert.match(v02, /checkBlockedLegs/);
  assert.match(v02, /INVITE_NOTICES_ENABLED=false/);
  // La caducidad externa se adopta como c.exp (sin 45 s nuevos).
  assert.match(v02, /c\.exp=ext\.expiresAt/);
});

test("Módulo de reconexión definitivo: externalInviteDecision exportada y lo de r106 intacto", () => {
  assert.match(reconnect, /export function externalInviteDecision/);
  assert.match(reconnect, /export function answerDecision/);
  assert.match(reconnect, /export function planWatchdog/);
  assert.match(reconnect, /export const INVITE_TTL_MS = 45000/);
});

test("El módulo de vigilancia de bloqueos es idéntico al entregado en r106/r102", () => {
  const audit = readFileSync(
    join(root, "..", "gyste-audit-chatgpt-r105", "gyste-call-blockwatch-v01.mjs"),
    "utf8",
  );
  assert.equal(read("gyste-call-blockwatch-v01.mjs"), audit);
});
