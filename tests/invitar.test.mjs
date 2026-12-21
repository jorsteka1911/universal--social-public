// r191 · Invitar a GYSTE.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as I from "../gyste-invitar-v01.mjs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("texto de invitación universal, con el primer nombre y sin datos privados", () => {
  assert.match(I.inviteText("Ana María Pérez"), /^Ana te invita a GYSTE/);
  assert.match(I.inviteText(""), /^Te invito a GYSTE/);
  assert.match(I.inviteText(null), /gratis para mayores de 18 años/);
  assert.doesNotMatch(I.inviteText(null), /llama/i);
  assert.ok(!/Cuba|España/.test(I.inviteText("x")), "universal");
  assert.ok(I.inviteText("a".repeat(500)).length < 400);
  assert.equal(I.INVITE_URL, "https://gyste-app.vercel.app/");
  assert.ok(!/[?&](ref|uid|id)=/.test(I.INVITE_URL), "el enlace no lleva datos de quien invita");
});

test("compartir: menú del teléfono, copiar o WhatsApp", async () => {
  let got; assert.equal(await I.shareInvite({ nav: { share: async d => { got = d; } }, name: "Luis" }), "shared");
  assert.equal(got.url, I.INVITE_URL); assert.match(got.text, /^Luis te invita/);
  assert.equal(await I.shareInvite({ nav: { share: async () => { throw Object.assign(new Error(), { name: "AbortError" }); } } }), "cancelled");
  let copied; assert.equal(await I.shareInvite({ nav: { clipboard: { writeText: async t => { copied = t; } } } }), "copied");
  assert.ok(copied.endsWith(I.INVITE_URL));
  let opened; assert.equal(await I.shareInvite({ nav: {}, open: u => { opened = u; } }), "whatsapp");
  assert.match(opened, /^https:\/\/wa\.me\/\?text=/);
  // [romper] share falla sin ser cancelación → cae a copiar
  assert.equal(await I.shareInvite({ nav: { share: async () => { throw new Error("x"); }, clipboard: { writeText: async () => {} } } }), "copied");
  // [romper] sin navigator
  assert.equal(await I.shareInvite({ nav: undefined }), "whatsapp");
  assert.equal(I.statusText("cancelled"), ""); assert.match(I.statusText("copied"), /copiada/);
});

test("index.html: botón en el menú y en Instalar, carga perezosa", () => {
  assert.match(html, /data-gyste-invite><span aria-hidden="true">🎁<\/span><span>Invitar a GYSTE/);
  assert.match(html, /class="primary full" data-gyste-invite>🎁 Invitar a mi familia y amistades/);
  assert.match(html, /import\("\/gyste-invitar-v01\.mjs\?v=r207-beta"\)/);
  assert.match(html, /gysteMaybeTip\(\);gysteBindInvite\(\);/);
});
