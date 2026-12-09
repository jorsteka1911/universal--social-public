// Pruebas estructurales de gyste-story-polls-v02.sql (paquete r104).
// No ejecutan SQL ni tocan Supabase: comprueban el TEXTO de la
// migración (políticas, restricciones, vista, RPC) igual que los
// paquetes anteriores comprobaban sus SQL. La verificación real en
// Postgres es de ChatGPT (protocolo de INSTRUCCIONES_CHATGPT.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const raw = readFileSync(new URL("../gyste-story-polls-v02.sql", import.meta.url), "utf8");
// Sin comentarios de línea, para que las menciones históricas a la
// v01 ("USING(true)") no contaminen las comprobaciones.
const sql = raw.split("\n").map((l) => {
  const i = l.indexOf("--");
  return i >= 0 ? l.slice(0, i) : l;
}).join("\n").toLowerCase();

test("ninguna política permisiva: sin using(true) ni with check (true)", () => {
  assert.ok(!sql.includes("using (true)"), "queda un USING(true)");
  assert.ok(!sql.includes("with check (true)"), "queda un WITH CHECK (true)");
  assert.ok(!sql.includes("using(true)"), "queda un USING(true) sin espacios");
});

test("se eliminan las 5 políticas de la v01 (incluidas las permisivas)", () => {
  for (const name of [
    "gyste_story_polls_read",
    "gyste_story_poll_votes_read",
    "gyste_story_polls_create_own",
    "gyste_story_poll_votes_own",
    "gyste_story_poll_votes_update_own",
  ]) {
    assert.ok(sql.includes(`drop policy if exists "${name}"`), `falta drop de ${name}`);
  }
});

test("FK con cascada: encuestas -> historias y votos -> encuestas", () => {
  assert.ok(sql.includes("references public.gyste_stories(id) on delete cascade"));
  assert.ok(sql.includes("references public.gyste_story_polls(id) on delete cascade"));
});

test("una sola encuesta por historia: UNIQUE(story_id)", () => {
  assert.ok(sql.includes("unique (story_id)"));
});

test("validación en servidor: CHECK de pregunta y de opciones", () => {
  assert.ok(sql.includes("char_length(question) between 1 and 300"));
  assert.ok(sql.includes("jsonb_array_length(options) between 2 and 4"));
  assert.ok(sql.includes("gyste_story_polls_validate"));
});

test("las políticas de lectura/voto exigen historia visible", () => {
  const uses = sql.split("gyste_story_visible(").length - 1;
  assert.ok(uses >= 4, `gyste_story_visible( aparece ${uses} veces (<4)`);
  assert.ok(sql.includes("create policy \"gyste_story_polls_select_visible\""));
  assert.ok(sql.includes("expires_at > now()"), "la caducidad debe estar en la regla");
  assert.ok(sql.includes("gyste_blocks"), "la regla debe mirar bloqueos bilaterales");
  assert.ok(sql.includes("gyste_follows"), "la audiencia mutual debe mirar seguimientos");
});

test("crear encuesta: solo el autor sobre su propia historia", () => {
  assert.ok(sql.includes("create policy \"gyste_story_polls_insert_own_story\""));
  assert.ok(sql.includes("s.user_id = auth.uid()"));
  assert.ok(sql.includes("created_by = auth.uid()"));
});

test("votos: lectura solo del propio voto (identidades protegidas)", () => {
  const i = sql.indexOf("create policy \"gyste_story_poll_votes_select_own\"");
  assert.ok(i >= 0);
  const block = sql.slice(i, i + 200);
  assert.ok(block.includes("using (user_id = auth.uid())"));
});

test("votos: option_index dentro del rango en INSERT y UPDATE, e inmutabilidad", () => {
  const ranges = sql.split("option_index < jsonb_array_length(p.options)").length - 1;
  assert.ok(ranges >= 2, `rango de opción en políticas: ${ranges} (<2)`);
  assert.ok(sql.includes("new.poll_id <> old.poll_id"), "falta el guard de inmutabilidad");
  assert.ok(sql.includes("new.user_id <> old.user_id"), "falta el guard de inmutabilidad");
  assert.ok(sql.includes("gyste_story_poll_votes_guard"));
});

test("vista de conteos agregada: sin user_id y con la misma visibilidad", () => {
  const i = sql.indexOf("create or replace view public.gyste_story_poll_counts");
  assert.ok(i >= 0);
  const view = sql.slice(i, sql.indexOf(";", i));
  assert.ok(!view.includes("user_id"), "la vista no debe exponer user_id");
  assert.ok(view.includes("gyste_story_visible_for(s, auth.uid())"));
  assert.ok(view.includes("count(*)"));
  assert.ok(sql.includes("grant select on public.gyste_story_poll_counts to authenticated"));
  assert.ok(sql.includes("revoke all on public.gyste_story_poll_counts from public, anon"));
});

test("RPC de publicación conjunta: invoker, atómico e idempotente", () => {
  assert.ok(sql.includes("create or replace function public.gyste_publish_story_with_poll("));
  assert.ok(sql.includes("security invoker"));
  assert.ok(sql.includes("on conflict (story_id) do nothing"));
  assert.ok(sql.includes("grant execute on function public.gyste_publish_story_with_poll"));
});

test("sin políticas para anon/public: todo es 'to authenticated'", () => {
  const policies = sql.match(/create policy[^;]+/g) || [];
  assert.ok(policies.length === 5, `se esperaban 5 políticas, hay ${policies.length}`);
  for (const p of policies) assert.ok(p.includes("to authenticated"), p.slice(0, 80));
});
