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
  assert.match(P.errorText({ message: "GYSTE_FAMILIA_LIMITE: esa persona ya tiene 3 grupos" }), /Esa persona ya tiene 3 Patios/);
  assert.match(P.errorText(new Error("GYSTE_FAMILIA_LIMITE")), /10 Patios/);
  assert.match(P.errorText({ code: "PGRST202", message: "Could not find the function" }), /muy pronto/);
  assert.match(P.errorText({ code: "42501", message: "permission denied for function gyste_family_join" }), /muy pronto/, "[C10] apagado");
  assert.match(P.errorText({ message: "GYSTE_CUENTA_NO_ACTIVA: x" }), /desactivada/, "[C1]");
  assert.match(P.errorText({ message: "GYSTE_FAMILIA_DEMASIADOS: x" }), /demasiados/, "[C9]");
  assert.ok(P.missingBackend({ code: "42P01" }));
  assert.ok(!P.missingBackend({ code: "42501" }));
});

test("index.html: ruta, menú, acceso rápido, invitación y versión", () => {
  assert.match(html, /if\(tab==="patio"\)return patioView\(\);/);
  assert.match(html, /data-tab="patio"><span aria-hidden="true">🏡<\/span><span>El Patio · familia/);
  assert.match(html, /class="shortcut" data-tab="patio"/);
  assert.match(html, /gyste-patio-v01\.mjs\?v=r234/);
  assert.match(html, /id="gyste-patio-invite"/);
  assert.match(html, /m\?\.offerJoin\(\{db,code,active/);
  assert.match(html, /name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[0-9]{3}-[a-z0-9-]+"/);
  // la captura del enlace valida el mismo formato que el servidor
  assert.match(html, /\/\^\[a-z2-9\]\{10\}\$\/\.test\(c\)/);
  assert.match(sql, /invite_code ~ '\^\[a-z2-9\]\{10\}\$'|\^\[a-z2-9\]\{10\}\$/);
});

test("el módulo no usa innerHTML con datos de personas", () => {
  assert.ok(!/innerHTML/.test(mod));
  assert.match(mod, /audience: "selected"/);
  assert.match(mod, /gyste_family_publish/);
  assert.match(sql, /gyste_publish_with_audience_v1\(p_post, v_members\)/);
});

test("SQL r183 v3: ninguna orden de borrar (ni DROP, ni TRUNCATE, ni DELETE)", () => {
  assert.ok(!/\bdrop\b|\btruncate\b|\bdelete\s+from\b/i.test(sql));
  const down = readFileSync(new URL("../supabase/propuestas/20261220_grupo_familiar.down.sql", import.meta.url), "utf8");
  assert.ok(!/\bdrop\b|\btruncate\b|\bdelete\s+from\b/i.test(down), "el apagado tampoco borra nada");
  assert.match(down, /public\.gyste_family_create\(text, text, text, boolean\)/);
  assert.match(down, /revoke execute on function gyste_private\.family_member_v1\(uuid\) from authenticated/);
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

test("v3: correcciones de la revisión presentes en el SQL", () => {
  assert.ok(!/exception\s+when\s+others/i.test(sql), "[C7] sin capturas genéricas de errores");
  assert.match(sql, /pg_advisory_xact_lock/, "[C6] candado por persona");
  assert.match(sql, /for update/i, "[C6] bloqueo de la fila del Patio");
  assert.match(sql, /family_guard_v1\(\)/, "[C1] protección r181");
  assert.match(sql, /char_length\(alphabet\) <> 32/, "[C8] alfabeto comprobado");
  assert.match(sql, /invite_expires_at/, "[C9] caducidad");
  assert.match(sql, /family_rate_v1\('j:'/, "[C9] límite de intentos");
  assert.match(sql, /owner_id uuid references auth\.users\(id\) on delete set null/, "[C4/v4-C] dueño: se vacía solo en Patios cerrados");
  assert.match(sql, /check \(closed_at is not null or owner_id is not null\)/, "[v4-C] un Patio abierto siempre tiene dueño");
  assert.match(sql, /p_follow boolean default false/, "[C3] seguimientos no aceptados por defecto al unirse");
});

test("v4: correcciones de la revisión de v3 presentes en el SQL", () => {
  const fn = name => { const i = sql.indexOf("create function public." + name + "("); assert.ok(i > 0, name); return sql.slice(i, sql.indexOf("end $$;", i)); };
  const join = fn("gyste_family_join");
  const afterRate = join.slice(join.indexOf("family_rate_v1"));
  assert.ok(!/raise exception/.test(afterRate), "[v4-A] unirse no lanza errores: el intento queda contado");
  for (const e of ["NO_EXISTE", "NO_DISPONIBLE", "LLENA", "LIMITE", "DEMASIADOS"]) assert.match(join, new RegExp("'ok', false, 'error', 'GYSTE_FAMILIA_" + e + "'"), e);
  for (const f of ["gyste_family_publish", "gyste_family_set_follow", "gyste_family_join", "gyste_family_leave", "gyste_family_remove", "gyste_family_transfer"]) {
    assert.match(fn(f), /for update/, "[v4-B] " + f + " cierra la fila del Patio");
  }
  const pub = fn("gyste_family_publish");
  assert.ok(pub.indexOf("for update") < pub.indexOf("array_agg"), "[v4-B] cierra antes de calcular la audiencia");
  assert.match(sql, /p_kind text default 'familia', p_follow boolean default false\)/, "[v4-D] crear: seguimientos desactivados por defecto");
  assert.ok(!/(p_follow|follow_family)[^,;)]*default true/.test(sql), "[v4-D] ningún consentimiento activado por defecto");
  const tr = fn("gyste_family_transfer");
  assert.match(tr, /'gyste_family_user:' \|\| p_new_owner/, "[v4-E] candado de quien recibe");
  assert.match(tr, /owner_id = p_new_owner and closed_at is null\) >= 3/, "[v4-E] límite de 3 de quien recibe");
  assert.ok(tr.indexOf("pg_advisory_xact_lock") < tr.indexOf("for update"), "[v4-E] mismo orden de candados que unirse (persona → Patio)");
});

test("v4: la pantalla — crear sin seguimientos marcados y fallos de unirse como respuesta", () => {
  const src = readFileSync(new URL("../gyste-patio-v01.mjs", import.meta.url), "utf8");
  assert.ok(!/gp-create-follow" : null, checked: true/.test(src), "crear: casilla sin marcar");
  assert.match(src, /data && data\.ok === false/, "unirse: lee {ok:false}");
});

test("v5: invitación de dueña desactivada y lectura con cuenta desactivada", () => {
  const i = sql.indexOf("create function public.gyste_family_join("); const join = sql.slice(i, sql.indexOf("end $$;", i));
  assert.match(join, /or not gyste_private\.account_visible_v1\(g\.owner_id\) then\s+return jsonb_build_object\('ok', false, 'error', 'GYSTE_FAMILIA_NO_EXISTE'\)/, "[v5-F]");
  assert.match(sql, /create policy gyste_family_posts_guard on public\.posts as restrictive for select to authenticated\s+using \(gyste_private\.family_post_ok_v1\(id, user_id\)\)/, "[v5-G] regla restrictiva");
  const f = sql.slice(sql.indexOf("create function gyste_private.family_post_ok_v1"), sql.indexOf("$$;", sql.indexOf("create function gyste_private.family_post_ok_v1")));
  assert.match(f, /security definer/); assert.match(f, /account_visible_v1\(auth\.uid\(\)\)/); assert.match(f, /g\.closed_at is null/);
  assert.match(sql, /grant execute on function gyste_private\.family_post_ok_v1\(uuid, uuid\) to authenticated/);
  const down = readFileSync(new URL("../supabase/propuestas/20261220_grupo_familiar.down.sql", import.meta.url), "utf8");
  assert.ok(!/revoke[^;]*family_post_ok_v1/.test(down), "el apagado NO quita el permiso de la regla de posts");
  assert.match(down, /not has_function_privilege\('authenticated', 'gyste_private\.family_post_ok_v1\(uuid, uuid\)', 'execute'\)/);
});

test("r234: fotos y vídeos solo para la familia, sin borrar nada ajeno", () => {
  const src = readFileSync(new URL("../gyste-patio-v01.mjs", import.meta.url), "utf8");
  assert.equal((src.match(/\{ db, me, media, group, live,/g) || []).length, 2, "la pantalla del grupo recibe media");
  assert.match(src, /render\(\{ db, me, host, media, active,/, "al repintar se conserva media");
  assert.ok(!/getPublicUrl|from\([^)]*\)\.delete\(/.test(src), "ni enlaces públicos ni borrado de filas");
  const i = html.indexOf("function gystePatioMedia(uid){"), block = html.slice(i, html.indexOf("async function patioView(){", i));
  assert.ok(i > 0);
  assert.match(block, /uploadGysteMedia\(uid,PRIVATE_BUCKET,/, "siempre a la carpeta privada");
  assert.ok(!/getPublicUrl|from\(BUCKET\)/.test(block));
  assert.match(block, /path:\(id,f\)=>uid\+"\/"\+id\+"-"/, "ruta que exige la regla de lectura del servidor");
  assert.match(block, /paths\.filter\(p=>p\.startsWith\(uid\+"\/"\)\)/, "solo puede retirar archivos propios");
  const build = JSON.parse(readFileSync(new URL("../version.json", import.meta.url), "utf8")).build;
  assert.ok(html.includes(`content="${build}"`), "version.json e index.html llevan la misma versión");
});
