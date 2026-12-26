import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import * as I from "../gyste-idiomas-v01.mjs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8"), src = readFileSync(new URL("../gyste-idiomas-v01.mjs", import.meta.url), "utf8");
test("seis temas de seis frases, completas y sin repetir", () => {
  assert.equal(I.LEVELS.length, 6); assert.equal(I.TOTAL, 36);
  const all = I.LEVELS.flatMap(l => l[1]); assert.equal(new Set(all.map(p => p[0])).size, 36);
  for (const p of all) { assert.equal(p.length, 3); assert.ok(p.every(x => x.trim().length > 2), p[0]); }
});
test("el progreso es local, por cuenta y descarta datos raros", () => {
  const m = new Map(), st = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const s = I.known(st, "a"); s.add("I miss you."); assert.ok(I.save(st, "a", s)); assert.deepEqual([...I.known(st, "a")], ["I miss you."]); assert.equal(I.known(st, "b").size, 0);
  m.set("gyste-ingles-v1:a", '["<img>",5]'); assert.equal(I.known(st, "a").size, 0); m.set("gyste-ingles-v1:a", "{"); assert.equal(I.known(st, "a").size, 0);
  assert.equal(I.save({ setItem() { throw Error("lleno"); } }, "a", s), false);
});
test("elige una voz inglesa, mejor la del propio teléfono", () => {
  assert.equal(I.pickVoice([{ lang: "es-ES", localService: true }]), null);
  assert.equal(I.pickVoice([{ lang: "en-US", localService: false }, { lang: "en_GB", localService: true, n: 1 }]).n, 1);
});
test("sin red, sin base de datos y sin innerHTML; montado en Aprender", () => {
  assert.ok(!/fetch\(|innerHTML|supabase|\.rpc\(|\.from\("/.test(src));
  assert.match(html, /id="gyste-idiomas-host"/); assert.match(html, /gyste-idiomas-v01\.mjs\?v=r236/); assert.match(html, /tab==="learn"&&me\?\.id===uid/);
});
