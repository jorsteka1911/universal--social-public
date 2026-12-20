// GYSTE · Guía GYSTE (r190). Explica cada función con palabras sencillas: qué es, para qué sirve y dónde está.
// - Tarjetas en «Cómo usar Gyste», siempre disponibles para volver a consultarlas.
// - Un consejo pequeño la primera vez que alguien abre una sección; se puede cerrar («Entendido») o apagar todos.
// No escribe en la base de datos: solo recuerda en este teléfono qué consejos ya viste. Sin red ni imágenes.
export const MAX_SHOWS = 3;   // si no lo cierras, el consejo deja de salir solo tras 3 visitas
export const GUIDES = [
  { id: "circulo", icon: "🫂", title: "Mi Círculo",
    what: "Las publicaciones de las personas que os seguís mutuamente, de la más nueva a la más antigua, sin algoritmo.",
    why: "Para no perderte nada de tu gente de verdad.",
    where: "Inicio → pestaña «🫂 Mi Círculo», arriba del todo.", go: { filter: "circle" } },
  { id: "domingo", icon: "☀️", title: "Tu domingo",
    what: "Un resumen de la semana de tu círculo: quién compartió más y a quién hace días que no ves, para escribirle.",
    why: "Para ponerte al día en un minuto, sin tener que repasar todo.",
    where: "Dentro de Mi Círculo, los domingos y los lunes por la mañana. Se apaga en Apariencia y ahorro de datos.", go: { filter: "circle" } },
  { id: "aldia", icon: "🌿", title: "Ya estás al día",
    what: "Un aviso al final de Mi Círculo cuando ya has visto todo lo nuevo.",
    why: "Para que sepas que puedes descansar, sin una lista sin fin.",
    where: "Al final de Mi Círculo.", go: { filter: "circle" } },
  { id: "rachas", icon: "🔥", title: "Rachas",
    what: "Los días seguidos en los que tú y alguien de tu círculo publicáis los dos.",
    why: "Para animaros a compartir algo cada día con quien quieres.",
    where: "En Mi Círculo, debajo del resumen.", go: { filter: "circle" } },
  { id: "postal", icon: "💌", title: "Postal de la semana",
    what: "Una imagen con tus fotos públicas de la semana, lista para compartir o guardar.",
    why: "Para enviar un recuerdo bonito a tu familia o amistades, aunque no estén en GYSTE.",
    where: "Dentro de «Tu domingo», botón de la postal. Con ahorro máximo de datos se hace sin fotos.", go: { filter: "circle" } },
  { id: "mensajes", icon: "✉", title: "Mensajes y llamadas",
    what: "Conversaciones privadas con texto, notas de voz, fotos, vídeos, llamadas y videollamadas.",
    why: "Para hablar con tu familia y amistades estén donde estén.",
    where: "Botón «Mensajes» abajo. Dentro de una conversación, los botones de llamada y videollamada.", go: { tab: "messages" } },
  { id: "historias", icon: "⏳", title: "Historias",
    what: "Fotos o vídeos que dejan de mostrarse a las 24 horas.",
    why: "Para compartir un momento del día sin que quede para siempre en tu perfil.",
    where: "Menú «Más secciones» → Historias.", go: { tab: "stories" } },
  { id: "ahorro", icon: "📶", title: "Ahorro de datos",
    what: "Un modo ligero que carga menos imágenes y vídeos y se adapta a tu conexión.",
    why: "Para gastar menos datos y que GYSTE vaya bien con conexiones lentas o caras.",
    where: "Menú «Más secciones» → Apariencia y ahorro de datos.", go: { tab: "appearance" } },
  { id: "personas", icon: "⌕", title: "Buscar personas",
    what: "Busca a tu familia, amistades y personas con tus mismos intereses.",
    why: "Para construir tu círculo: cuando os seguís los dos, aparecéis en Mi Círculo.",
    where: "La lupa de arriba.", go: { tab: "explore" } },
  { id: "caretas", icon: "🎭", title: "Caretas GYSTE",
    what: "Adornos dibujados por GYSTE para tus fotos: orejas de gato, sombrero de yarey, gafas, flores y más.",
    why: "Para divertirte y enviar fotos graciosas a tu familia. Todo se hace dentro de tu teléfono.",
    where: "Menú «Más secciones» → Crear y descubrir → Caretas GYSTE.", go: { caretas: true } },
  { id: "seguridad", icon: "🛡", title: "Seguridad",
    what: "Decide quién puede escribirte, bloquea o denuncia cuentas.",
    why: "Para que GYSTE sea un lugar tranquilo y seguro para ti.",
    where: "Menú «Más secciones» → Seguridad.", go: { tab: "safety" } },
];
const byId = new Map(GUIDES.map(g => [g.id, g]));
export function guide(id) { return byId.get(id) || null; }

// ¿Qué consejo corresponde a la pantalla actual? (solo funciones que ya existen en la aplicación pública)
export function tipFor(tab, homeFilter) {
  if (tab === "feed" && homeFilter === "circle") return "circulo";
  return { messages: "mensajes", stories: "historias", appearance: "ahorro", explore: "personas", safety: "seguridad" }[tab] || null;
}

