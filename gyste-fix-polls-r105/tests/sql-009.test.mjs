// Pruebas del ERROR 009 (paquete gyste-fix-polls-r105).
// 1) Estructurales sobre el TEXTO de gyste-story-polls-v03.sql.
// 2) Simulación lógica en Node del fallo: el predicado de la v02
//    leía gyste_blocks como SECURITY INVOKER, y un usuario solo
//    puede ver los bloqueos que él mismo estableció (confirmado por
//    ChatGPT en Supabase). Se modela esa RLS y se demuestra que el
//    predicado antiguo dejaba ver una historia cuyo autor había
//    bloqueado al lector, y que el nuevo (delegando en can_contact,
//    evaluado en el servidor con la tabla completa) lo impide.
// No se ejecuta SQL ni se toca Supabase: la verificación real en
// Postgres es de ChatGPT.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const strip = (raw) => raw.split("\n").map((l) => {
  const i = l.indexOf("--");
  return i >= 0 ? l.slice(0, i) : l;
}).join("\n").toLowerCase();

const sql03 = strip(readFileSync(new URL("../gyste-story-polls-v03.sql", import.meta.url), "utf8"));
const sql02 = strip(readFileSync(new URL("../../gyste-fix-polls-r104/gyste-story-polls-v02.sql", import.meta.url), "utf8"));

test("009 estructural: la regla ya no lee gyste_blocks ni gyste_follows", () => {
  assert.ok(!sql03.includes("gyste_blocks"), "queda una lectura directa de gyste_blocks");
  assert.ok(!sql03.includes("gyste_follows"), "queda una lectura directa de gyste_follows");
  // Reproducción textual del fallo: la v02 SÍ los leía en su predicado.
  assert.ok(sql02.includes("from public.gyste_blocks b"), "la v02 leía bloqueos en el predicado");
  assert.ok(sql02.includes("from public.gyste_follows f"), "la v02 leía seguimientos en el predicado");
});

test("009 estructural: la regla delega en can_contact y audience_allowed del servidor", () => {
  const i = sql03.indexOf("create or replace function public.gyste_story_visible_for");
  assert.ok(i >= 0);
  const body = sql03.slice(i, sql03.indexOf("$$;", i));
  assert.ok(body.includes("gyste_private.can_contact(s.user_id)"), "falta can_contact(autor)");
  // Firmas reales verificadas por ChatGPT en Supabase (commit 5bd3fe0):
  // audience_allowed(pid uuid, owner uuid, mode text), con mode 'friends'
  // para la audiencia 'mutual' y pid = id de la historia.
  assert.ok(body.includes("gyste_private.audience_allowed(s.id, s.user_id, 'friends'::text)"), "falta audience_allowed(id, autor, 'friends')");
  assert.ok(!body.includes("audience_allowed(s.audience"), "queda la llamada supuesta de dos parámetros");
  assert.ok(body.includes("s.audience = 'members'::text"), "la audiencia members se resuelve sin audience_allowed, como en producción");
  assert.ok(body.includes("s.expires_at > now()"), "la caducidad sigue comprobándose");
  assert.ok(body.includes("s.user_id = uid"), "la autoría sigue comprobándose");
  assert.ok(body.includes("uid = auth.uid()"), "la regla queda ligada a la sesión");
});

test("009 estructural: la vista de conteos mantiene la misma puerta (la función corregida)", () => {
  const i = sql03.indexOf("create or replace view public.gyste_story_poll_counts");
  assert.ok(i >= 0);
  const view = sql03.slice(i, sql03.indexOf(";", i));
  assert.ok(view.includes("gyste_story_visible_for(s, auth.uid())"));
  assert.ok(!view.includes("user_id"), "la vista no debe exponer user_id");
});

test("009 estructural: las firmas verificadas por ChatGPT quedan documentadas en el propio SQL", () => {
  const raw = readFileSync(new URL("../gyste-story-polls-v03.sql", import.meta.url), "utf8");
  assert.ok(raw.includes("can_contact(other_id uuid)"), "debe documentar la firma real de can_contact");
  assert.ok(raw.includes("audience_allowed(pid uuid, owner uuid, mode text)"), "debe documentar la firma real de audience_allowed (tres parámetros)");
  assert.ok(raw.includes("5bd3fe0"), "debe citar el commit de la corrección de ChatGPT");
  assert.ok(!raw.includes("SUPOSICIÓN A CONFIRMAR"), "la suposición original quedó sustituida por la corrección verificada");
});

