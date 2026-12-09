// Pruebas de compatibilidad r106 — corrección de firmas de ChatGPT
// (commit 5bd3fe0, rama chatgpt/polls-real-authorization-20261209)
// frente al paquete r105 de Muse.
//
// 1) Estructurales sobre el TEXTO del SQL v03 ya alineado: la
//    llamada real de tres parámetros está presente, la supuesta
//    de dos ha desaparecido, y can_contact/audience_allowed solo
//    se invocan dentro de gyste_story_visible_for (único punto de
//    adaptación: ni las políticas, ni la vista, ni el RPC llaman
//    a esas funciones directamente).
// 2) Modelo en Node del predicado FINAL de ChatGPT (réplica de
//    stories_visible) frente al predicado SUPUESTO de la v03
//    original, sobre la matriz de privacidad completa. No se
//    ejecuta SQL ni código del repositorio: es un modelo propio,
//    como en los paquetes anteriores. La verificación real en
//    Postgres/Android es el protocolo en vivo de este paquete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const strip = (raw) => raw.split("\n").map((l) => {
  const i = l.indexOf("--");
  return i >= 0 ? l.slice(0, i) : l;
}).join("\n").toLowerCase();

const sql03 = strip(readFileSync(new URL("../../gyste-fix-polls-r105/gyste-story-polls-v03.sql", import.meta.url), "utf8"));

test("r106 estructural: la llamada real de tres parámetros está y la supuesta de dos no", () => {
  assert.ok(sql03.includes("gyste_private.audience_allowed(s.id, s.user_id, 'friends'::text)"),
    "falta la llamada real audience_allowed(id, autor, 'friends')");
  assert.ok(!sql03.includes("audience_allowed(s.audience"),
    "sobrevive la llamada supuesta de dos parámetros");
});

test("r106 estructural: can_contact/audience_allowed solo se invocan en el punto de adaptación", () => {
  const count = (needle) => sql03.split(needle).length - 1;
  assert.equal(count("gyste_private.can_contact("), 1, "can_contact debe invocarse una sola vez (en gyste_story_visible_for)");
  assert.equal(count("gyste_private.audience_allowed("), 1, "audience_allowed debe invocarse una sola vez (en gyste_story_visible_for)");
  const i = sql03.indexOf("create or replace function public.gyste_story_visible_for");
  const j = sql03.indexOf("$$;", i);
  assert.ok(sql03.indexOf("gyste_private.can_contact(", i) < j, "can_contact fuera de la función");
  assert.ok(sql03.indexOf("gyste_private.audience_allowed(", i) < j, "audience_allowed fuera de la función");
});

test("r106 estructural: can_contact precede a la autoría (puerta para todos, también el autor)", () => {
  const i = sql03.indexOf("create or replace function public.gyste_story_visible_for");
  const body = sql03.slice(i, sql03.indexOf("$$;", i));
  assert.ok(body.indexOf("gyste_private.can_contact(s.user_id)") < body.indexOf("s.user_id = uid"),
    "en el predicado de ChatGPT can_contact se exige antes del grupo de audiencia");
});

// ---------- Modelo del predicado final frente al supuesto ----------
const pairBlocked = (pairs, a, b) => pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
const followsBothWays = (follows, a, b) =>
  follows.some(([f, d]) => f === a && d === b) && follows.some(([f, d]) => f === b && d === a);

// can_contact del servidor (modelo): sin bloqueo en ninguna
// dirección. selfCanContact parametriza el caso can_contact(autor)
// cuando el lector es el propio autor (en producción no se puede
// bloquear uno a sí mismo; el protocolo en vivo lo confirma).
const mkCanContact = (selfValue) => (author, viewer, db) =>
  author === viewer ? selfValue : !pairBlocked(db.blocks, author, viewer);

// Predicado FINAL (ChatGPT 5bd3fe0): caducidad + can_contact para
// todos + (autor | members literal | mutual vía 'friends').
const finalVisibleFor = (canContact) => (story, viewer, db) => {
  if (story.expired) return false;
  if (!canContact(story.author, viewer, db)) return false;
  return story.author === viewer || story.audience === "members" ||
    (story.audience === "mutual" && followsBothWays(db.follows, story.author, viewer));
};

