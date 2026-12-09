// gyste-story-polls-v03.mjs — Encuestas en historias (Instagram).
// Autoría: Muse (2026-12-09). Versión v03 (paquete gyste-fix-polls-r105).
//
// Cambio respecto a la v02 (ERROR 014, corrección quirúrgica):
// pollHTML calcula los porcentajes DIRECTAMENTE desde los recuentos
// agregados de la vista (poll.counts, vía tallyCounts). Antes el
// cargador de index.html expandía los conteos en un objeto por voto
// para reutilizar tallyVotes: una encuesta con 100.000 votos creaba
// 100.000 objetos en el teléfono. tallyVotes se conserva solo como
// compatibilidad para quien pase poll.votes ya expandidos.
// Todo lo demás es idéntico a la v02.
//
// Cambios respecto a la v01 (corrección de privacidad pedida por
// ChatGPT en la #15, comentario 7547972147):
//   - Los resultados ya NO se calculan leyendo las filas de votos de
//     todo el mundo: en el servidor, cada usuario solo puede leer sus
//     propios votos (la identidad de los votantes no se expone). Los
//     conteos salen de la vista agregada gyste_story_poll_counts
//     (poll_id, option_index, votes; sin user_id), que además solo
//     devuelve encuestas de historias visibles para quien consulta.
//   - createPoll es idempotente: si la historia ya tiene encuesta
//     (UNIQUE story_id en el servidor), devuelve la existente en vez
//     de fallar o duplicar.
// La publicación historia+encuesta ya no la hace este módulo: la hace
// el RPC atómico gyste_publish_story_with_poll (ver el SQL v02), que
// el cliente llama desde el formulario de historias.
//
// Uso (cableado en index.html por los paquetes r102 + r104):
//   import { createPoll, votePoll, pollResults, pollHTML } from "/gyste-story-polls-v03.mjs";
// `db` es el cliente Supabase que GYSTE ya usa. Las tablas y la vista
// están en gyste-story-polls-v02.sql (hay que ejecutar la migración
// antes; sustituye a la v01).

export const POLL_MAX_OPTIONS = 4;
export const POLL_MIN_OPTIONS = 2;

// Valida una encuesta antes de crearla (sin tocar la base de datos).
// Es solo comodidad para el usuario: el servidor valida lo mismo
// (CHECK + disparador) y su palabra es la que cuenta.
export function validatePoll({ question, options }) {
  if (!question || !String(question).trim()) return "La pregunta no puede estar vacía.";
  if (!Array.isArray(options) || options.length < POLL_MIN_OPTIONS) return `La encuesta necesita al menos ${POLL_MIN_OPTIONS} opciones.`;
  if (options.length > POLL_MAX_OPTIONS) return `La encuesta admite como mucho ${POLL_MAX_OPTIONS} opciones.`;
  if (options.some((o) => !String(o || "").trim())) return "Todas las opciones necesitan texto.";
  if (new Set(options.map((o) => String(o).trim().toLowerCase())).size !== options.length) return "Las opciones no pueden repetirse.";
  return null;
}

// Crea la encuesta de una historia. Idempotente: si la historia ya
// tiene una encuesta (p. ej. un reintento tras un corte de conexión),
// devuelve la existente con existing:true en lugar de duplicarla.
export async function createPoll(db, { storyId, question, options }) {
  const err = validatePoll({ question, options });
  if (err) return { ok: false, reason: err };
  const { data, error } = await db.from("gyste_story_polls").insert({
    story_id: storyId,
    question: String(question).trim(),
    options: options.map((o) => String(o).trim()),
  }).select("id").single();
  if (!error && data) return { ok: true, pollId: data.id };
  if (error && error.code === "23505") {
    const { data: existing } = await db.from("gyste_story_polls").select("id").eq("story_id", storyId).limit(1);
    if (existing && existing[0]) return { ok: true, pollId: existing[0].id, existing: true };
  }
  return { ok: false, reason: "No se pudo crear la encuesta." };
}

