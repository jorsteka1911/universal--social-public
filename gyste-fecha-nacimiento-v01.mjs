// GYSTE · Fecha de nacimiento privada (r182).
// La fecha se guarda en el servidor en una tabla privada (gyste_private.birth_dates). Nadie más la ve:
// ni el perfil, ni otras personas, ni la búsqueda. Solo la propia persona, con gyste_my_birth_date().
// Si la base de datos todavía no tiene r182, este módulo no hace nada.
export const ASK_KEY = "gyste-fecha-pedida-v1:";
export const MIN_DATE = "1900-01-01";

export function isoToday(now = new Date()) {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}
// Edad en años cumplidos, o null si la fecha no es válida (formato, día imposible, futuro, antes de 1900).
export function ageFrom(value, now = new Date()) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (value < MIN_DATE || value > isoToday(now)) return null;
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
  return age;
}
// Mensaje claro para cada respuesta del servidor.
export function errorText(error) {
  const raw = String(error?.message || error || "");
  if (raw.includes("GYSTE_MENOR")) return "GYSTE es, por ahora, solo para personas de 18 años o más.";
  if (raw.includes("GYSTE_FECHA_NO_VALIDA")) return "Esa fecha no es válida. Revísala.";
  if (raw.includes("GYSTE_FECHA_YA_GUARDADA")) return "Tu fecha ya estaba guardada. Si es incorrecta, usa «Corregir».";
  if (raw.includes("GYSTE_IDENTIFICACION_ANTIGUA")) return "Por seguridad, escribe tu contraseña para corregir la fecha.";
  if (raw.includes("GYSTE_CORRECCION_RECIENTE")) return "Ya la corregiste hace poco. Solo se puede corregir una vez cada 30 días.";
  if (raw.includes("GYSTE_SIN_FECHA")) return "Todavía no has guardado tu fecha.";
  return "No se pudo guardar ahora. Inténtalo más tarde.";
}
// ¿El servidor todavía no tiene r182? (función inexistente)
export function missingFunction(error) {
  const code = String(error?.code || ""), raw = String(error?.message || "");
  return code === "PGRST202" || code === "42883" || /could not find the function|does not exist/i.test(raw);
}

function el(doc, tag, props = {}, kids = []) {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text") n.textContent = v; else if (k in n && k !== "list") n[k] = v; else n.setAttribute(k, v);
  }
  for (const k of kids) n.append(k);
  return n;
}
function dialogBase(doc, title, intro) {
  const d = el(doc, "dialog", { className: "gyste-fecha-dialog", "aria-labelledby": "gyste-fecha-title" });
  d.append(el(doc, "h2", { id: "gyste-fecha-title", text: title }), el(doc, "p", { className: "muted", text: intro }));
  return d;
}
function privacyNote(doc) {
  return el(doc, "p", { className: "muted gyste-fecha-note", text: "🔒 Privada: solo sirve para comprobar que tienes 18 años o más. No aparece en tu perfil, nadie más la ve y no se usa para publicidad. Se borra si eliminas tu cuenta." });
}

// Pide la fecha UNA vez por sesión a quien todavía no la ha dado. No inventa ninguna fecha.
export async function askOnce({ db, uid, doc = document, storage = globalThis.sessionStorage, active = () => true }) {
  if (!db || !uid) return "skip";
  try { if (storage?.getItem(ASK_KEY + uid)) return "skip"; } catch {}
  const { data, error } = await db.rpc("gyste_my_birth_date");
  if (!active()) return "skip";
  if (error) return missingFunction(error) ? "no-server" : "skip";
  if (data) return "has-date";
  try { storage?.setItem(ASK_KEY + uid, "1"); } catch {}
  return showAsk({ db, doc, active });
}

