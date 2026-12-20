import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canSubmit, errorText, panelHTML, bannerHTML, bindPanel, bindBanner, pendingRequest, CONFIRM_WORD } from "../gyste-eliminar-cuenta-v01.mjs";
test("r204: solo se puede enviar con ELIMINAR y contraseña", () => {
  assert.equal(canSubmit("ELIMINAR", "secreto1"), true);
  assert.equal(canSubmit(" eliminar ", "secreto1"), true);
  assert.equal(canSubmit("ELIMINA", "secreto1"), false);
  assert.equal(canSubmit("ELIMINAR", ""), false);
  assert.equal(canSubmit("", "secreto1"), false);
});
test("r204: mensajes claros y cuenta del fundador protegida", () => {
  assert.match(errorText(new Error("gyste_account: la cuenta del fundador está protegida")), /fundador está protegida/);
  assert.match(errorText({ message: "Invalid login credentials" }), /contraseña no es correcta/);
  assert.match(errorText(new Error("gyste_account: la eliminación ya está en curso")), /en curso/);
  assert.match(errorText(new Error("x")), /No se pudo completar/);
});
test("r204: el texto explica los 28 días, qué se borra y el contacto", () => {
  const h = panelHTML();
  assert.match(h, /28 días/); assert.match(h, /Usuario eliminado/); assert.match(h, /gyste\.soporte@gmail\.com/);
  assert.match(h, /id="gyste-baja-go" disabled/);
  assert.ok(!bannerHTML({ purge_after: "<script>" }).includes("<script>"));
});
function dom(html) {
  // mini DOM: solo lo que usan bindPanel/bindBanner
  const els = {};
  const mk = id => (els[id] = { id, value: "", disabled: /disabled/.test((html.match(new RegExp(`id="${id}"[^>]*`)) || [""])[0]), textContent: "", dataset: {} });
  for (const id of [...html.matchAll(/id="([^"]+)"/g)].map(m => m[1])) mk(id);
  const form = els["gyste-baja-form"] || els["gyste-baja-cancel-form"];
  form.querySelector = sel => els[sel.slice(1)];
  return { els, root: { querySelector: sel => els[sel.slice(1)] } };
}
test("r204: pide de nuevo la contraseña y luego la solicitud con modo delete", async () => {
  const { els, root } = dom(panelHTML());
  const calls = [];
  const db = { auth: { signInWithPassword: async a => { calls.push(["login", a.email]); return { error: null }; } },
    rpc: async (fn, args) => { calls.push([fn, args]); return { data: { status: "pending", mode: "delete", purge_after: "2027-01-17T00:00:00Z" }, error: null }; } };
  globalThis.confirm = () => true;
  let done = null;
  bindPanel({ root, db, user: { id: "u", email: "a@b.c" }, onDone: d => { done = d; } });
  els["gyste-baja-pass"].value = "secreto1"; els["gyste-baja-word"].value = CONFIRM_WORD; els["gyste-baja-word"].oninput();
  assert.equal(els["gyste-baja-go"].disabled, false);
  await els["gyste-baja-form"].onsubmit({ preventDefault() {} });
  assert.deepEqual(calls[0], ["login", "a@b.c"]);
  assert.deepEqual(calls[1], ["gyste_request_account_deletion", { p_mode: "delete", p_confirm: "ELIMINAR", p_source: "app" }]);
  assert.equal(done.status, "pending"); assert.equal(els["gyste-baja-pass"].value, "");
});
test("r204 [romper]: contraseña mal → no se pide la eliminación; si cancela el aviso → nada", async () => {
  const { els, root } = dom(panelHTML());
  const calls = [];
  const db = { auth: { signInWithPassword: async () => ({ error: { message: "Invalid login credentials" } }) }, rpc: async fn => { calls.push(fn); return { data: null, error: null }; } };
  globalThis.confirm = () => true;
  bindPanel({ root, db, user: { id: "u", email: "a@b.c" } });
  els["gyste-baja-pass"].value = "malamala"; els["gyste-baja-word"].value = "ELIMINAR";
  await els["gyste-baja-form"].onsubmit({ preventDefault() {} });
  assert.equal(calls.length, 0); assert.match(els["gyste-baja-status"].textContent, /contraseña no es correcta/);
  globalThis.confirm = () => false; let logins = 0; db.auth.signInWithPassword = async () => { logins++; return { error: null }; };
  await els["gyste-baja-form"].onsubmit({ preventDefault() {} });
  assert.equal(logins, 0);
});
test("r204: cancelar dentro de los 28 días", async () => {
  const { els, root } = dom(bannerHTML({ purge_after: "2027-01-17T00:00:00Z" }));
  const calls = []; let ok = false;
  const db = { auth: { signInWithPassword: async () => ({ error: null }) }, rpc: async fn => { calls.push(fn); return { data: true, error: null }; } };
  bindBanner({ root, db, user: { id: "u", email: "a@b.c" }, onCancelled: () => { ok = true; } });
  els["gyste-baja-cancel-pass"].value = "secreto1";
  await els["gyste-baja-cancel-form"].onsubmit({ preventDefault() {} });
  assert.deepEqual(calls, ["gyste_cancel_account_deletion"]); assert.equal(ok, true);
});
test("r204: consulta solo su propia solicitud", async () => {
  const q = []; const db = { from: t => ({ select: c => ({ eq: (k, v) => ({ maybeSingle: async () => { q.push([t, c, k, v]); return { data: { status: "pending", mode: "delete" }, error: null }; } }) }) }) };
  assert.equal((await pendingRequest(db, "me")).status, "pending");
  assert.deepEqual(q[0], ["gyste_account_deletion_requests", "status,mode,purge_after", "user_id", "me"]);
});
test("r204: index.html conecta el panel en el perfil y el aviso para cancelar", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /gyste-eliminar-cuenta-v01\.mjs\?v=r204/);
  assert.match(html, /id="logout">Salir de mi cuenta<\/button><\/div><div id="gyste-baja-slot"><\/div>/);
  assert.match(html, /<div id="gyste-baja-banner-slot"><\/div><div id="gyste-tip-slot">/);
});
