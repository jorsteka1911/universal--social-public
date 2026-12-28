// GYSTE · El Patio (r183) — el grupo familiar con un solo enlace.
// Idea y diseño originales de GYSTE / JORSTEKA. Para cualquier familia del mundo.
// Quien crea un Patio comparte un enlace (…/?familia=CODIGO). Quien lo abre se une con un toque y
// queda conectado con toda la familia (seguimiento mutuo). Nadie fuera del Patio ve quién está dentro.
// Si la base de datos todavía no tiene r183, el módulo lo dice con calma y no rompe nada.
export const PENDING_KEY = "gyste-familia-pendiente-v1";
export const SELECTED_KEY = "gyste-patio-elegido-v1:";
export const CODE_RE = /^[a-z2-9]{10}$/;
export const EMOJIS = ["🏡", "🌳", "❤️", "🌻", "🍲", "🎉", "🌍", "⭐"];
export const DEFAULT_NAME = "Nuestra familia";
// Toda familia cuenta: la de sangre, la adoptiva y la que elegimos.
export const KINDS = [
  ["familia", "🏡", "Familia"],
  ["sangre", "🌳", "De sangre"],
  ["adoptiva", "🤲", "Adoptiva"],
  ["elegida", "⭐", "La que elegimos"],
];
export function kindLabel(kind) { const k = KINDS.find(x => x[0] === kind); return k && k[0] !== "familia" ? k[1] + " " + k[2] : ""; }
const MAX_TEXT = 2000;

export function normalizeCode(value) {
  const c = String(value ?? "").trim().toLowerCase();
  return CODE_RE.test(c) ? c : null;
}
// Lee ?familia= de la dirección, lo guarda para después del registro y lo quita de la barra.
export function captureFromUrl(storage, loc, history) {
  try {
    const url = new URL(loc.href);
    if (!url.searchParams.has("familia")) return null;
    const code = normalizeCode(url.searchParams.get("familia"));
    url.searchParams.delete("familia");
    history?.replaceState?.(null, "", url.href);
    if (code) storage?.setItem(PENDING_KEY, JSON.stringify({ code, at: Date.now() }));
    return code;
  } catch { return null; }
}
// Código pendiente (caduca a los 14 días para no sorprender a nadie meses después).
export function pendingCode(storage, now = Date.now()) {
  try {
    const v = JSON.parse(storage?.getItem(PENDING_KEY) || "null");
    const code = normalizeCode(v?.code);
    if (!code || !(now - Number(v.at) < 14 * 864e5)) { storage?.removeItem(PENDING_KEY); return null; }
    return code;
  } catch { return null; }
}
export function clearPending(storage) { try { storage?.removeItem(PENDING_KEY); } catch {} }