function showAsk({ db, doc, active }) {
  return new Promise(resolve => {
    const d = dialogBase(doc, "🎂 Tu fecha de nacimiento", "Para cumplir las normas de edad, GYSTE necesita tu fecha de nacimiento. Solo se pide una vez.");
    const input = el(doc, "input", { type: "date", className: "field", id: "gyste-fecha-input", min: MIN_DATE, max: isoToday(), autocomplete: "bday" });
    const label = el(doc, "label", { htmlFor: "gyste-fecha-input", text: "Fecha de nacimiento" });
    const age = el(doc, "p", { className: "muted", "aria-live": "polite", text: "" });
    const status = el(doc, "p", { className: "notice", role: "status", "aria-live": "polite" });
    const save = el(doc, "button", { type: "button", className: "primary full", text: "Guardar en privado" });
    const later = el(doc, "button", { type: "button", className: "secondary full", text: "Ahora no" });
    input.oninput = () => { const a = ageFrom(input.value); age.textContent = a === null ? "" : "Edad: " + a + " años"; };
    const close = r => { try { d.close(); } catch {} d.remove(); resolve(r); };
    later.onclick = () => close("later");
    d.addEventListener("cancel", e => { e.preventDefault(); close("later"); });
    save.onclick = async () => {
      const a = ageFrom(input.value);
      if (a === null) { status.textContent = "Elige una fecha válida."; return; }
      if (a < 18) { status.textContent = errorText("GYSTE_MENOR"); return; }
      save.disabled = later.disabled = true; status.textContent = "Guardando…";
      const { error } = await db.rpc("gyste_set_birth_date", { p_birth: input.value });
      if (!active()) return close("skip");
      save.disabled = later.disabled = false;
      if (error) { status.textContent = errorText(error); return; }
      status.textContent = "Guardada en privado. Gracias.";
      setTimeout(() => close("saved"), 900);
    };
    d.append(label, input, age, privacyNote(doc), status, save, later);
    doc.body.append(d);
    try { d.showModal(); } catch { d.setAttribute("open", ""); }
    input.focus?.();
  });
}

// Panel «Mi fecha de nacimiento (privada)»: verla, darla o corregirla de forma segura.
export async function openPanel({ db, user, doc = document, active = () => true }) {
  if (!db || !user?.id) return;
  const d = dialogBase(doc, "🎂 Mi fecha de nacimiento", "Solo tú la ves.");
  const current = el(doc, "p", { className: "gyste-fecha-current", text: "Cargando…" });
  const input = el(doc, "input", { type: "date", className: "field", id: "gyste-fecha-panel-input", min: MIN_DATE, max: isoToday(), autocomplete: "bday" });
  const label = el(doc, "label", { htmlFor: "gyste-fecha-panel-input", text: "Fecha" });
  const passLabel = el(doc, "label", { htmlFor: "gyste-fecha-pass", text: "Tu contraseña (por seguridad)", hidden: true });
  const pass = el(doc, "input", { type: "password", className: "field", id: "gyste-fecha-pass", autocomplete: "current-password", hidden: true });
  const status = el(doc, "p", { className: "notice", role: "status", "aria-live": "polite" });
  const action = el(doc, "button", { type: "button", className: "primary full", text: "Guardar" });
  const closeBtn = el(doc, "button", { type: "button", className: "secondary full", text: "Cerrar" });
  const close = () => { try { d.close(); } catch {} d.remove(); };
  closeBtn.onclick = close;
  d.append(current, label, input, passLabel, pass, privacyNote(doc), status, action, closeBtn);
  doc.body.append(d);
  try { d.showModal(); } catch { d.setAttribute("open", ""); }

  let { data, error } = await db.rpc("gyste_my_birth_date");
  if (!active()) return close();
  if (error) {
    current.textContent = missingFunction(error) ? "Esta opción estará disponible muy pronto." : "No se pudo consultar ahora.";
    label.hidden = input.hidden = action.hidden = true; return;
  }
  let has = !!data;
  const paint = () => {
    current.textContent = has ? "Guardada: " + new Date(data + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "Todavía no la has guardado.";
    action.textContent = has ? "Corregir fecha" : "Guardar en privado";
  };
  paint();
  action.onclick = async () => {
    const a = ageFrom(input.value);
    if (a === null) { status.textContent = "Elige una fecha válida."; return; }
    if (a < 18) { status.textContent = errorText("GYSTE_MENOR"); return; }
    action.disabled = true; status.textContent = "Guardando…";
    try {
      if (has && !pass.hidden) {
        if (!pass.value) { status.textContent = "Escribe tu contraseña."; return; }
        const re = await db.auth.signInWithPassword({ email: user.email, password: pass.value });
        pass.value = "";
        if (re.error) { status.textContent = "La contraseña no es correcta."; return; }
      }
      const { error: e } = await db.rpc(has ? "gyste_correct_birth_date" : "gyste_set_birth_date", { p_birth: input.value });
      if (!active()) return close();
      if (e) {
        if (String(e.message || "").includes("GYSTE_IDENTIFICACION_ANTIGUA")) { pass.hidden = passLabel.hidden = false; pass.focus?.(); }
        status.textContent = errorText(e); return;
      }
      has = true; data = input.value; paint(); pass.hidden = passLabel.hidden = true;
      status.textContent = "Guardada en privado.";
    } finally { action.disabled = false; }
  };
}
