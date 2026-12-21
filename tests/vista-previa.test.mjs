import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
test("r207: los enlaces de Gyste se ven con imagen y texto al compartirlos (WhatsApp, Facebook…)", () => {
  const h = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const k of ["og:title", "og:description", "og:image", "og:url"]) assert.match(h, new RegExp(`<meta property="${k}" content="[^"]+">`), k);
  assert.match(h, /og:image" content="https:\/\/gyste-app\.vercel\.app\/og-gyste\.png"/);
  assert.match(h, /og:url" content="https:\/\/gyste-app\.vercel\.app\/"/);
  const description=h.match(/<meta property="og:description" content="([^"]+)"/)[1];
  assert.match(description, /Beta gratuita para mayores de 18 años/);
  assert.doesNotMatch(description, /llama/i);
  assert.match(h, /twitter:card" content="summary_large_image"/);
  assert.ok(existsSync(new URL("../og-gyste.png", import.meta.url)));
  assert.equal((h.match(/property="og:title"/g) || []).length, 1);
});
