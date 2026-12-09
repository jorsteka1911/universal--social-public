// gyste-welcome-v01.mjs — Pantalla de bienvenida para quien se inscribe.
// Autoría: Muse (2026-12-08). Módulo aparte, sin tocar index.html.
// Texto corregido en el paquete r105 (2026-12-09): la bienvenida solo
// anuncia como disponibles las funciones verificadas (publicar,
// historias, Reels, mensajes, perfiles y temas). Las llamadas se
// retiraron del texto: no están verificadas en vivo y no deben
// presentarse como operativas. Ver INSTRUCCIONES_CHATGPT.md del
// paquete gyste-fix-welcome-r105 para la clasificación completa.
//
// Lo que más atrae a alguien nuevo: ver en 10 segundos qué puede hacer
// aquí, qué es lo primero que debe probar y a quién seguir. Nada de
// texto largo: 3 cosas que hacer y un botón para empezar.
//
// Uso (cableado en index.html desde r102, ver gyste-fix-features-r102):
//   import { welcomeHTML, welcomeSteps } from "./gyste-welcome-v01.mjs";
//   welcomeHTML({displayName: "María"})  -> HTML de bienvenida

// Los 3 primeros pasos (concretos, no genéricos): completar el perfil,
// seguir a alguien y publicar o ver un Reel.
export function welcomeSteps() {
  return [
    { icon: "👤", title: "Completa tu perfil", text: "Pon tu foto y tu nombre para que te reconozcan." },
    { icon: "👥", title: "Sigue a personas", text: "Busca a quien conoces y sigue sus publicaciones." },
    { icon: "🎬", title: "Mira un Reel", text: "Desliza y descubre vídeos cortos de la comunidad." },
    { icon: "📸", title: "Publica tu primera foto", text: "Comparte algo tuyo y recibe tus primeras reacciones." },
  ];
}

// Lo mejor de GYSTE en 4 líneas (para que el nuevo usuario lo vea al entrar).
// Solo funciones verificadas: Reels, mensajes, historias y temas.
export function welcomeHighlights() {
  return [
    { icon: "🎬", title: "Reels", text: "Vídeos cortos verticales, con avance de 10 segundos." },
    { icon: "💬", title: "Mensajes", text: "Chatea con las personas que sigues." },
    { icon: "📖", title: "Historias", text: "Comparte momentos del día y mira los de tu comunidad." },
    { icon: "🎨", title: "Tu color", text: "Elige entre 12 temas de color para que GYSTE sea tuyo." },
  ];
}

export function welcomeHTML({ displayName = "" } = {}) {
  const name = displayName ? `, ${escapeHtml(displayName)}` : "";
  const steps = welcomeSteps().map((s, i) =>
    `<li class="gyste-welcome-step"><span class="gyste-welcome-icon">${s.icon}</span><div><strong>${i + 1}. ${escapeHtml(s.title)}</strong><p>${escapeHtml(s.text)}</p></div></li>`
  ).join("");
  const highlights = welcomeHighlights().map((h) =>
    `<div class="gyste-welcome-highlight"><span class="gyste-welcome-icon">${h.icon}</span><strong>${escapeHtml(h.title)}</strong><p>${escapeHtml(h.text)}</p></div>`
  ).join("");
  return `<section class="gyste-welcome" aria-label="Bienvenida a GYSTE">
  <h2>¡Bienvenido a GYSTE${name}! 🎉</h2>
  <p class="gyste-welcome-intro">Tu red social: publica, mira Reels e historias y chatea. Empieza por aquí:</p>
  <ol class="gyste-welcome-steps">${steps}</ol>
  <div class="gyste-welcome-highlights">${highlights}</div>
  <button type="button" class="gyste-welcome-start" data-welcome-start>Empezar a explorar</button>
</section>`;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
