// gyste-story-polls-v01.mjs — Encuestas en historias (Instagram).
// Autoría: Muse (2026-12-08). Módulo aparte, sin tocar index.html.
// Lo mejor de Instagram: encuestas, preguntas y deslizadores en las
// historias son lo que más respuestas genera. Aquí, encuestas con 2–4
// opciones, un voto por usuario, y resultados con porcentaje.
//
// Uso (lo cablea ChatGPT en index.html, ver INSTRUCCIONES_CHATGPT.md):
//   import { createPoll, votePoll, pollResults, pollHTML } from "./gyste-story-polls-v01.mjs";
//   createPoll(db, {storyId, question, options: ["Sí", "No"]})
//   votePoll(db, {pollId, optionIndex: 0})
//   pollResults(db, pollId) -> {total, options: [{text, votes, pct}]}
//   pollHTML(poll, myVote) -> HTML para mostrar la encuesta en la historia
// `db` es el cliente Supabase que GYSTE ya usa. Las tablas están en
// docs/gyste-story-polls-v01.sql (hay que ejecutar la migración primero).

export const POLL_MAX_OPTIONS = 4;
export const POLL_MIN_OPTIONS = 2;

// Valida una encuesta antes de crearla (sin tocar la base de datos).
export function validatePoll({ question, options }) {
  if (!question || !String(question).trim()) return "La pregunta no puede estar vacía.";
  if (!Array.isArray(options) || options.length < POLL_MIN_OPTIONS) return `La encuesta necesita al menos ${POLL_MIN_OPTIONS} opciones.`;
  if (options.length > POLL_MAX_OPTIONS) return `La encuesta admite como mucho ${POLL_MAX_OPTIONS} opciones.`;
  if (options.some((o) => !String(o || "").trim())) return "Todas las opciones necesitan texto.";
  if (new Set(options.map((o) => String(o).trim().toLowerCase())).size !== options.length) return "Las opciones no pueden repetirse.";
  return null;
}

// Crea la encuesta de una historia. Un voto por usuario (lo garantiza la
// restricción única de la tabla gyste_story_poll_votes).
export async function createPoll(db, { storyId, question, options }) {
  const err = validatePoll({ question, options });
  if (err) return { ok: false, reason: err };
  const { data, error } = await db.from("gyste_story_polls").insert({
    story_id: storyId,
    question: String(question).trim(),
    options: options.map((o) => String(o).trim()),
  }).select("id").single();
  if (error) return { ok: false, reason: "No se pudo crear la encuesta." };
  return { ok: true, pollId: data.id };
}

// Vota una opción. Si el usuario ya votó, se actualiza su voto (upsert
// por la clave única poll_id + user_id), no se duplica.
export async function votePoll(db, { pollId, optionIndex }) {
  if (!Number.isInteger(optionIndex) || optionIndex < 0) return { ok: false, reason: "Opción no válida." };
  const { error } = await db.from("gyste_story_poll_votes").upsert(
    { poll_id: pollId, option_index: optionIndex },
    { onConflict: "poll_id,user_id" }
  );
  if (error) return { ok: false, reason: "No se pudo guardar el voto." };
  return { ok: true };
}

// Resultados: recuento y porcentaje por opción. Función pura sobre los votos.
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

export async function pollResults(db, pollId) {
  const { data: poll, error: e1 } = await db.from("gyste_story_polls").select("id,question,options").eq("id", pollId).single();
  if (e1 || !poll) return { ok: false, reason: "Encuesta no encontrada." };
  const { data: votes, error: e2 } = await db.from("gyste_story_poll_votes").select("option_index").eq("poll_id", pollId);
  if (e2) return { ok: false, reason: "No se pudieron leer los votos." };
  return { ok: true, question: poll.question, ...tallyVotes(poll.options || [], votes || []) };
}

// HTML de la encuesta en la historia. `myVote` es el índice votado por el
// usuario actual (o null si no ha votado). Los botones llevan
// data-poll-vote para que ChatGPT los conecte con votePoll.
export function pollHTML(poll, myVote = null) {
  const results = tallyVotes(poll.options || [], poll.votes || []);
  const options = results.options.map((o, i) => {
    const voted = myVote === i ? " voted" : "";
    return `<button type="button" class="gyste-poll-option${voted}" data-poll-vote="${i}" data-poll-id="${poll.id}">${escapeHtml(o.text)} <span class="gyste-poll-pct">${o.pct}% (${o.votes})</span></button>`;
  }).join("");
  return `<div class="gyste-poll" data-poll-id="${poll.id}"><p class="gyste-poll-question">${escapeHtml(poll.question)}</p>${options}<p class="gyste-poll-total">${results.total} votos</p></div>`;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
