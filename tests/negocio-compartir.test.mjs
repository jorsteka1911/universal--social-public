import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { businessUrl, businessText, shareBusiness, businessStatusText } from "../gyste-invitar-v01.mjs";
const ID = "22222222-2222-4222-8222-222222222222";
test("r198: enlace de la ficha solo con un identificador válido", () => {
  assert.equal(businessUrl(ID), "https://gyste-app.vercel.app/?negocio=" + ID);
  assert.equal(businessUrl("<script>"), "https://gyste-app.vercel.app/");
  assert.equal(businessUrl(null), "https://gyste-app.vercel.app/");
});
test("r198: texto con nombre, actividad y ciudad", () => {
  const t = businessText({ name: "Dulces", city: "La Habana" }, "Comercio");
  assert.match(t, /Dulces \(Comercio · La Habana\)/);
  assert.match(businessText({}, ""), /^🏪 Un negocio\./);
  assert.ok(businessText({ name: "x".repeat(500) }).length < 200);
});
test("r198: compartir → portapapeles → WhatsApp", async () => {
  const shared = [];
  assert.equal(await shareBusiness({ nav: { share: async d => shared.push(d) }, biz: { id: ID, name: "D" } }), "shared");
  assert.equal(shared[0].url, businessUrl(ID));
  assert.equal(await shareBusiness({ nav: { share: async () => { const e = new Error(); e.name = "AbortError"; throw e; } }, biz: { id: ID } }), "cancelled");
  let copied = ""; assert.equal(await shareBusiness({ nav: { clipboard: { writeText: async t => { copied = t; } } }, biz: { id: ID } }), "copied");
  assert.ok(copied.endsWith(businessUrl(ID)));
  let opened = ""; assert.equal(await shareBusiness({ nav: {}, biz: { id: ID }, open: u => { opened = u; } }), "whatsapp");
  assert.ok(opened.startsWith("https://wa.me/?text="));
  assert.equal(businessStatusText("cancelled"), "");
});
test("r198: index.html usa el módulo nuevo y limpia ?negocio=", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes("gyste-invitar-v01.mjs?v=r207-beta"));
  assert.ok(!html.includes("gyste-invitar-v01.mjs?v=r191"));
  assert.match(html, /searchParams\.delete\("negocio"\)/);
  assert.match(html, /data-business-share=/);
});
test("r201: «Ver la zona en el mapa» solo con ciudad y con texto codificado", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const src = html.match(/function businessMapUrl\(x\)\{[^\n]*\}/)[0];
  const businessMapUrl = new Function(src + ";return businessMapUrl;")();
  assert.equal(businessMapUrl({ name: "Dulces", city: "La Habana" }), "https://www.google.com/maps/search/?api=1&query=Dulces%2C%20La%20Habana");
  assert.equal(businessMapUrl({ name: "Sin ciudad", city: "  " }), "");
  assert.equal(businessMapUrl(null), "");
  const evil = businessMapUrl({ name: '"><script>x</script>&a=1', city: "Vigo" });
  assert.ok(evil.startsWith("https://www.google.com/maps/search/?api=1&query=") && !/[<>"&]/.test(evil.slice(48)));
  assert.ok(businessMapUrl({ name: "x".repeat(500), city: "Vigo" }).length < 260);
  assert.match(html, /rel="noopener noreferrer">📍 Ver la zona en el mapa/);
});
