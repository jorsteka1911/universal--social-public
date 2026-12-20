// GYSTE r204 · «Eliminar mi cuenta» (Fase 1: solicitud con 28 días para arrepentirse).
// El borrado definitivo lo hace después la Fase 2 (función gyste-purge, solo el fundador la ejecuta).
export const CONFIRM_WORD = "ELIMINAR";
export const SUPPORT = "gyste.soporte@gmail.com";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export function fmtDate(iso) {
  const d = new Date(iso); if (isNaN(d)) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}
export function canSubmit(word, password) { return String(word || "").trim().toUpperCase() === CONFIRM_WORD && String(password || "").length >= 6; }
export function errorText(e) {
  const m = String(e?.message || e || "");
  if (/fundador/.test(m)) return "La cuenta del fundador está protegida y no se puede eliminar.";
  if (/identificarte|Invalid login|invalid_credentials/i.test(m)) return "La contraseña no es correcta. Inténtalo otra vez.";
  if (/en curso/.test(m)) return "La eliminación ya está en curso y no se puede cambiar.";
  if (/confirmación/.test(m)) return "Escribe ELIMINAR para confirmar.";
  return "No se pudo completar. Revisa tu conexión e inténtalo de nuevo.";
}
export function panelHTML() {
  return `<details class="gyste-baja" id="gyste-baja"><summary>⚠️ Eliminar mi cuenta</summary>
<p><b>Tienes 28 días para arrepentirte.</b> Desde ahora tu perfil deja de verse y se cierra la sesión en todos tus dispositivos. Si vuelves a entrar antes de que pasen 28 días, puedes cancelar.</p>
<p>Pasados los 28 días se borran para siempre tu perfil, tus publicaciones, fotos, vídeos, comentarios, los mensajes que tú enviaste, tu negocio y tus archivos. Los mensajes que otras personas te enviaron se quedan en sus conversaciones como «Usuario eliminado».</p>
<p class="muted">¿Dudas? Escribe a <a href="mailto:${SUPPORT}">${SUPPORT}</a>.</p>
<form id="gyste-baja-form" novalidate>
<label for="gyste-baja-pass">Tu contraseña</label><input id="gyste-baja-pass" class="field" type="password" autocomplete="current-password" required>
<label for="gyste-baja-word">Escribe <b>${CONFIRM_WORD}</b> para confirmar</label><input id="gyste-baja-word" class="field" autocomplete="off" autocapitalize="characters" maxlength="20" required>
<button class="danger full" id="gyste-baja-go" disabled>Eliminar mi cuenta</button>
<p id="gyste-baja-status" role="status" aria-live="polite"></p></form></details>`;
}
export function bannerHTML(req) {
  return `<section class="panel gyste-baja-banner" role="alert"><h2>Tu cuenta está en proceso de eliminación</h2><p>Tu perfil está oculto. Se borrará para siempre el <b>${esc(fmtDate(req.purge_after))}</b>.</p>
<form id="gyste-baja-cancel-form" novalidate><label for="gyste-baja-cancel-pass">Para cancelar, escribe tu contraseña</label><input id="gyste-baja-cancel-pass" class="field" type="password" autocomplete="current-password" required>
<button class="primary full" id="gyste-baja-cancel">Cancelar la eliminación y recuperar mi cuenta</button><p id="gyste-baja-cancel-status" role="status" aria-live="polite"></p></form></section>`;
}
async function reauth(db, email, password) {
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export function bindPanel({ root, db, user, onDone }) {
  const f = root.querySelector("#gyste-baja-form"); if (!f) return;
  const pass = f.querySelector("#gyste-baja-pass"), word = f.querySelector("#gyste-baja-word"), go = f.querySelector("#gyste-baja-go"), st = f.querySelector("#gyste-baja-status");
  const upd = () => { go.disabled = !canSubmit(word.value, pass.value) || f.dataset.busy === "1"; };
  pass.oninput = upd; word.oninput = upd;
  f.onsubmit = async e => {
    e.preventDefault(); if (!canSubmit(word.value, pass.value) || f.dataset.busy === "1") return;
    if (!confirm("¿Seguro? Tu perfil se ocultará ahora y se borrará para siempre dentro de 28 días si no cancelas.")) return;
    f.dataset.busy = "1"; upd(); st.textContent = "Comprobando…";
    try {
      await reauth(db, user.email, pass.value);
      const { data, error } = await db.rpc("gyste_request_account_deletion", { p_mode: "delete", p_confirm: CONFIRM_WORD, p_source: "app" });
      if (error) throw error;
      if (data?.status !== "pending" || data?.mode !== "delete") throw new Error("no confirmado");
      st.textContent = "Solicitud registrada. Se borrará el " + fmtDate(data.purge_after) + ". Cerrando sesión…";
      onDone?.(data);
    } catch (err) { st.textContent = errorText(err); }
    finally { pass.value = ""; f.dataset.busy = "0"; upd(); }
  };
}
export async function pendingRequest(db, uid) {
  const { data, error } = await db.from("gyste_account_deletion_requests").select("status,mode,purge_after").eq("user_id", uid).maybeSingle();
  if (error || !data) return null;
  return data;
}
export function bindBanner({ root, db, user, onCancelled }) {
  const f = root.querySelector("#gyste-baja-cancel-form"); if (!f) return;
  const pass = f.querySelector("#gyste-baja-cancel-pass"), st = f.querySelector("#gyste-baja-cancel-status"), b = f.querySelector("#gyste-baja-cancel");
  f.onsubmit = async e => {
    e.preventDefault(); if (b.disabled) return;
    if (String(pass.value).length < 6) { st.textContent = "Escribe tu contraseña."; return; }
    b.disabled = true; st.textContent = "Comprobando…";
    try {
      await reauth(db, user.email, pass.value);
      const { data, error } = await db.rpc("gyste_cancel_account_deletion");
      if (error) throw error;
      if (data !== true) { st.textContent = "No se pudo cancelar: la eliminación ya está en curso."; return; }
      st.textContent = "¡Cuenta recuperada! Tu perfil vuelve a verse.";
      onCancelled?.();
    } catch (err) { st.textContent = errorText(err); }
    finally { pass.value = ""; b.disabled = false; }
  };
}
