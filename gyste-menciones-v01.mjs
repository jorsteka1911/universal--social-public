// r179 · Menciones @nombre con sugerencias de amistades.
// Al escribir «@ana» en una publicación o un comentario aparece una lista
// corta de personas que sigues; al tocar una se escribe «@usuario ».
// El aviso lo crea la base de datos (máximo 5 por publicación, sin
// bloqueados ni a uno mismo). Este módulo solo ayuda a escribir el nombre.

export const MENTION_RE = /(^|[\s(¡¿"'«])@([A-Za-z0-9_.]{0,40})$/;
export const MAX_SUGGESTIONS = 5;

// Devuelve {start, query} si el cursor está justo detrás de «@texto».
export function mentionQueryAt(text, caret) {
  const s = String(text ?? "");
  const end = Number.isSafeInteger(caret) ? Math.max(0, Math.min(caret, s.length)) : s.length;
  const m = s.slice(0, end).match(MENTION_RE);
  if (!m) return null;
  return { start: end - m[2].length - 1, query: m[2].toLowerCase() };
}

// Sustituye «@texto» por «@usuario » y devuelve el texto y el nuevo cursor.
export function applyMention(text, caret, username) {
  const s = String(text ?? "");
  const hit = mentionQueryAt(s, caret);
  const name = String(username ?? "");
  if (!hit || !/^[A-Za-z0-9_.]{3,40}$/.test(name)) return null;
  const end = Number.isSafeInteger(caret) ? Math.min(caret, s.length) : s.length;
  const insert = "@" + name + " ";
  return { text: s.slice(0, hit.start) + insert + s.slice(end), caret: hit.start + insert.length };
}

const fold = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Ordena: primero quien empieza por lo escrito (usuario o nombre), luego quien lo contiene.
export function rankMentionCandidates(people, query, limit = MAX_SUGGESTIONS) {
  const q = fold(query);
  const out = [];
  for (const p of people || []) {
    const username = String(p?.username ?? "");
    if (!/^[A-Za-z0-9_.]{3,40}$/.test(username)) continue; // sin usuario válido no se puede mencionar
    const u = fold(username), n = fold(p?.display_name);
    let score = -1;
    if (!q) score = 1;
    else if (u.startsWith(q) || n.startsWith(q) || n.split(/\s+/).some((w) => w.startsWith(q))) score = 2;
    else if (u.includes(q) || n.includes(q)) score = 1;
    if (score > 0) out.push({ score, p: { user_id: p.user_id, username, display_name: String(p?.display_name ?? "") } });
  }
  out.sort((a, b) => b.score - a.score || a.p.display_name.localeCompare(b.p.display_name, "es"));
  return out.slice(0, limit).map((x) => x.p);
}

export const MENTION_FIELDS = "#posttext, [data-comment-form] input.field, [data-comment-form] textarea";

// Instala el ayudante una sola vez para todo el documento.
export function installMentions({ doc = document, loadPeople, getUid }) {
  if (!doc || doc.__gysteMentions) return;
  doc.__gysteMentions = true;
  let cache = { uid: null, at: 0, people: [], loading: null };
  let box = null, field = null, items = [], active = 0, seq = 0;

  async function people() {
    const uid = getUid?.();
    if (!uid) return [];
    if (cache.uid === uid && Date.now() - cache.at < 120000) return cache.people;
    if (cache.uid === uid && cache.loading) return cache.loading;
    cache = { uid, at: 0, people: [], loading: null };
    const mine = cache;
    mine.loading = Promise.resolve().then(loadPeople).then((list) => {
      if (cache === mine) { mine.people = Array.isArray(list) ? list : []; mine.at = Date.now(); }
      return mine.people;
    }).catch(() => []).finally(() => { mine.loading = null; });
    return mine.loading;
  }

  function close() { box?.remove(); box = null; items = []; active = 0; }

  function choose(i) {
    const p = items[i];
    if (!p || !field) return close();
    const r = applyMention(field.value, field.selectionStart, p.username);
    if (r) {
      field.value = r.text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      try { field.setSelectionRange(r.caret, r.caret); } catch {}
    }
    field.focus();
    close();
  }

  function paint() {
    if (!items.length) return close();
    if (!box) {
      box = doc.createElement("div");
      box.className = "gyste-mention-box";
      box.setAttribute("role", "listbox");
      box.setAttribute("aria-label", "Personas para mencionar");
      // Que el toque no quite el foco del campo antes de elegir.
      box.addEventListener("pointerdown", (e) => e.preventDefault());
    }
    box.replaceChildren(...items.map((p, i) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "gyste-mention-item";
      b.setAttribute("role", "option");
      b.setAttribute("aria-selected", String(i === active));
      b.dataset.mentionPick = p.username;
      const strong = doc.createElement("strong");
      strong.textContent = p.display_name || p.username;
      const small = doc.createElement("small");
      small.textContent = "@" + p.username;
      b.append(strong, small);
      b.addEventListener("click", () => choose(i));
      return b;
    }));
    if (box.previousElementSibling !== field) field.insertAdjacentElement("afterend", box);
  }

  doc.addEventListener("input", async (e) => {
    const t = e.target;
    if (!t?.matches?.(MENTION_FIELDS)) return;
    const hit = mentionQueryAt(t.value, t.selectionStart);
    const my = ++seq;
    if (!hit) { if (field === t) close(); return; }
    field = t;
    const list = await people();
    if (my !== seq || field !== t || !t.isConnected) return;
    const again = mentionQueryAt(t.value, t.selectionStart);
    if (!again) return close();
    items = rankMentionCandidates(list, again.query);
    active = 0;
    paint();
  });
  doc.addEventListener("keydown", (e) => {
    if (!box || e.target !== field) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
      paint();
    } else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); choose(active); }
    else if (e.key === "Escape") close();
  }, true);
  doc.addEventListener("focusout", (e) => { if (e.target === field) setTimeout(() => { if (doc.activeElement !== field) close(); }, 150); });
}