// ---------- Simulación del fallo y de la corrección ----------
// Hecho confirmado por ChatGPT: con la RLS viva, un usuario solo
// puede consultar los bloqueos donde blocker_id = él mismo.
const blocksVisibleTo = (blocks, viewer) => blocks.filter(([blocker]) => blocker === viewer);
const pairBlocked = (pairs, a, b) => pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
const followsBothWays = (follows, a, b) =>
  follows.some(([f, d]) => f === a && d === b) && follows.some(([f, d]) => f === b && d === a);

// Predicado de la v02 (réplica fiel de su lógica): audiencia propia
// + bloqueos leídos SOLO entre los visibles para el lector.
function oldVisibleFor(story, viewer, db) {
  if (story.expired) return false;
  const audienceOk = story.author === viewer || story.audience === "members" ||
    (story.audience === "mutual" && followsBothWays(db.follows, story.author, viewer));
  if (!audienceOk) return false;
  return !pairBlocked(blocksVisibleTo(db.blocks, viewer), story.author, viewer);
}

// Funciones del servidor (modelo): ven la tabla completa.
// can_contact(autor) evaluado para el lector: sin bloqueo en
// ninguna dirección. Para el propio autor (lector = autor) no
// puede existir bloqueo consigo mismo: devuelve true.
const canContact = (author, viewer, db) => !pairBlocked(db.blocks, author, viewer);
// audience_allowed(id, autor, 'friends') para la audiencia
// 'mutual': admite solo si hay seguimiento mutuo (modelo).
const audienceAllowedFriends = (story, viewer, db) => followsBothWays(db.follows, story.author, viewer);

// Predicado FINAL (corrección de ChatGPT, commit 5bd3fe0, que
// replica stories_visible): caducidad + can_contact exigido en
// TODOS los casos (también al autor) + autoría / 'members'
// literal / 'mutual' vía audience_allowed(..., 'friends').
function newVisibleFor(story, viewer, db) {
  if (story.expired) return false;
  if (!canContact(story.author, viewer, db)) return false;
  return story.author === viewer || story.audience === "members" ||
    (story.audience === "mutual" && audienceAllowedFriends(story, viewer, db));
}

const A = "autor", B = "lector";
const base = { blocks: [], follows: [] };

test("009 simulación: REPRODUCE el fallo — el autor bloqueó al lector y la v02 lo dejaba ver", () => {
  const db = { blocks: [[A, B]], follows: [] }; // el AUTOR bloqueó al lector
  const story = { author: A, audience: "members", expired: false };
  assert.equal(oldVisibleFor(story, B, db), true, "la v02 (invoker) no ve el bloqueo del autor: deja ver");
  assert.equal(newVisibleFor(story, B, db), false, "la v03 (can_contact en el servidor) lo impide");
});

test("009 simulación: el lector bloqueó al autor — ambas versiones lo impiden", () => {
  const db = { blocks: [[B, A]], follows: [] };
  const story = { author: A, audience: "members", expired: false };
  assert.equal(oldVisibleFor(story, B, db), false);
  assert.equal(newVisibleFor(story, B, db), false);
});

test("009 simulación: sin bloqueos, el resto de la regla no cambia", () => {
  const members = { author: A, audience: "members", expired: false };
  assert.equal(oldVisibleFor(members, B, base), true);
  assert.equal(newVisibleFor(members, B, base), true);
  const mutualOk = { author: A, audience: "mutual", expired: false };
  const dbMutual = { blocks: [], follows: [[A, B], [B, A]] };
  assert.equal(oldVisibleFor(mutualOk, B, dbMutual), true);
  assert.equal(newVisibleFor(mutualOk, B, dbMutual), true);
  const dbOneWay = { blocks: [], follows: [[B, A]] };
  assert.equal(oldVisibleFor(mutualOk, B, dbOneWay), false);
  assert.equal(newVisibleFor(mutualOk, B, dbOneWay), false);
  const onlyMe = { author: A, audience: "only_me", expired: false };
  assert.equal(oldVisibleFor(onlyMe, B, base), false);
  assert.equal(newVisibleFor(onlyMe, B, base), false);
  const expired = { author: A, audience: "members", expired: true };
  assert.equal(oldVisibleFor(expired, B, base), false);
  assert.equal(newVisibleFor(expired, B, base), false);
  assert.equal(oldVisibleFor(members, A, base), true, "el autor siempre ve la suya");
  assert.equal(newVisibleFor(members, A, base), true);
});
