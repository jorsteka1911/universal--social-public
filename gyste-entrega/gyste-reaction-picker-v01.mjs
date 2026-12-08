// gyste-reaction-picker-v01.mjs — Botón compacto de reacciones estilo Facebook.
// Autoría: Muse (2026-12-08). Módulo aparte, sin tocar index.html.
// Lo mejor de Facebook: un ÚNICO símbolo pequeño visible; al tocarlo se
// despliegan las demás reacciones. Y la diversidad de tipos cuenta
// (una publicación con 5 tipos de reacción rinde más que 100 del mismo).
//
// Uso (lo cablea ChatGPT en index.html, ver INSTRUCCIONES_CHATGPT.md):
//   import { reactionPickerHTML, reactionCountsHTML } from "./gyste-reaction-picker-v01.mjs";
//   reactionPickerHTML({postId, photoPath, current: "love", counts: {like: 3, love: 1}})
// Devuelve HTML. El comportamiento (abrir/cerrar, elegir) se conecta con
// los data-attributes: data-reaction-picker (el botón), data-reaction-option
// (cada opción) y data-reaction-toggle (abrir/cerrar). La escritura de la
// reacción sigue siendo la que ya existe en GYSTE (photoReactionWrite /
// la escritura de reacciones de publicación); este módulo solo dibuja.

// Reacciones de Facebook (las mismas que usa GYSTE hoy).
export const GYSTE_REACTIONS = [
  { id: "like",  emoji: "👍", label: "Me gusta" },
  { id: "love",  emoji: "❤️", label: "Me encanta" },
  { id: "haha",  emoji: "😂", label: "Me divierte" },
  { id: "wow",   emoji: "😮", label: "Me asombra" },
  { id: "sad",   emoji: "😢", label: "Me entristece" },
  { id: "angry", emoji: "😡", label: "Me enfada" },
  { id: "care",  emoji: "🥰", label: "Me importa" },
];

export function reactionById(id) {
  return GYSTE_REACTIONS.find((r) => r.id === id) || GYSTE_REACTIONS[0];
}

// Símbolo visible: la reacción actual del usuario, o «Me gusta» si no ha
// reaccionado. Es UN solo símbolo pequeño, como pidió Jorge.
export function pickerButtonHTML({ postId, photoPath = "", current = "" }) {
  const cur = current ? reactionById(current) : null;
  const attrs = `data-reaction-picker data-post-id="${postId}" data-photo-path="${photoPath}"`;
  const symbol = cur ? cur.emoji : "👍";
  const label = cur ? cur.label : "Me gusta";
  return `<button type="button" class="gyste-reaction-picker" ${attrs} data-reaction-toggle aria-label="${label}" title="${label}">${symbol}</button>`;
}

// Fila de opciones que se despliega al tocar el símbolo. Oculta por defecto.
export function pickerOptionsHTML({ postId, photoPath = "" }) {
  const options = GYSTE_REACTIONS.map(
    (r) => `<button type="button" class="gyste-reaction-option" data-reaction-option="${r.id}" data-post-id="${postId}" data-photo-path="${photoPath}" aria-label="${r.label}" title="${r.label}">${r.emoji}</button>`
  ).join("");
  return `<span class="gyste-reaction-options" hidden>${options}</span>`;
}

// Botón + opciones, juntos, para sustituir la barra de reacciones actual.
export function reactionPickerHTML(opts) {
  return `<span class="gyste-reaction-picker-wrap">${pickerButtonHTML(opts)}${pickerOptionsHTML(opts)}</span>`;
}

// Recuento con diversidad: «👍 3 · ❤️ 1 · 😂 2» y cuántos tipos distintos hay.
// La diversidad es una señal del ranking «Para ti» (ver gyste-feed-ranking).
export function reactionCountsHTML(counts) {
  const entries = GYSTE_REACTIONS.map((r) => [r, Number(counts?.[r.id] || 0)])
    .filter(([, n]) => n > 0);
  if (!entries.length) return "";
  const total = entries.reduce((s, [, n]) => s + n, 0);
  const parts = entries.map(([r, n]) => `${r.emoji} ${n}`).join(" · ");
  return `<span class="gyste-reaction-counts" title="${entries.length} tipos de reacción">${parts} · ${total}</span>`;
}

// Cuántos tipos distintos de reacción tiene una publicación (0..7).
export function reactionDiversity(counts) {
  return GYSTE_REACTIONS.filter((r) => Number(counts?.[r.id] || 0) > 0).length;
}