// Predicado SUPUESTO (v03 original de Muse): el autor pasaba
// siempre; can_contact solo se exigía a los demás, combinado con
// una audience_allowed(text, autor) de semántica desconocida —
// aquí modelada con su lectura más natural (members: cualquier
// miembro; mutual: seguimiento mutuo; resto: solo el autor).
const assumedVisibleFor = (canContact) => (story, viewer, db) => {
  if (story.expired) return false;
  if (story.author === viewer) return true;
  if (!canContact(story.author, viewer, db)) return false;
  return story.audience === "members" ||
    (story.audience === "mutual" && followsBothWays(db.follows, story.author, viewer));
};

const A = "autor", B = "seguidor", C = "mutuo", D = "tercero";
const story = (audience, expired = false) => ({ author: A, audience, expired });
const db = (blocks = [], follows = []) => ({ blocks, follows });
const mutualDb = db([], [[A, C], [C, A]]);
const oneWayDb = db([], [[B, A]]); // B sigue a A, A no sigue a B

test("r106 modelo: matriz de privacidad del predicado FINAL (stories_visible)", () => {
  const vis = finalVisibleFor(mkCanContact(true));
  // members: autor, seguidor, mutuo y tercero sin bloqueo → visible
  for (const v of [A, B, C, D]) assert.equal(vis(story("members"), v, db()), true, `members/${v}`);
  // mutual: solo el mutuo (y el autor); seguidor unilateral y tercero → no
  assert.equal(vis(story("mutual"), A, mutualDb), true);
  assert.equal(vis(story("mutual"), C, mutualDb), true);
  assert.equal(vis(story("mutual"), B, oneWayDb), false, "mutual con seguimiento unilateral no basta");
  assert.equal(vis(story("mutual"), D, db()), false);
  // only_me y valores desconocidos: fail closed para todos menos el autor
  assert.equal(vis(story("only_me"), A, db()), true);
  assert.equal(vis(story("only_me"), B, db()), false);
  assert.equal(vis(story("desconocida"), D, db()), false);
  // bloqueos bilaterales: cualquiera de las dos direcciones cierra todo
  assert.equal(vis(story("members"), D, db([[A, D]])), false, "el autor bloqueó al lector");
  assert.equal(vis(story("members"), D, db([[D, A]])), false, "el lector bloqueó al autor");
  assert.equal(vis(story("mutual"), C, db([[A, C]], [[A, C], [C, A]])), false, "mutuo pero bloqueado");
  // caducidad: ni el autor ve una historia caducada
  assert.equal(vis(story("members", true), A, db()), false);
  assert.equal(vis(story("members", true), B, db()), false);
});

test("r106 modelo: final y supuesto coinciden en toda la matriz si can_contact(autor)=true", () => {
  const fin = finalVisibleFor(mkCanContact(true));
  const sup = assumedVisibleFor(mkCanContact(true));
  const cases = [
    [story("members"), B, db()], [story("members"), D, db()],
    [story("members"), D, db([[A, D]])], [story("members"), D, db([[D, A]])],
    [story("mutual"), C, mutualDb], [story("mutual"), B, oneWayDb],
    [story("only_me"), B, db()], [story("members", true), B, db()],
    [story("members"), A, db()], [story("mutual"), A, mutualDb],
  ];
  for (const [s, v, d] of cases) assert.equal(fin(s, v, d), sup(s, v, d), `divergencia en ${s.audience}/${v}`);
});

test("r106 modelo: EL punto a verificar en vivo — si can_contact(autor) fuera false, el autor perdería sus conteos", () => {
  const finSinSelf = finalVisibleFor(mkCanContact(false));
  const supSinSelf = assumedVisibleFor(mkCanContact(false));
  assert.equal(finSinSelf(story("members"), A, db()), false,
    "con can_contact(self)=false el predicado final cierra también al autor");
  assert.equal(supSinSelf(story("members"), A, db()), true,
    "el predicado supuesto dejaba pasar al autor sin can_contact: la divergencia es exactamente este caso");
  // Por eso el paso P0 del protocolo en vivo comprueba que el autor
  // lee los conteos de su propia encuesta nada más publicarla.
});
