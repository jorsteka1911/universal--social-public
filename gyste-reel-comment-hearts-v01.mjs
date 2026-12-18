// Adds persisted per-comment reactions without replacing the video, composer or replies.
export function bindCommentHearts(list, db, active) {
 const pending = new Set();
 const doc = list.ownerDocument;
 let revision = 0, closed = false;
 const valid = () => !closed && active() && list.isConnected;
 const report = doc.createElement("span");
 report.className = "reel-heart-status";
 report.setAttribute("role", "status");

 function paint(button, state) {
  button.setAttribute("aria-pressed", String(state.liked));
  button.setAttribute("aria-label", (state.liked ? "Quitar corazón" : "Dar corazón") + " · " + state.hearts);
  button.firstChild.textContent = state.liked ? "♥" : "♡";
  button.lastChild.textContent = String(state.hearts);
 }
 function mount(row, state) {
  if (row.querySelector(".reel-comment-heart")) return;
  const button = doc.createElement("button");
  const glyph = doc.createElement("span"), count = doc.createElement("span");
  glyph.setAttribute("aria-hidden", "true"); count.setAttribute("aria-hidden", "true");
  button.type = "button"; button.className = "reel-comment-heart";
  button.append(glyph, count);
  paint(button, state);
  button.onclick = async () => {
   const id = row.dataset.reelCommentId;
   if (!valid() || pending.has(id)) return;
   pending.add(id); button.disabled = true; report.textContent = ""; report.remove();
   try {
    const { data, error } = await db.rpc("gyste_reel_comment_heart_set", {
     p_comment_id: id, p_liked: button.getAttribute("aria-pressed") !== "true"
    });
    if (!valid()) return;
    if (error || data?.length !== 1 || data[0].comment_id !== id) throw new Error("heart save");
    if (button.isConnected) paint(button, data[0]);
   } catch {
    if (valid() && row.isConnected) { row.append(report); report.textContent = "No se pudo guardar el corazón. Vuelve a intentarlo."; }
   } finally {
    pending.delete(id); button.disabled = false;
    if (valid() && !button.isConnected) void refresh();
   }
  };
  row.append(button);
 }
 async function refresh() {
  const turn = ++revision;
  if (!valid()) return;
  const rows = [...list.querySelectorAll("[data-reel-comment-id]")];
  const ids = [...new Set(rows.map(row => row.dataset.reelCommentId))].filter(Boolean).slice(0, 300);
  if (!ids.length) return;
  try {
   const { data, error } = await db.rpc("gyste_reel_comment_heart_state", { p_comment_ids: ids });
   if (!valid() || turn !== revision || error || !Array.isArray(data)) return;
   const byId = new Map(data.map(state => [state.comment_id, state]));
   for (const row of rows) {
    const id = row.dataset.reelCommentId;
    if (row.isConnected && byId.has(id) && !pending.has(id)) mount(row, byId.get(id));
   }
  } catch { /* Older deployments remain usable without reaction controls. */ }
 }
 const observer = new MutationObserver(() => void refresh());
 observer.observe(list, { childList: true });
 void refresh();
 return () => { closed = true; observer.disconnect(); report.remove(); };
}