// Vota una opción. Si el usuario ya votó, se actualiza su voto (upsert
// por la clave única poll_id + user_id), no se duplica. El servidor
// solo lo acepta si la historia sigue visible para el votante y la
// opción existe.
export async function votePoll(db, { pollId, optionIndex }) {
  if (!Number.isInteger(optionIndex) || optionIndex < 0) return { ok: false, reason: "Opción no válida." };
  const { error } = await db.from("gyste_story_poll_votes").upsert(
    { poll_id: pollId, option_index: optionIndex },
    { onConflict: "poll_id,user_id" }
  );
  if (error) return { ok: false, reason: "No se pudo guardar el voto." };
  return { ok: true };
}

// Resultados desde filas de votos sueltas (compatibilidad v01; el
// cliente ya no puede leer los votos de otros, así que el camino
// normal es tallyCounts sobre la vista agregada).
export function tallyVotes(options, votes) {
  const counts = options.map(() => 0);
  for (const v of votes || []) {
    if (Number.isInteger(v.option_index) && v.option_index >= 0 && v.option_index < counts.length) counts[v.option_index] += 1;
  }
  const total = counts.reduce((a, b) => a + b, 0);
  return {
    total,
    options: options.map((text, i) => ({ text, votes: counts[i], pct: total ? Math.round((counts[i] / total) * 100) : 0 })),
  };
}

// Resultados desde la vista agregada gyste_story_poll_counts:
// countRows = [{ option_index, votes }]. Función pura.
export function tallyCounts(options, countRows) {
  const counts = options.map(() => 0);
  for (const r of countRows || []) {
    const n = Number(r && r.votes) || 0;
    if (Number.isInteger(r && r.option_index) && r.option_index >= 0 && r.option_index < counts.length && n > 0) counts[r.option_index] += n;
  }
  const total = counts.reduce((a, b) => a + b, 0);
  return {
    total,
    options: options.map((text, i) => ({ text, votes: counts[i], pct: total ? Math.round((counts[i] / total) * 100) : 0 })),
  };
}

export async function pollResults(db, pollId) {
  const { data: poll, error: e1 } = await db.from("gyste_story_polls").select("id,question,options").eq("id", pollId).single();
  if (e1 || !poll) return { ok: false, reason: "Encuesta no encontrada." };
  const { data: counts, error: e2 } = await db.from("gyste_story_poll_counts").select("option_index,votes").eq("poll_id", pollId);
  if (e2) return { ok: false, reason: "No se pudieron leer los resultados." };
  return { ok: true, question: poll.question, ...tallyCounts(poll.options || [], counts || []) };
}

// HTML de la encuesta en la historia. `poll.counts` son las filas
// agregadas de la vista gyste_story_poll_counts
// ([{option_index, votes}]) tal como llegan del servidor: los
// porcentajes salen de tallyCounts sin expandir nada. `poll.votes`
// (lista de votos sueltos) solo se acepta por compatibilidad con la
// v01/v02. `myVote` es el índice votado por el usuario actual (o
// null si no ha votado). Los botones llevan data-poll-vote para
// conectarlos con votePoll.
export function pollHTML(poll, myVote = null) {
  const results = poll.counts ? tallyCounts(poll.options || [], poll.counts) : tallyVotes(poll.options || [], poll.votes || []);
  const options = results.options.map((o, i) => {
    const voted = myVote === i ? " voted" : "";
    return `<button type="button" class="gyste-poll-option${voted}" data-poll-vote="${i}" data-poll-id="${poll.id}">${escapeHtml(o.text)} <span class="gyste-poll-pct">${o.pct}% (${o.votes})</span></button>`;
  }).join("");
  return `<div class="gyste-poll" data-poll-id="${poll.id}"><p class="gyste-poll-question">${escapeHtml(poll.question)}</p>${options}<p class="gyste-poll-total">${results.total} votos</p></div>`;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