export function inviteLink(code, origin) {
  const base = /^https:\/\//.test(String(origin || "")) ? origin : "https://gyste2025.vercel.app";
  return new URL("/?familia=" + encodeURIComponent(code), base).href;
}
export function inviteText(group, link) {
  return `${group.emoji || "🏡"} Te invito a «${group.name}», nuestro Patio familiar en GYSTE. Así estamos todos juntos, estemos donde estemos. Entra aquí: ${link}`;
}
export function missingBackend(error) {
  const code = String(error?.code || ""), raw = String(error?.message || "");
  // También «apagado» (reversión r183): sin permisos → se comporta como si El Patio no existiera todavía.
  return ["PGRST202", "PGRST205", "42883", "42P01"].includes(code) || /could not find the (function|table)|does not exist|permission denied/i.test(raw);
}
export function errorText(error) {
  const raw = String(error?.message || error || "");
  if (raw.includes("GYSTE_FAMILIA_NO_EXISTE")) return "Ese enlace ya no es válido o ha caducado. Pide a tu familia que te envíe el enlace nuevo.";
  if (raw.includes("GYSTE_CUENTA_NO_ACTIVA")) return "Tu cuenta está desactivada o pendiente de eliminación. Recupérala para usar El Patio.";
  if (raw.includes("GYSTE_FAMILIA_DEMASIADOS")) return "Has hecho demasiados intentos seguidos. Espera unos minutos.";
  if (raw.includes("GYSTE_FAMILIA_SOLO")) return "Todavía no hay nadie más en el Patio para leerte.";
  if (raw.includes("GYSTE_FAMILIA_NO_PERMITIDO")) return "Esa persona no puede recibir el Patio ahora.";
  if (raw.includes("GYSTE_FAMILIA_NO_DISPONIBLE")) return "No puedes unirte a este Patio.";
  if (raw.includes("GYSTE_FAMILIA_LLENA")) return "Este Patio ya tiene 30 personas, que es el máximo.";
  if (raw.includes("GYSTE_FAMILIA_LIMITE_PERSONA")) return "Esa persona ya está en 10 Patios, que es el máximo.";
  if (raw.includes("GYSTE_FAMILIA_LIMITE") && raw.includes("esa persona")) return "Esa persona ya tiene 3 Patios, que es el máximo.";
  if (raw.includes("GYSTE_FAMILIA_LIMITE")) return raw.includes("3 grupos") ? "Puedes crear como máximo 3 Patios." : "Ya estás en 10 Patios, que es el máximo.";
  if (raw.includes("GYSTE_FAMILIA_NOMBRE")) return "Escribe un nombre de 1 a 40 letras.";
  if (raw.includes("GYSTE_FAMILIA_SIN_SOLICITUD")) return "Esa solicitud ya no está pendiente.";
  if (raw.includes("GYSTE_FAMILIA_DUENO")) return "Primero traspasa el Patio a otra persona de la familia.";
  if (raw.includes("GYSTE_FAMILIA_SOLO_DUENO")) return "Solo quien creó el Patio puede hacer esto.";
  if (raw.includes("GYSTE_SIN_SESION")) return "Entra en tu cuenta para continuar.";
  if (missingBackend(error)) return "El Patio llega muy pronto a GYSTE.";
  return "No se pudo completar ahora. Comprueba tu conexión e inténtalo de nuevo.";
}
export function timeAgo(iso, now = Date.now()) {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return "ahora"; if (s < 3600) return "hace " + Math.floor(s / 60) + " min";
  if (s < 86400) return "hace " + Math.floor(s / 3600) + " h"; if (s < 7 * 86400) return "hace " + Math.floor(s / 86400) + " d";
  return new Date(t).toLocaleDateString("es", { day: "numeric", month: "short" });
}
function initials(name) {
  const p = String(name || "?").trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || "?") + (p[1]?.[0] || "")).toUpperCase();
}
function safeImg(url) { return /^https:\/\/[^\s"'<>]+$/.test(String(url || "")) ? url : null; }

// ---------- estilos propios de El Patio ----------
const CSS = `
.gp{display:grid;gap:14px}
.gp-hero{position:relative;overflow:hidden;border-radius:22px;padding:22px 18px;background:linear-gradient(150deg,#f4a259 0%,#e76f51 45%,#2a9d8f 100%);color:#fff}
.gp-hero h2{margin:0 0 6px;font-size:24px;line-height:1.15}
.gp-hero p{margin:0;opacity:.95;line-height:1.45}
.gp-hero .gp-sun{position:absolute;right:-18px;top:-18px;font-size:86px;opacity:.25;pointer-events:none}
.gp-card{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:16px}
.gp-card h3{margin:0 0 10px;font-size:18px}
.gp-steps{margin:10px 0 0;padding:0;list-style:none;display:grid;gap:8px}
.gp-steps li{display:flex;gap:10px;align-items:flex-start;line-height:1.4}
.gp-steps b{flex:0 0 28px;height:28px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.22)}
.gp-field{width:100%;box-sizing:border-box;min-height:48px;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--txt);font-size:16px}
textarea.gp-field{min-height:96px;resize:vertical}
.gp-emojis{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}
.gp-emojis button{width:48px;height:48px;border-radius:14px;border:2px solid var(--line);background:var(--bg);font-size:24px;cursor:pointer}
.gp-emojis button[aria-pressed="true"]{border-color:#f4a259;background:rgba(244,162,89,.18)}
.gp-btn{min-height:48px;border-radius:14px;padding:12px 16px;font-weight:700;font-size:16px;border:0;cursor:pointer;width:100%}
.gp-main{background:linear-gradient(135deg,#f4a259,#e76f51);color:#fff}
.gp-soft{background:transparent;color:var(--txt);border:1px solid var(--line)}
.gp-wa{background:#1f8f5f;color:#fff}
.gp-row{display:grid;gap:8px}
@media(min-width:420px){.gp-row.two{grid-template-columns:1fr 1fr}}
.gp-chips{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px}
.gp-kinds{flex-wrap:wrap;overflow:visible;margin:8px 0}
.gp-chips button{flex:0 0 auto;min-height:44px;border-radius:999px;padding:8px 14px;border:1px solid var(--line);background:var(--panel);color:var(--txt);font-weight:600}
.gp-chips button[aria-pressed="true"]{background:#e76f51;border-color:#e76f51;color:#fff}
.gp-head{display:flex;gap:12px;align-items:center}
.gp-head .gp-big{font-size:40px;line-height:1}
.gp-head h2{margin:0;font-size:22px;word-break:break-word}
.gp-faces{display:flex;flex-wrap:wrap;gap:12px;margin-top:12px}
.gp-face{display:grid;justify-items:center;gap:4px;width:64px;background:none;border:0;color:var(--txt);padding:0;cursor:pointer}
.gp-face span.gp-av{width:52px;height:52px;border-radius:50%;display:grid;place-items:center;overflow:hidden;font-weight:800;background:linear-gradient(135deg,#2a9d8f,#264653);color:#fff;border:3px solid #f4a259}
.gp-face img{width:100%;height:100%;object-fit:cover}
.gp-face small{font-size:12px;max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gp-link{display:block;word-break:break-all;font-size:14px;padding:10px;border-radius:10px;background:var(--bg);border:1px dashed var(--line);margin:8px 0}
.gp-post{display:grid;gap:6px;padding:12px 0;border-top:1px solid var(--line)}
.gp-post:first-child{border-top:0}
.gp-post p{margin:0;white-space:pre-wrap;word-break:break-word;line-height:1.45}
.gp-meta{font-size:13px;color:var(--muted)}
.gp-open{justify-self:start;background:none;border:0;color:#f4a259;font-weight:700;padding:6px 0;min-height:40px;cursor:pointer}
.gp-pick{display:grid;gap:8px;margin:10px 0}
.gp-pick [hidden]{display:none!important}
.gp-previews{display:flex;gap:8px;flex-wrap:wrap}
.gp-previews img,.gp-previews video{width:84px;height:84px;object-fit:cover;border-radius:12px;background:#000}
.gp-media{display:grid;gap:6px}
.gp-media.multi{grid-template-columns:1fr 1fr}
.gp-media img,.gp-media video{display:block;width:100%;max-height:70vh;border-radius:14px;background:#04101c;object-fit:contain}
.gp-media.multi img,.gp-media.multi video{aspect-ratio:1;object-fit:cover}
.gp-status{min-height:1.2em;margin:8px 0 0}
.gp-status.err{color:var(--red)}
.gp-muted{color:var(--muted);line-height:1.45}
.gp-dialog{border:0;border-radius:22px;padding:0;max-width:min(420px,calc(100vw - 24px));width:100%;background:var(--panel);color:var(--txt)}
.gp-dialog::backdrop{background:rgba(0,0,0,.55)}
.gp-dialog .gp-hero{border-radius:0}
.gp-dialog .gp-in{padding:16px;display:grid;gap:10px}
.gp-party{position:fixed;inset:0;pointer-events:none;z-index:2147483000;overflow:hidden}
.gp-party span{position:absolute;bottom:-40px;font-size:28px;animation:gp-up 2.4s ease-out forwards}
@keyframes gp-up{to{transform:translateY(-110vh) rotate(25deg);opacity:0}}
@media(prefers-reduced-motion:reduce){.gp-party{display:none}}
.gp-check{display:flex;gap:10px;align-items:flex-start;line-height:1.4;margin:10px 0;cursor:pointer}
.gp-check input{width:22px;height:22px;flex:0 0 22px;margin:2px 0 0}
.gp-banner{margin:12px 0;border-radius:16px;padding:14px;background:linear-gradient(135deg,#f4a259,#e76f51);color:#fff;line-height:1.4}
`;
function ensureStyle(doc) {
  if (doc.getElementById("gp-style")) return;
  const s = doc.createElement("style"); s.id = "gp-style"; s.textContent = CSS; doc.head.append(s);
}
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
function celebrate(doc) {
  const w = doc.defaultView;
  if (w?.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const box = el(doc, "div", { class: "gp-party", "aria-hidden": "true" });
  ["🏡", "❤️", "🎉", "🌻", "⭐", "🌳", "🎉", "❤️", "🌍", "🏡", "⭐", "🌻"].forEach((e, i) => {
    const s = el(doc, "span", { text: e }); s.style.left = (5 + i * 8) + "%"; s.style.animationDelay = (i % 4) * 0.15 + "s"; box.append(s);
  });
  doc.body.append(box); w?.setTimeout?.(() => box.remove(), 3200);
}
async function share(doc, text, link, status) {
  const nav = doc.defaultView?.navigator;
  try {
    if (nav?.share) { await nav.share({ title: "El Patio · GYSTE", text, url: link }); return; }
  } catch (e) { if (e?.name === "AbortError") return; }
  try { await nav.clipboard.writeText(text); status("Invitación copiada. Pégala donde quieras."); }
  catch { status("Copia el enlace de arriba y envíalo a tu familia."); }
}

// ---------- invitación (antes de entrar y después) ----------
export async function inviteBanner({ db, code, host }) {
  if (!host || !code) return;
  const doc = host.ownerDocument; ensureStyle(doc);
  try {
    const { data, error } = await db.rpc("gyste_family_preview", { p_code: code });
    if (error || !data?.name) return;
    host.replaceChildren(el(doc, "div", { class: "gp-banner", role: "status" }, [
      el(doc, "strong", { text: `${data.emoji || "🏡"} ${data.owner} te invita a «${data.name}»` }),
      el(doc, "div", { text: data.approval ? "Entra o crea tu cuenta y pide entrar. Quien lleva el Patio tendrá que aprobarte." : "Entra o crea tu cuenta y te unirás a tu familia con un toque." })]));
  } catch {}
}

export async function offerJoin({ db, code, active = () => true, onJoined = () => {}, storage }) {
  const doc = globalThis.document; if (!doc || !code) return;
  ensureStyle(doc);
  let preview;
  try {
    const { data, error } = await db.rpc("gyste_family_preview", { p_code: code });
    if (error) { if (missingBackend(error)) clearPending(storage); return; }
    if (!data?.name) { clearPending(storage); return; }
    preview = data;
  } catch { return; }
  if (!active()) return;
  if (preview.joined || preview.requested) { clearPending(storage); return; }
  const approval = preview.approval === true;   // r259: el enlace solo permite pedir la entrada
  const status = el(doc, "p", { class: "gp-status", role: "status" });
  const yes = el(doc, "button", { type: "button", class: "gp-btn gp-main", text: approval ? "Pedir entrar" : "Unirme a la familia" });
  const no = el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: "Ahora no" });
  const n = Number(preview.members) || 1;
  const follow = el(doc, "input", { type: "checkbox", id: "gp-join-follow" });
  const followLabel = el(doc, "label", { class: "gp-check", for: "gp-join-follow" }, [follow,
    el(doc, "span", { text: "Seguirnos mutuamente con quien de la familia también lo acepte (así aparecéis en Mi Círculo). Es opcional: puedes estar en El Patio sin seguir a nadie." })]);
  const dialog = el(doc, "dialog", { class: "gp-dialog", "aria-labelledby": "gp-join-title" }, [
    el(doc, "div", { class: "gp-hero" }, [el(doc, "span", { class: "gp-sun", "aria-hidden": "true", text: preview.emoji || "🏡" }),
      el(doc, "h2", { id: "gp-join-title", text: `${preview.owner} te invita a «${preview.name}»` }),
      el(doc, "p", { text: n === 1 ? "Ya hay 1 persona esperándote." : `Ya son ${n} personas esperándote.` })]),
    el(doc, "div", { class: "gp-in" }, [
      el(doc, "p", { class: "gp-muted", text: (approval ? `${preview.owner} tiene que aprobarte antes de que veas nada. Verá tu nombre y tu foto de perfil. Si te acepta, verás` : "Verás") + " lo que la familia comparta en El Patio y ellos verán lo que tú compartas allí. Puedes salir cuando quieras." }),
      followLabel, yes, no, status])]);
  doc.body.append(dialog);
  const close = () => { try { dialog.close(); } catch {} dialog.remove(); };
  no.onclick = () => { clearPending(storage); close(); };
  dialog.addEventListener("cancel", () => clearPending(storage));
  yes.onclick = async () => {
    yes.disabled = no.disabled = true; status.className = "gp-status"; status.textContent = approval ? "Enviando tu solicitud…" : "Uniéndote…";
    try {
      const { data, error } = await db.rpc("gyste_family_join", { p_code: code, p_follow: follow.checked });
      if (error) throw error;
      // v4: los fallos esperados llegan como respuesta {ok:false, error} (así el intento queda contado).
      if (data && data.ok === false) throw new Error(String(data.error || "GYSTE_FAMILIA_ERROR"));
      clearPending(storage);
      if (data?.pending) {
        status.textContent = `Solicitud enviada. Cuando ${preview.owner} la apruebe, verás el Patio en esta sección.`;
        yes.hidden = true; no.disabled = false; no.textContent = "Entendido"; return;
      }
      close(); celebrate(doc);
      if (data?.id) { try { storage?.setItem(SELECTED_KEY + "last", data.id); } catch {} }
      onJoined(data?.id || null);
    } catch (e) {
      status.className = "gp-status err"; status.textContent = errorText(e); no.disabled = false;
      const raw = String(e?.message || "");
      if (!/NO_EXISTE|NO_DISPONIBLE|LLENA|LIMITE/.test(raw)) yes.disabled = false; else clearPending(storage);
    }
  };
  try { dialog.showModal(); } catch { dialog.setAttribute("open", ""); }
}

// ---------- pantalla principal ----------
// r234 · Fotos y vídeos: «media» lo pone index.html y usa las mismas piezas que una publicación normal (carpeta privada,
// comprobación del archivo y subida reanudable). Sin «media», El Patio funciona como antes, solo con texto.
function mediaBox(doc, p, items, name, refresh) {
  const box = el(doc, "div", { class: "gp-media" + (items.length > 1 ? " multi" : "") });
  items.forEach((m, i) => {
    const video = String(m.type).startsWith("video/");
    const n = video
      ? el(doc, "video", { src: m.url, controls: true, playsinline: true, preload: "metadata", "aria-label": "Vídeo de " + name })
      : el(doc, "img", { src: m.url, alt: "Foto de " + name, decoding: "async", referrerpolicy: "no-referrer" });
    let retried = false; // el enlace privado caduca a los pocos minutos: se pide otro una sola vez
    n.addEventListener("error", async () => {
      if (retried || !n.isConnected) return; retried = true;
      try { const again = await refresh(p); if (again[i]?.url && n.isConnected) n.src = again[i].url; } catch {}
    });
    box.append(n);
  });
  return box;
}

export async function render({ db, me, host, media = null, active = () => true, openPost = () => {}, openProfile = () => {}, openChat = () => {}, storage, origin }) {
  if (!host || !me?.id) return;
  const doc = host.ownerDocument; ensureStyle(doc);
  const uid = me.id, live = () => active() && host.isConnected;
  const root = el(doc, "div", { class: "gp" });
  host.replaceChildren(root);
  const loading = el(doc, "p", { class: "gp-muted", role: "status", text: "Abriendo El Patio…" }); root.append(loading);

  const mine = await db.from("gyste_family_members").select("group_id,role").eq("user_id", uid);
  if (!live()) return;
  if (mine.error) {
    root.replaceChildren(hero(doc), el(doc, "div", { class: "gp-card" }, [el(doc, "p", { class: "gp-muted", text: errorText(mine.error) })]));
    return;
  }
  const ids = (mine.data || []).map(r => r.group_id);
  let groups = [];
  if (ids.length) {
    const g = await db.from("gyste_family_groups").select("id,owner_id,name,emoji,kind,invite_code,invite_expires_at,invites_open,created_at").in("id", ids).order("created_at", { ascending: true });
    if (!live()) return;
    if (g.error) { root.replaceChildren(el(doc, "p", { class: "gp-status err", text: errorText(g.error) })); return; }
    groups = g.data || [];
  }
  const ownedCount = groups.filter(g => g.owner_id === uid).length;
  const rerender = () => render({ db, me, host, media, active, openPost, openProfile, openChat, storage, origin });
  if (!groups.length) { root.replaceChildren(hero(doc), createCard(doc, { db, onCreated: id => { remember(storage, uid, id); rerender(); }, first: true })); return; }

  let selected = null;
  try { selected = storage?.getItem(SELECTED_KEY + uid) || storage?.getItem(SELECTED_KEY + "last"); } catch {}
  const group = groups.find(g => g.id === selected) || groups[0];
  remember(storage, uid, group.id);
  root.replaceChildren();
  if (groups.length > 1) {
    root.append(el(doc, "div", { class: "gp-chips", role: "group", "aria-label": "Tus Patios" },
      groups.map(g => el(doc, "button", { type: "button", "aria-pressed": String(g.id === group.id), text: `${g.emoji} ${g.name}`, onclick: () => { remember(storage, uid, g.id); rerender(); } }))));
  }
  await groupView(doc, root, { db, me, media, group, live, openPost, openProfile, openChat, origin, rerender, storage });
  if (!live()) return;
  if (ownedCount < 3) {
    const more = el(doc, "details", { class: "gp-card" }, [el(doc, "summary", { text: "➕ Crear otro Patio (otra rama de la familia, amigos de toda la vida…)" })]);
    more.append(createCard(doc, { db, onCreated: id => { remember(storage, uid, id); rerender(); } }));
    root.append(more);
  }
}
function remember(storage, uid, id) { try { storage?.setItem(SELECTED_KEY + uid, id); } catch {} }

function hero(doc) {
  return el(doc, "section", { class: "gp-hero" }, [
    el(doc, "span", { class: "gp-sun", "aria-hidden": "true", text: "🏡" }),
    el(doc, "h2", { text: "El Patio de tu familia" }),
    el(doc, "p", { text: "Un rincón privado para tu gente, viva donde viva: la familia de sangre, la adoptiva o la que elegimos. Todas cuentan." }),
    el(doc, "ol", { class: "gp-steps" }, [
      el(doc, "li", {}, [el(doc, "b", { text: "1" }), el(doc, "span", { text: "Ponle nombre a tu Patio." })]),
      el(doc, "li", {}, [el(doc, "b", { text: "2" }), el(doc, "span", { text: "Envía un solo enlace por WhatsApp, SMS o correo." })]),
      el(doc, "li", {}, [el(doc, "b", { text: "3" }), el(doc, "span", { text: "Con un toque, toda la familia queda conectada." })])])]);
}

function createCard(doc, { db, onCreated, first = false }) {
  let emoji = EMOJIS[0], kind = "familia";
  const kinds = KINDS.map(([k, e, label]) => el(doc, "button", { type: "button", "aria-pressed": String(k === kind), text: e + " " + label }));
  kinds.forEach((b, i) => b.onclick = () => { kind = KINDS[i][0]; kinds.forEach(x => x.setAttribute("aria-pressed", String(x === b))); });
  const name = el(doc, "input", { class: "gp-field", id: first ? "gp-name" : null, maxlength: "40", value: DEFAULT_NAME, autocomplete: "off", "aria-label": "Nombre del Patio" });
  const status = el(doc, "p", { class: "gp-status", role: "status" });
  const picks = EMOJIS.map(e => el(doc, "button", { type: "button", "aria-pressed": String(e === emoji), "aria-label": "Símbolo " + e, text: e }));
  picks.forEach(b => b.onclick = () => { emoji = b.textContent; picks.forEach(x => x.setAttribute("aria-pressed", String(x === b))); });
  const follow = el(doc, "input", { type: "checkbox", id: first ? "gp-create-follow" : null });   // v4: desactivado por defecto
  const followLabel = el(doc, "label", { class: "gp-check" }, [follow, el(doc, "span", { text: "Seguirnos mutuamente con quien de la familia también lo acepte (opcional, lo puedes cambiar después)." })]);
  const go = el(doc, "button", { type: "button", class: "gp-btn gp-main", text: "Crear nuestro Patio" });
  go.onclick = async () => {
    const value = name.value.trim();
    if (!value || value.length > 40) { status.className = "gp-status err"; status.textContent = "Escribe un nombre de 1 a 40 letras."; name.focus(); return; }
    go.disabled = true; status.className = "gp-status"; status.textContent = "Creando…";
    try {
      const { data, error } = await db.rpc("gyste_family_create", { p_name: value, p_emoji: emoji, p_kind: kind, p_follow: follow.checked });
      if (error) throw error;
      celebrate(doc); onCreated(data?.id || null);
    } catch (e) { status.className = "gp-status err"; status.textContent = errorText(e); go.disabled = false; }
  };
  return el(doc, "section", { class: "gp-card" }, [
    el(doc, "h3", { text: first ? "Empieza aquí" : "Nuevo Patio" }),
    el(doc, "label", { for: first ? "gp-name" : null, class: "gp-muted", text: "¿Cómo se llama vuestra familia o grupo?" }), name,
    el(doc, "div", { class: "gp-muted", text: "¿Qué familia sois? Todas cuentan:" }), el(doc, "div", { class: "gp-chips gp-kinds", role: "group", "aria-label": "Tipo de familia" }, kinds),
    el(doc, "div", { class: "gp-muted", text: "Elige un símbolo:" }), el(doc, "div", { class: "gp-emojis", role: "group", "aria-label": "Símbolo del Patio" }, picks),
    followLabel, go, status]);
}

async function requestsCard(doc, slot, { db, group, live, rerender }) {
  const q = await db.from("gyste_family_requests").select("user_id,requested_at").eq("group_id", group.id).eq("status", "pending").order("requested_at", { ascending: true });
  if (!live()) return;
  if (q.error) {
    if (!missingBackend(q.error)) slot.append(el(doc, "p", { class: "gp-status err", role: "status", text: "No se pudieron cargar las solicitudes. Vuelve a abrir El Patio." }));
    return;
  }
  const ids = (q.data || []).map(x => x.user_id);
  if (!ids.length) return;
  const names = new Map();
  const p = await db.from("gyste_profiles").select("user_id,display_name,username").in("user_id", ids);
  if (!live()) return;
  for (const x of p.data || []) names.set(x.user_id, x);
  const status = el(doc, "p", { class: "gp-status", role: "status" });
  const rows = ids.map(id => {
    const prof = names.get(id), name = prof?.display_name || "Alguien";
    const decide = async (ok, ev) => {
      if (!ok && !globalThis.confirm?.(`¿Rechazar a ${name}? No podrá volver a pedirlo.`)) return;
      const both = [...ev.currentTarget.parentElement.children]; both.forEach(b => { b.disabled = true; });
      status.className = "gp-status"; status.textContent = ok ? "Aprobando…" : "Rechazando…";
      try {
        const { error } = await db.rpc("gyste_family_decide", { p_group: group.id, p_user: id, p_accept: ok });
        if (error) throw error;
        if (live()) rerender();
      } catch (e) { status.className = "gp-status err"; status.textContent = errorText(e); both.forEach(b => { b.disabled = false; }); }
    };
    return el(doc, "div", {}, [
      el(doc, "strong", { text: name }), prof?.username ? el(doc, "span", { class: "gp-muted", text: " @" + prof.username }) : null,
      el(doc, "div", { class: "gp-row two" }, [
        el(doc, "button", { type: "button", class: "gp-btn gp-main", "aria-label": "Aprobar a " + name, text: "Aprobar", onclick: ev => decide(true, ev) }),
        el(doc, "button", { type: "button", class: "gp-btn gp-soft", "aria-label": "Rechazar a " + name, text: "Rechazar", onclick: ev => decide(false, ev) })])]);
  });
  slot.append(el(doc, "section", { class: "gp-card" }, [
    el(doc, "h3", { text: ids.length === 1 ? "1 persona pide entrar" : `${ids.length} personas piden entrar` }),
    el(doc, "p", { class: "gp-muted", text: "Aprueba solo a quien conozcas. Un nombre se puede inventar: si dudas, llámale antes. Al aprobarla verá también lo que ya habéis compartido." }),
    ...rows, status]));
}

async function groupView(doc, root, { db, me, media, group, live, openPost, openProfile, openChat, origin, rerender, storage }) {
  const uid = me.id, owner = group.owner_id === uid;
  const members = await db.from("gyste_family_members").select("user_id,role,joined_at,follow_family").eq("group_id", group.id).order("joined_at", { ascending: true });
  if (!live()) return;
  if (members.error) { root.append(el(doc, "p", { class: "gp-status err", text: errorText(members.error) })); return; }
  const memberIds = (members.data || []).map(m => m.user_id);
  const profiles = new Map();
  if (memberIds.length) {
    const p = await db.from("gyste_profiles").select("user_id,display_name,avatar_url").in("user_id", memberIds);
    if (!live()) return;
    for (const r of p.data || []) profiles.set(r.user_id, r);
  }
  const nameOf = id => id === uid ? "Tú" : (profiles.get(id)?.display_name || "Familiar");

  // Cabecera + caras
  const faces = el(doc, "div", { class: "gp-faces" }, memberIds.map(id => {
    const prof = profiles.get(id), img = safeImg(prof?.avatar_url);
    const av = el(doc, "span", { class: "gp-av", "aria-hidden": "true" }, img ? el(doc, "img", { src: img, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : initials(prof?.display_name));
    return el(doc, "button", { type: "button", class: "gp-face", "aria-label": "Ver perfil de " + nameOf(id), onclick: () => { if (id !== uid) openProfile(id); } }, [av, el(doc, "small", { text: nameOf(id) })]);
  }));
  root.append(el(doc, "section", { class: "gp-card" }, [
    el(doc, "div", { class: "gp-head" }, [el(doc, "span", { class: "gp-big", "aria-hidden": "true", text: group.emoji || "🏡" }),
      el(doc, "div", {}, [el(doc, "h2", { text: group.name }), el(doc, "div", { class: "gp-meta", text: [kindLabel(group.kind), memberIds.length === 1 ? "Solo tú, de momento" : `${memberIds.length} personas en el Patio`].filter(Boolean).join(" · ") })])]),
    faces]));

  // Invitar
  const link = inviteLink(group.invite_code, origin), text = inviteText(group, link);
  const inviteStatus = el(doc, "p", { class: "gp-status", role: "status" });
  const say = m => { inviteStatus.textContent = m; };
  const wa = el(doc, "a", { class: "gp-btn gp-wa", href: "https://wa.me/?text=" + encodeURIComponent(text), target: "_blank", rel: "noopener noreferrer", text: "Enviar por WhatsApp" });
  wa.style.display = "grid"; wa.style.placeItems = "center"; wa.style.textDecoration = "none"; wa.style.boxSizing = "border-box";
  const expires = Date.parse(group.invite_expires_at || "");
  const inviteOpen = group.invites_open !== false && !(Number.isFinite(expires) && expires <= Date.now());
  const newLink = el(doc, "button", { type: "button", class: "gp-btn gp-main", text: "Crear un enlace nuevo (7 días)", onclick: async ev => {
    ev.currentTarget.disabled = true;
    const { error } = await db.rpc("gyste_family_new_code", { p_group: group.id });
    if (error) { ev.currentTarget.disabled = false; inviteStatus.className = "gp-status err"; say(errorText(error)); } else if (live()) rerender();
  } });
  root.append(el(doc, "section", { class: "gp-card" }, inviteOpen ? [
    el(doc, "h3", { text: memberIds.length < 2 ? "Invita a tu familia" : "Invita a alguien más" }),
    el(doc, "p", { class: "gp-muted", text: "Comparte este enlace solo con tu familia. Quien lo abra podrá pedir entrar, y " + (owner ? "tú decidirás." : "la persona responsable decidirá.") + " Antes de esa aprobación no se ve nada de lo compartido." + (Number.isFinite(expires) ? " Válido hasta el " + new Date(expires).toLocaleDateString("es", { day: "numeric", month: "long" }) + "." : "") }),
    el(doc, "code", { class: "gp-link", text: link }),
    el(doc, "div", { class: "gp-row two" }, [wa, el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: "Compartir o copiar", onclick: () => share(doc, text, link, say) })]),
    inviteStatus] : [
    el(doc, "h3", { text: "Invitaciones cerradas" }),
    el(doc, "p", { class: "gp-muted", text: owner ? "Nadie nuevo puede entrar con el enlace anterior. Crea uno nuevo cuando quieras invitar." : "Ahora mismo no se puede invitar. Pídeselo a la persona responsable del Patio." }),
    owner ? newLink : null, inviteStatus]));

  // r259 · Solicitudes: solo las ve la persona responsable. Si la base aún no las tiene, no se muestra nada.
  if (owner) {
    const slot = el(doc, "div"); root.append(slot);
    await requestsCard(doc, slot, { db, group, live, rerender });
    if (!live()) return;
  }

  // Escribir solo para el Patio
  const others = memberIds.filter(id => id !== uid);
  const box = el(doc, "textarea", { class: "gp-field", maxlength: String(MAX_TEXT), placeholder: others.length ? "Cuéntale algo a tu familia…" : "Cuando se una tu familia, podrás escribirles aquí.", "aria-label": "Mensaje para El Patio", disabled: !others.length });
  const postStatus = el(doc, "p", { class: "gp-status", role: "status" });
  const send = el(doc, "button", { type: "button", class: "gp-btn gp-main", text: "Compartir solo con El Patio", disabled: !others.length });
  // Fotos y vídeos elegidos. El borrador se conserva si falla la conexión: al repetir no se sube dos veces.
  let files = [], draft = null, thumbs = [];
  const previews = el(doc, "div", { class: "gp-previews" });
  const input = media ? el(doc, "input", { type: "file", id: "gp-files", accept: "image/*,video/mp4,video/webm", multiple: true, hidden: true }) : null;
  const pick = media ? el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: "📷 Añadir fotos o vídeos", disabled: !others.length, onclick: () => input.click() }) : null;
  const clear = media ? el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: "Quitar lo elegido", hidden: true, onclick: () => choose([]) }) : null;
  const dropDraft = () => { const done = (draft?.transfers || []).filter(t => t.done).map(t => t.path); if (done.length && !draft.uncertain) Promise.resolve(media.remove(done)).catch(() => {}); draft = null; };
  function choose(list) {
    dropDraft(); files = list; thumbs.forEach(u => URL.revokeObjectURL(u)); thumbs = [];
    previews.replaceChildren(...files.map(f => { const u = URL.createObjectURL(f); thumbs.push(u); const v = String(f.type).startsWith("video/");
      return el(doc, v ? "video" : "img", v ? { src: u, muted: true, playsinline: true, preload: "metadata", "aria-label": "Vídeo elegido" } : { src: u, alt: "Foto elegida" }); }));
    clear.hidden = !files.length; pick.textContent = files.length ? "📷 Cambiar fotos o vídeos" : "📷 Añadir fotos o vídeos"; input.value = "";
  }
  if (input) input.addEventListener("change", () => {
    const list = [...input.files]; if (!list.length) return;
    const bad = media.validate(list); if (bad) { postStatus.className = "gp-status err"; postStatus.textContent = bad; input.value = ""; return; }
    postStatus.className = "gp-status"; postStatus.textContent = ""; choose(list);
  });
  send.onclick = async () => {
    const content = box.value.trim();
    if (!content && !files.length) { postStatus.className = "gp-status err"; postStatus.textContent = media ? "Escribe algo o elige una foto antes de compartir." : "Escribe algo antes de compartir."; box.focus(); return; }
    send.disabled = true; postStatus.className = "gp-status"; postStatus.textContent = "Compartiendo…";
    const id = draft?.id || globalThis.crypto?.randomUUID?.();
    if (!id) { postStatus.className = "gp-status err"; postStatus.textContent = "Tu navegador es muy antiguo para esto."; send.disabled = false; return; }
    const locked = [box, pick, clear].filter(Boolean); locked.forEach(x => { x.disabled = true; });
    const tell = t => { if (postStatus.isConnected) postStatus.textContent = t; };
    try {
      const row = { id, content, user_id: uid, audience: "selected", media_url: null, media_type: null, media_path: null };
      if (files.length) {
        draft = draft || { id, prepared: null, transfers: [], uncertain: false };
        if (draft.uncertain && await media.confirm(id)) draft.committed = true;
        if (!draft.committed) {
          if (!draft.prepared) { const ready = await media.prepare(files, tell); draft.prepared = ready; draft.transfers = ready.map(f => ({ path: media.path(id, f), url: null, done: false })); }
          const n = draft.prepared.length;
          for (let i = 0; i < n; i++) {
            const t = draft.transfers[i]; if (t.done) continue;
            tell(`Subiendo ${i + 1} de ${n}…`);
            await media.upload(t.path, draft.prepared[i], t, p => tell(`Subiendo ${i + 1} de ${n} · ${p} %`)); t.done = true;
          }
          const items = draft.transfers.map((t, i) => ({ path: t.path, type: draft.prepared[i].type }));
          row.media_path = items[0].path; row.media_type = items[0].type; if (items.length > 1) row.media_url = media.manifest(items);
        }
        tell("Compartiendo con tu familia…");
      }
      if (!draft?.committed) {
        if (draft) draft.uncertain = true;
        const { error } = await db.rpc("gyste_family_publish", { p_group: group.id, p_post: row });
        // Con archivos: si la respuesta se perdió, se pregunta al servidor antes de dar la publicación por fallida.
        if (error && !(draft && await media.confirm(id))) { if (draft && error.code) draft.uncertain = false; throw error; }
      }
      draft = null; if (media) choose([]);
      box.value = ""; postStatus.textContent = "Compartido solo con tu familia ❤️"; if (live()) setTimeout(() => live() && rerender(), 900);
    } catch (e) { postStatus.className = "gp-status err"; postStatus.textContent = e?.gysteText || errorText(e); send.disabled = false; }
    finally { locked.forEach(x => { x.disabled = false; }); }
  };
  root.append(el(doc, "section", { class: "gp-card" }, [
    el(doc, "h3", { text: "Para tu familia" }),
    el(doc, "p", { class: "gp-muted", text: media ? "Lo que compartas aquí solo lo verán las personas de este Patio." : "Lo que escribas aquí solo lo verán las personas de este Patio." }), box,
    media ? el(doc, "div", { class: "gp-pick" }, [previews, pick, clear, input]) : null, send, postStatus]));

  // Secretos: conversación privada entre dos personas del Patio (usa los mensajes privados de GYSTE).
  if (others.length) {
    root.append(el(doc, "section", { class: "gp-card" }, [
      el(doc, "h3", { text: "🤫 Secretos" }),
      el(doc, "p", { class: "gp-muted", text: "Una conversación solo entre tú y otra persona del Patio. El resto de la familia no la ve." }),
      el(doc, "div", { class: "gp-row two" }, others.map(id => el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: "Secreto con " + nameOf(id), onclick: () => openChat(id) })))]));
  }

  // Lo último de la familia (lo que cada persona puede ver según sus permisos)
  const wall = el(doc, "section", { class: "gp-card", "aria-label": "Lo último de tu familia" }, [el(doc, "h3", { text: "Lo último de tu familia" })]);
  root.append(wall);
  if (others.length) {
    const posts = await db.from("posts").select(media ? "id,user_id,content,media_type,media_url,media_path,audience,created_at" : "id,user_id,content,media_type,created_at").in("user_id", memberIds).order("created_at", { ascending: false }).limit(15);
    if (!live()) return;
    const list = posts.error ? [] : (posts.data || []);
    if (!list.length) wall.append(el(doc, "p", { class: "gp-muted", text: posts.error ? "No se pudo cargar ahora." : "Todavía nadie ha compartido nada. ¡Sé la primera persona!" }));
    let view = null; if (media && !media.lite() && list.some(p => p.media_type)) { try { view = await media.view(list); } catch {} if (!live()) return; }
    const refresh = async p => (await media.view([p]))(p);
    for (const p of list) {
      const shown = view && p.media_type ? view(p) : [];
      const kind = String(p.media_type || "");
      const extra = kind.startsWith("image/") ? "📷 Foto" : kind.startsWith("video/") ? "🎥 Vídeo" : kind.startsWith("audio/") ? "🎙 Audio" : "";
      wall.append(el(doc, "article", { class: "gp-post" }, [
        el(doc, "div", { class: "gp-meta", text: `${nameOf(p.user_id)} · ${timeAgo(p.created_at)}${extra ? " · " + extra : ""}` }),
        p.content ? el(doc, "p", { text: String(p.content).slice(0, 400) + (String(p.content).length > 400 ? "…" : "") }) : null,
        shown.length ? mediaBox(doc, p, shown, nameOf(p.user_id), refresh) : null,
        el(doc, "button", { type: "button", class: "gp-open", text: "Ver publicación ›", onclick: () => openPost(p.id) })]));
    }
  } else wall.append(el(doc, "p", { class: "gp-muted", text: "Aquí verás lo que comparta tu familia." }));

  // Ajustes
  const settingsStatus = el(doc, "p", { class: "gp-status", role: "status" });
  const fail = e => { settingsStatus.className = "gp-status err"; settingsStatus.textContent = errorText(e); };
  const settings = el(doc, "details", { class: "gp-card" }, [el(doc, "summary", { text: "⚙️ Ajustes de este Patio" })]);
  if (owner) {
    settings.append(el(doc, "p", { class: "gp-muted", text: "Si el enlace llegó a quien no debía, cámbialo: el anterior dejará de funcionar. El enlace nuevo dura 30 días." }),
      el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: "Cambiar el enlace", onclick: async ev => {
        if (!globalThis.confirm?.("¿Cambiar el enlace? El anterior dejará de funcionar.")) return;
        ev.currentTarget.disabled = true;
        const { error } = await db.rpc("gyste_family_new_code", { p_group: group.id });
        if (error) { ev.currentTarget.disabled = false; fail(error); } else if (live()) rerender();
      } }));
    for (const id of others) {
      settings.append(el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: "Quitar a " + nameOf(id), onclick: async ev => {
        if (!globalThis.confirm?.(`¿Quitar a ${nameOf(id)} de este Patio? Dejará de ver lo que compartís en El Patio y no podrá volver con el enlace.`)) return;
        ev.currentTarget.disabled = true;
        const { error } = await db.rpc("gyste_family_remove", { p_group: group.id, p_user: id });
        if (error) { ev.currentTarget.disabled = false; fail(error); } else if (live()) rerender();
      } }));
    }
  }
  if (owner && group.invites_open !== false) {
    settings.append(el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: "Apagar las invitaciones", onclick: async ev => {
      ev.currentTarget.disabled = true;
      const { error } = await db.rpc("gyste_family_invites_off", { p_group: group.id });
      if (error) { ev.currentTarget.disabled = false; fail(error); } else if (live()) rerender();
    } }));
  }
  if (owner && others.length) {
    const heir = el(doc, "select", { class: "gp-field", "aria-label": "Nueva persona responsable del Patio" },
      others.map(id => el(doc, "option", { value: id, text: nameOf(id) })));
    settings.append(el(doc, "p", { class: "gp-muted", text: "Traspasar el Patio: otra persona pasa a ser la responsable y tú sigues dentro como familia." }), heir,
      el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: "Traspasar el Patio", onclick: async ev => {
        const name = nameOf(heir.value);
        if (!globalThis.confirm?.(`¿Traspasar el Patio a ${name}? Tú dejarás de poder cambiar el enlace o quitar personas.`)) return;
        ev.currentTarget.disabled = true;
        const { error } = await db.rpc("gyste_family_transfer", { p_group: group.id, p_new_owner: heir.value });
        if (error) { ev.currentTarget.disabled = false; fail(error); } else if (live()) rerender();
      } }));
  }
  const mineRow = (members.data || []).find(m => m.user_id === uid);
  const followMine = el(doc, "input", { type: "checkbox", id: "gp-follow-" + group.id, checked: !!mineRow?.follow_family });
  followMine.onchange = async () => {
    followMine.disabled = true;
    const { error } = await db.rpc("gyste_family_set_follow", { p_group: group.id, p_on: followMine.checked });
    followMine.disabled = false;
    if (error) { followMine.checked = !followMine.checked; fail(error); }
    else { settingsStatus.className = "gp-status"; settingsStatus.textContent = followMine.checked ? "Listo: os seguiréis con quien también lo acepte." : "Listo. Los seguimientos que ya tengas se mantienen; puedes quitarlos desde cada perfil."; }
  };
  settings.append(el(doc, "label", { class: "gp-check", for: "gp-follow-" + group.id }, [followMine, el(doc, "span", { text: "Seguirnos mutuamente con la familia que también lo acepte" })]));
  const canLeave = !owner || others.length === 0;
  settings.append(canLeave
    ? el(doc, "button", { type: "button", class: "gp-btn gp-soft", text: owner ? "Cerrar este Patio" : "Salir de este Patio", onclick: async ev => {
        if (!globalThis.confirm?.(owner ? "¿Cerrar este Patio? Solo estás tú dentro." : "¿Salir de este Patio? Los seguimientos que ya tengas se mantienen.")) return;
        ev.currentTarget.disabled = true;
        const { error } = await db.rpc("gyste_family_leave", { p_group: group.id });
        if (error) { ev.currentTarget.disabled = false; fail(error); } else { try { storage?.removeItem(SELECTED_KEY + uid); } catch {} if (live()) rerender(); }
      } })
    : el(doc, "p", { class: "gp-muted", text: "Eres la persona responsable: para salir, primero traspasa el Patio." }),
    settingsStatus);
  root.append(settings);
}
