import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const m = JSON.parse(readFileSync(new URL("../gyste.webmanifest", import.meta.url)));
test("r197: manifiesto listo para Google Play (PWABuilder)", () => {
  for (const k of ["name", "short_name", "start_url", "id", "display", "description", "theme_color", "background_color"]) assert.ok(m[k], k);
  assert.ok(m.description.length >= 30 && m.description.length <= 300);
  assert.ok(m.icons.some(i => i.sizes === "512x512" && i.purpose === "maskable"));
  assert.ok(m.screenshots.length >= 1);
  for (const s of m.screenshots) {
    assert.ok(existsSync(new URL(".." + s.src, import.meta.url)), s.src);
    assert.match(s.sizes, /^\d+x\d+$/);
  }
});
