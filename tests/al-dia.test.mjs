// r184 · «Ya estás al día» al final de Mi Círculo.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const src = html.match(/function gysteAlDiaHTML\(rows,page,now=new Date\(\)\)\{[\s\S]*?\n\}/)[0];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const gysteAlDiaHTML = new Function("esc", src + "; return gysteAlDiaHTML;")(esc);
const at = (iso) => new Date(iso);

test("aparece solo al final de Mi Círculo y sin más páginas", () => {
  assert.match(html, /general&&homeFilter==="circle"&&!hasNext&&communityCards\.length\?gysteAlDiaHTML\(data,page\)/);
  assert.match(html, /name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}-[a-z0-9-]+"/);
});

test("cuenta los días que cubre lo que has visto", () => {
  const now = at("2026-12-20T12:00:00");
  const out = gysteAlDiaHTML([{ created_at: "2026-12-17T09:00:00" }, { created_at: "2026-12-20T08:00:00" }], 0, now);
  assert.match(out, /Ya estás al día/);
  assert.match(out, /últimos 4 días/);
  assert.match(out, /🌿/);
  assert.match(gysteAlDiaHTML([{ created_at: "2026-12-20T08:00:00" }], 0, now), /de hoy/);
  assert.match(gysteAlDiaHTML([{ created_at: "2026-12-20T08:00:00" }], 2, now), /final de tu círculo/);
  assert.match(gysteAlDiaHTML([{ created_at: "2026-01-01T08:00:00" }], 0, now), /últimos meses/);
});

test("de noche invita a descansar", () => {
  const out = gysteAlDiaHTML([{ created_at: "2026-12-20T08:00:00" }], 0, at("2026-12-20T23:30:00"));
  assert.match(out, /🌙/); assert.match(out, /Descansa/);
});

test("ROMPER: sin publicaciones o fechas rotas no muestra nada", () => {
  assert.equal(gysteAlDiaHTML([], 0), "");
  assert.equal(gysteAlDiaHTML(null, 0), "");
  assert.equal(gysteAlDiaHTML([{ created_at: "no-es-fecha" }, {}], 0), "");
});

test("ROMPER: no mete HTML de las publicaciones", () => {
  const out = gysteAlDiaHTML([{ created_at: "2026-12-20T08:00:00", content: "<img src=x onerror=alert(1)>" }], 0, at("2026-12-20T12:00:00"));
  assert.ok(!out.includes("<img"));
});
