// r182 · Prueba en navegador (360 y 390 px) del diálogo y el panel, con un servidor FALSO (no toca Supabase).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import http from "node:http"; import { readFileSync } from "node:fs";
const root = new URL("..", import.meta.url);
const srv = http.createServer((q, s) => {
  if (q.url.startsWith("/gyste-fecha")) { s.writeHead(200, { "content-type": "text/javascript" }); s.end(readFileSync(new URL("gyste-fecha-nacimiento-v01.mjs", root))); return; }
  s.writeHead(200, { "content-type": "text/html" });
  s.end(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><style>body{margin:0;font:16px system-ui;background:#0a1929;color:#fff}dialog{max-width:min(92vw,420px);box-sizing:border-box}.field{width:100%;box-sizing:border-box;padding:10px}.full{width:100%;padding:12px;margin-top:8px}</style><body>`);
}).listen(0);
const base = "http://127.0.0.1:" + srv.address().port;
const browser = await chromium.launch(); let fails = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "FALLO ") + m); if (!c) fails++; };
for (const w of [360, 390]) {
  const page = await browser.newPage({ viewport: { width: w, height: 740 } });
  await page.goto(base + "/");
  await page.evaluate(async () => {
    const m = await import("/gyste-fecha-nacimiento-v01.mjs");
    const calls = []; let stored = null; let recent = false;
    window.__calls = calls;
    window.__db = { rpc: async (fn, args) => { calls.push(fn); if (fn === "gyste_my_birth_date") return { data: stored, error: null };
        if (fn === "gyste_set_birth_date") { stored = args.p_birth; return { data: { ok: true }, error: null }; }
        if (fn === "gyste_correct_birth_date") { if (!recent) return { data: null, error: { message: "GYSTE_IDENTIFICACION_ANTIGUA: x" } }; stored = args.p_birth; return { data: { ok: true }, error: null }; } },
      auth: { signInWithPassword: async ({ password }) => { calls.push("signIn"); if (password === "bien1234") { recent = true; return { error: null }; } return { error: { message: "Invalid login credentials" } }; } } };
    window.__m = m;
    window.__ask = m.askOnce({ db: window.__db, uid: "u1", storage: sessionStorage });
  });
  await page.waitForSelector("dialog.gyste-fecha-dialog[open]");
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  ok(sw <= w, w + "px: sin desbordamiento horizontal (" + sw + ")");
  const box = await page.locator("dialog").boundingBox(); ok(box.x >= 0 && box.x + box.width <= w, w + "px: el diálogo cabe en la pantalla");
  ok(await page.getByText("Privada: solo sirve para comprobar").isVisible(), w + "px: explica que es privada");
  await page.fill("#gyste-fecha-input", "2015-05-05"); await page.click("text=Guardar en privado");
  ok(await page.getByText("solo para personas de 18 años").isVisible(), w + "px: [romper] menor rechazado antes de enviar");
  ok(!(await page.evaluate(() => __calls.includes("gyste_set_birth_date"))), w + "px: no se envía la fecha del menor");
  await page.fill("#gyste-fecha-input", "1980-03-10"); await page.click("text=Guardar en privado");
  ok(await page.evaluate(() => __ask) === "saved", w + "px: adulto guardado");
  ok(await page.evaluate(() => __m.askOnce({ db: __db, uid: "u1", storage: sessionStorage })) === "skip", w + "px: no vuelve a preguntar en la misma sesión");
  await page.evaluate(() => sessionStorage.clear());
  ok(await page.evaluate(() => __m.askOnce({ db: __db, uid: "u1", storage: sessionStorage })) === "has-date", w + "px: con fecha guardada no pregunta");
  // Panel de corrección
  await page.evaluate(() => { __m.openPanel({ db: __db, user: { id: "u1", email: "a@gyste.invalid" } }); });
  await page.waitForSelector("text=Guardada: 10 de marzo de 1980");
  ok(true, w + "px: el panel muestra solo la fecha propia");
  await page.fill("#gyste-fecha-panel-input", "1981-03-10"); await page.click("text=Corregir fecha");
  ok(await page.locator("#gyste-fecha-pass").isVisible(), w + "px: corregir pide la contraseña");
  await page.fill("#gyste-fecha-pass", "mal"); await page.click("text=Corregir fecha");
  ok(await page.getByText("La contraseña no es correcta").isVisible(), w + "px: [romper] contraseña incorrecta rechazada");
  await page.fill("#gyste-fecha-pass", "bien1234"); await page.click("text=Corregir fecha");
  await page.waitForSelector("text=Guardada: 10 de marzo de 1981");
  ok(true, w + "px: fecha corregida con la contraseña correcta");
  const sw2 = await page.evaluate(() => document.documentElement.scrollWidth); ok(sw2 <= w, w + "px: panel sin desbordamiento");
  await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + "/fecha-panel-" + w + ".png" : "/dev/null" }).catch(() => {});
  await page.close();
}
await browser.close(); srv.close();
console.log(fails ? "FALLOS: " + fails : "TODO OK"); process.exit(fails ? 1 : 0);
