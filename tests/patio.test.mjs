// r183 · El Patio: funciones puras y conexión con index.html.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../gyste-patio-v01.mjs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sql = readFileSync(new URL("../supabase/propuestas/20261220_grupo_familiar.sql", import.meta.url), "utf8");
const mod = readFileSync(new URL("../gyste-patio-v01.mjs", import.meta.url), "utf8");

function mem() { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; }

test("código: solo 10 letras/dígitos del alfabeto seguro", () => {
  assert.equal(P.normalizeCode(" ABCdefgh23 "), "abcdefgh23");
  for (const bad of ["", "abc", "abcdefgh10", "abcdefghijk", "abcdefgh2'", null, undefined, "<script>xx"]) assert.equal(P.normalizeCode(bad), null, String(bad));
});

test("enlace ?familia= se guarda, se quita de la barra y caduca a los 14 días", () => {
  const s = mem(); let replaced = null;
  const code = P.captureFromUrl(s, { href: "https://gyste2025.vercel.app/?familia=abcdefgh23&x=1" }, { replaceState: (a, b, u) => { replaced = u; } });
  assert.equal(code, "abcdefgh23");
  assert.equal(replaced, "https://gyste2025.vercel.app/?x=1");
  assert.equal(P.pendingCode(s), "abcdefgh23");
  assert.equal(P.pendingCode(s, Date.now() + 15 * 864e5), null);
  assert.equal(s.getItem(P.PENDING_KEY), null);
});

test("ROMPER: un enlace manipulado no se guarda", () => {
  const s = mem();
  assert.equal(P.captureFromUrl(s, { href: "https://x.test/?familia=%3Cimg%20src=x%3E" }, null), null);
  assert.equal(s.getItem(P.PENDING_KEY), null);
  s.setItem(P.PENDING_KEY, "{roto");
  assert.equal(P.pendingCode(s), null);
});

test("invitación universal, sin países fijos", () => {
  const link = P.inviteLink("abcdefgh23", "https://gyste-app.vercel.app");
  assert.equal(link, "https://gyste-app.vercel.app/?familia=abcdefgh23");
  assert.equal(P.inviteLink("abcdefgh23", "http://evil.test"), "https://gyste2025.vercel.app/?familia=abcdefgh23");
  const t = P.inviteText({ name: "Los García", emoji: "🌳" }, link);
  assert.match(t, /Los García/); assert.match(t, /estemos donde estemos/); assert.ok(t.endsWith(link));
  assert.ok(!/cuba|españa|🇨🇺|🇪🇸/i.test(mod), "el módulo no debe fijar países concretos");
});

test("mensajes claros para cada error del servidor", () => {
  assert.match(P.errorText({ message: "GYSTE_FAMILIA_NO_EXISTE: x" }), /enlace nuevo/);
  assert.match(P.errorText({ message: "GYSTE_FAMILIA_LLENA" }), /30/);
  assert.match(P.errorText({ message: "GYSTE_FAMILIA_LIMITE: puedes crear como máximo 3 grupos" }), /3 Patios/);
  assert.match(P.errorText({ message: "GYSTE_FAMILIA_LIMITE: ya estás en 10 grupos" }), /10 Patios/);
  assert.match(P.errorText({ code: "PGRST202", message: "Could not find the function" }), /muy pronto/);
  assert.ok(P.missingBackend({ code: "42P01" }));
  assert.ok(!P.missingBackend({ code: "42501" }));
});

test("index.html: ruta, menú, acceso rápido, invitación y versión", () => {
  assert.match(html, /if\(tab==="patio"\)return patioView\(\);/);
  assert.match(html, /data-tab="patio"><span aria-hidden="true">🏡<\/span><span>El Patio · familia/);
  assert.match(html, /class="shortcut" data-tab="patio"/);
  assert.match(html, /gyste-patio-v01\.mjs\?v=r183/);
  assert.match(html, /id="gyste-patio-invite"/);
  assert.match(html, /m\?\.offerJoin\(\{db,code,active/);
  assert.match(html, /name="gyste-build" content="2026-12-20-r183-el-patio"/);
  // la captura del enlace valida el mismo formato que el servidor
  assert.match(html, /\/\^\[a-z2-9\]\{10\}\$\/\.test\(c\)/);
  assert.match(sql, /invite_code ~ '\^\[a-z2-9\]\{10\}\$'|\^\[a-z2-9\]\{10\}\$/);
});

test("el módulo no usa innerHTML con datos de personas", () => {
  assert.ok(!/innerHTML/.test(mod));
  assert.match(mod, /audience: "selected"/);
  assert.match(mod, /gyste_publish_with_audience_v1/);
});

test("SQL r183 v2: ninguna orden de borrar (ni DROP, ni TRUNCATE, ni DELETE)", () => {
  assert.ok(!/\bdrop\b|\btruncate\b|\bdelete\s+from\b/i.test(sql));
  const down = readFileSync(new URL("../supabase/propuestas/20261220_grupo_familiar.down.sql", import.meta.url), "utf8");
  assert.ok(!/\bdrop\b|\btruncate\b|\bdelete\s+from\b/i.test(down), "el apagado tampoco borra nada");
  assert.match(down, /revoke execute on function public\.gyste_family_create\(text, text, text\)/);
  assert.match(sql, /left_at = now\(\), left_reason = 'removed'/);
  assert.match(sql, /set closed_at = now\(\)/);
});

test("todas las familias cuentan: tipos de familia", () => {
  assert.deepEqual(P.KINDS.map(k => k[0]), ["familia", "sangre", "adoptiva", "elegida"]);
  assert.equal(P.kindLabel("elegida"), "⭐ La que elegimos");
  assert.equal(P.kindLabel("familia"), "");
  assert.equal(P.kindLabel("<script>"), "");
  assert.match(sql, /kind in \('familia', 'sangre', 'adoptiva', 'elegida'\)/);
});