// Memoria local por persona. Nada sale del teléfono.
const KEY = uid => "gyste-guia-v1:" + uid;
export function readState(storage, uid) {
  try { const v = JSON.parse(storage?.getItem(KEY(uid)) || "null"); if (v && typeof v === "object" && v.seen && typeof v.seen === "object") return { off: !!v.off, seen: v.seen }; } catch {}
  return { off: false, seen: {} };
}
function write(storage, uid, state) { try { storage?.setItem(KEY(uid), JSON.stringify(state)); } catch {} }
export function shouldTip(state, id) { return !!id && !!byId.get(id) && !state.off && (state.seen[id] || 0) < MAX_SHOWS; }
export function countShow(storage, uid, id) { const s = readState(storage, uid); s.seen[id] = Math.min(MAX_SHOWS, (s.seen[id] || 0) + 1); write(storage, uid, s); return s; }
export function dismiss(storage, uid, id) { const s = readState(storage, uid); s.seen[id] = MAX_SHOWS; write(storage, uid, s); return s; }
export function setOff(storage, uid, off) { const s = readState(storage, uid); s.off = !!off; write(storage, uid, s); return s; }
export function resetTips(storage, uid) { write(storage, uid, { off: false, seen: {} }); return readState(storage, uid); }

function el(doc, tag, props = {}, kids = []) {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v; else if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of [].concat(kids)) if (c != null) n.append(c);
  return n;
}
const line = (doc, label, text) => el(doc, "p", {}, [el(doc, "b", { text: label + " " }), text]);

// Consejo de primera vez. onGo: abrir la guía completa. Devuelve el nodo (o null si no toca).
export function renderTip(host, { id, storage, uid, onGuide }) {
  const doc = host?.ownerDocument, g = guide(id);
  if (!doc || !g || !uid || !shouldTip(readState(storage, uid), id)) return null;
  countShow(storage, uid, id);
  const box = el(doc, "aside", { class: "gyste-tip", role: "note", "aria-label": "Consejo: " + g.title });
  const close = () => box.remove();
  box.append(
    el(doc, "p", { class: "gyste-tip-title" }, [el(doc, "span", { "aria-hidden": "true", text: g.icon + " " }), "Primera vez aquí: " + g.title]),
    el(doc, "p", { text: g.what + " " + g.why }),
    el(doc, "div", { class: "gyste-tip-actions" }, [
      el(doc, "button", { type: "button", class: "primary", text: "Entendido", onclick: () => { dismiss(storage, uid, id); close(); } }),
      el(doc, "button", { type: "button", class: "secondary", text: "Ver la guía", onclick: () => { dismiss(storage, uid, id); close(); onGuide?.(id); } }),
      el(doc, "button", { type: "button", class: "gyste-tip-off", text: "No mostrar más consejos", onclick: () => { setOff(storage, uid, true); close(); } }),
    ]));
  host.prepend(box);
  return box;
}

// Guía completa (en «Cómo usar Gyste»). onGo(go) lleva a la función. open: id de la tarjeta a abrir.
export function renderGuide(host, { storage, uid, onGo, open = null }) {
  const doc = host?.ownerDocument; if (!doc) return null;
  const state = readState(storage, uid);
  const status = el(doc, "p", { class: "muted", role: "status", "aria-live": "polite" });
  const cards = GUIDES.map(g => {
    const d = el(doc, "details", { class: "gyste-guide-card", id: "gyste-guide-" + g.id, open: g.id === open });
    d.append(
      el(doc, "summary", {}, [el(doc, "span", { "aria-hidden": "true", text: g.icon + " " }), g.title]),
      line(doc, "Qué es:", g.what), line(doc, "Para qué sirve:", g.why), line(doc, "Dónde está:", g.where),
      el(doc, "button", { type: "button", class: "secondary full", text: "Llévame ahí", "data-guide-go": g.id, onclick: () => onGo?.(g.go, g.id) }));
    return d;
  });
  const toggle = el(doc, "input", { type: "checkbox", id: "gyste-guide-tips", checked: !state.off });
  toggle.onchange = () => { setOff(storage, uid, !toggle.checked); status.textContent = toggle.checked ? "Verás un consejo la primera vez que abras cada sección." : "Consejos apagados. La guía sigue aquí."; };
  const again = el(doc, "button", { type: "button", class: "secondary full", id: "gyste-guide-reset", text: "Volver a ver los consejos desde el principio" });
  again.onclick = () => { resetTips(storage, uid); toggle.checked = true; status.textContent = "Listo: los consejos volverán a salir la primera vez en cada sección."; };
  const box = el(doc, "section", { class: "gyste-guide", "aria-labelledby": "gyste-guide-t" }, [
    el(doc, "h3", { id: "gyste-guide-t", text: "📘 Guía GYSTE" }),
    el(doc, "p", { class: "muted", text: "Toca una función para saber qué es, para qué sirve y dónde está." }),
    ...cards,
    el(doc, "label", { class: "gyste-guide-check", for: "gyste-guide-tips" }, [toggle, el(doc, "span", { text: "Mostrar un consejo la primera vez que abro cada sección" })]),
    again, status]);
  host.replaceChildren(box);
  if (open) doc.getElementById("gyste-guide-" + open)?.scrollIntoView?.({ block: "start" });
  return box;
}
