// r183 · El Patio en navegador (360 y 390 px) con un servidor FALSO (no toca Supabase).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import http from "node:http"; import { readFileSync } from "node:fs";
const root = new URL("..", import.meta.url);
const srv = http.createServer((q, s) => {
  if (q.url.startsWith("/gyste-patio")) { s.writeHead(200, { "content-type": "text/javascript" }); s.end(readFileSync(new URL("gyste-patio-v01.mjs", root))); return; }
  s.writeHead(200, { "content-type": "text/html" });
  s.end(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><style>:root{--bg:#091827;--panel:#122d49;--line:#244866;--txt:#f3f6f9;--muted:#aab8c5;--red:#ff7c88}body{margin:0;font:16px system-ui;background:var(--bg);color:var(--txt)}main{padding:12px}</style><body><main id=host></main>`);
}).listen(0);
const base = "http://127.0.0.1:" + srv.address().port;
const browser = await chromium.launch(); let fails = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "FALLO ") + m); if (!c) fails++; };

// Base de datos falsa en memoria, con el mismo comportamiento que las funciones del servidor.
const FAKE = () => {
  const ME = "00000000-0000-4000-8000-000000000001", ANA = "00000000-0000-4000-8000-000000000002";
  const st = { groups: [], members: [], calls: [], posts: [{ id: "p1", user_id: ANA, content: "¡Hola familia! <b>sin HTML</b>", media_type: "image/jpeg", created_at: new Date(Date.now() - 3600e3).toISOString() }] };
  window.__st = st; window.__ME = ME; window.__ANA = ANA;
  const profiles = [{ user_id: ME, display_name: "Jorge", avatar_url: null }, { user_id: ANA, display_name: "Ana <img src=x onerror=alert(1)>", avatar_url: "javascript:alert(1)" }];
  const q = table => { const f = []; let res; const api = {
    select() { return api; }, eq(k, v) { f.push(r => r[k] === v); return api; }, in(k, v) { f.push(r => v.includes(r[k])); return api; },
    order() { return api; }, limit() { return api; },
    then(ok, bad) { const src = { gyste_family_members: st.members, gyste_family_groups: st.groups, gyste_profiles: profiles, posts: st.posts }[table] || [];
      res = { data: src.filter(r => f.every(x => x(r))), error: null }; return Promise.resolve(res).then(ok, bad); } }; return api; };
  let n = 0; const code = () => "abcdefgh2" + (++n % 8 + 2);
  return { from: q, rpc: async (fn, a) => { st.calls.push(fn);
    if (fn === "gyste_family_create") { const name = String(a.p_name || "").trim(); if (!name || name.length > 40) return { error: { message: "GYSTE_FAMILIA_NOMBRE" } };
      if (st.groups.filter(g => g.owner_id === ME).length >= 3) return { error: { message: "GYSTE_FAMILIA_LIMITE: puedes crear como máximo 3 grupos" } };
      if (!["familia", "sangre", "adoptiva", "elegida"].includes(a.p_kind)) return { error: { message: "GYSTE_FAMILIA_TIPO" } };
      const g = { id: "g" + st.groups.length, owner_id: ME, name, emoji: a.p_emoji, kind: a.p_kind, invite_code: code(), invite_expires_at: new Date(Date.now() + 30 * 864e5).toISOString(), invites_open: true, created_at: new Date().toISOString() };
      st.lastCreate = a;
      st.groups.push(g); st.members.push({ group_id: g.id, user_id: ME, role: "owner", joined_at: g.created_at, follow_family: !!a.p_follow }); return { data: { id: g.id, code: g.invite_code }, error: null }; }
    if (fn === "gyste_family_new_code") { const g = st.groups.find(x => x.id === a.p_group); g.invite_code = code(); g.invites_open = true; return { data: { code: g.invite_code }, error: null }; }
    if (fn === "gyste_family_publish") { st.lastPost = a; return { data: a.p_post.id, error: null }; }
    if (fn === "gyste_family_invites_off") { st.groups.find(x => x.id === a.p_group).invites_open = false; return { data: { ok: true }, error: null }; }
    if (fn === "gyste_family_transfer") { const g = st.groups.find(x => x.id === a.p_group); g.owner_id = a.p_new_owner;
      st.members.forEach(m => { if (m.group_id === g.id) m.role = m.user_id === a.p_new_owner ? "owner" : "member"; }); return { data: { ok: true }, error: null }; }
    if (fn === "gyste_family_set_follow") { st.members.find(m => m.user_id === ME).follow_family = a.p_on; return { data: { ok: true, linked: 0 }, error: null }; }
    if (fn === "gyste_family_preview") { if (a.p_code === "zzzzzzzzzz") return { data: null, error: null };
      return { data: { name: "Los Pérez", emoji: "🌳", owner: "Ana", members: 4, joined: false }, error: null }; }
    if (fn === "gyste_family_join") { st.lastJoin = a; if (a.p_code === "llenollen2") return { data: { ok: false, error: "GYSTE_FAMILIA_LLENA" }, error: null }; /* v4: fallo como respuesta */ return { data: { id: "gX", already: false, linked: 3 }, error: null }; }
    if (fn === "gyste_family_leave") return { data: { ok: true }, error: null };
    return { error: { message: "desconocida" } }; } };
};

for (const w of [360, 390]) {
  const page = await browser.newPage({ viewport: { width: w, height: 760 } });
  const alerts = []; page.on("dialog", d => { alerts.push(d.type() + ":" + d.message()); d.accept(); });
  await page.goto(base + "/");
  await page.evaluate(`(${FAKE.toString()})`).catch(() => {});
  await page.evaluate(async fakeSrc => {
    window.__db = (0, eval)("(" + fakeSrc + ")")();
    window.__m = await import("/gyste-patio-v01.mjs");
    window.__opened = [];
    window.__go = () => __m.render({ db: __db, me: { id: __ME }, host: document.getElementById("host"), storage: localStorage, origin: "https://gyste2025.vercel.app",
      openPost: id => __opened.push("post:" + id), openProfile: id => __opened.push("perfil:" + id), openChat: id => __opened.push("chat:" + id) });
    await __go();
  }, FAKE.toString());
  ok(await page.getByText("El Patio de tu familia").isVisible(), w + "px: portada de El Patio sin grupos");
  ok(await page.locator("#gp-name").inputValue() === "Nuestra familia", w + "px: nombre universal por defecto");
  // ROMPER 1: nombre vacío
  await page.fill("#gp-name", "   "); await page.click("text=Crear nuestro Patio");
  ok(await page.getByText("Escribe un nombre de 1 a 40 letras").isVisible(), w + "px: [romper] nombre vacío rechazado");
  ok(!(await page.evaluate(() => __st.calls.includes("gyste_family_create"))), w + "px: [romper] no se llama al servidor con nombre vacío");
  await page.fill("#gp-name", "Los Pérez de aquí y de allá"); await page.click("button[aria-label='Símbolo 🌳']"); await page.click("button:has-text('🤲 Adoptiva')"); await page.click("text=Crear nuestro Patio");
  await page.waitForSelector("text=Invita a tu familia");
  ok(await page.getByText("Los Pérez de aquí y de allá").first().isVisible(), w + "px: Patio creado y mostrado");
  ok(await page.evaluate(() => __st.groups[0].emoji) === "🌳", w + "px: símbolo elegido guardado");
  ok(await page.evaluate(() => __st.groups[0].kind) === "adoptiva", w + "px: tipo de familia (adoptiva) guardado");
  ok(await page.evaluate(() => __st.lastCreate.p_follow) === false, w + "px: [v4-D] al crear, seguimientos mutuos NO aceptados por defecto (casilla sin marcar)");
  ok(await page.getByText(/Válido hasta el/).isVisible(), w + "px: [C9] el enlace muestra su caducidad");
  ok(await page.getByText("🤲 Adoptiva · Solo tú, de momento").isVisible(), w + "px: el tipo de familia se muestra");
  const link = await page.locator(".gp-link").textContent();
  ok(/^https:\/\/gyste2025\.vercel\.app\/\?familia=[a-z2-9]{10}$/.test(link), w + "px: enlace de invitación correcto");
  const wa = await page.locator("a.gp-wa").getAttribute("href");
  ok(wa.startsWith("https://wa.me/?text=") && decodeURIComponent(wa).includes(link), w + "px: WhatsApp lleva el enlace");
  ok(await page.locator("textarea.gp-field").isDisabled(), w + "px: no se puede escribir al Patio si estás solo");
  // Añadimos a Ana al grupo (como si se hubiera unido) y volvemos a pintar
  await page.evaluate(async () => { __st.members.push({ group_id: __st.groups[0].id, user_id: __ANA, role: "member", joined_at: new Date().toISOString() }); await __go(); });
  await page.waitForSelector("text=2 personas en el Patio");
  ok(true, w + "px: muestra 2 personas");
  ok(await page.evaluate(() => !document.querySelector("#host img") && !document.querySelector("#host b")), w + "px: [romper] nombres y enlaces maliciosos no se convierten en HTML");
  ok(await page.getByText("¡Hola familia! <b>sin HTML</b>").isVisible(), w + "px: muro muestra el texto tal cual");
  await page.click("text=Ver publicación ›"); ok(await page.evaluate(() => __opened.includes("post:p1")), w + "px: abre la publicación");
  await page.click("button.gp-btn:has-text('Secreto con')"); ok(await page.evaluate(() => __opened.includes("chat:" + __ANA)), w + "px: Secretos abre la conversación privada con Ana");
  await page.fill("textarea.gp-field", "Mañana comemos juntos"); await page.click("text=Compartir solo con El Patio");
  await page.waitForSelector("text=Compartido solo con tu familia");
  const lp = await page.evaluate(() => __st.lastPost);
  ok(lp.p_post.audience === "selected" && lp.p_group === "g0" && lp.p_post.user_id === "00000000-0000-4000-8000-000000000001", w + "px: publicación solo para la familia (función del Patio, audiencia elegida)");
  const sw = await page.evaluate(() => document.documentElement.scrollWidth); ok(sw <= w, w + "px: sin desbordamiento horizontal (" + sw + ")");
  const small = await page.evaluate(() => [...document.querySelectorAll("#host button, #host a")].filter(b => b.offsetParent && b.getBoundingClientRect().height < 40 && !b.closest("summary")).map(b => b.textContent.trim()).slice(0, 5));
  ok(small.length === 0, w + "px: botones de al menos 40 px de alto " + JSON.stringify(small));
  if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + "/patio-" + w + ".png", fullPage: true });
  // Cambiar enlace
  const before = await page.locator(".gp-link").textContent();
  await page.click("summary:has-text('Ajustes')"); await page.click("text=Cambiar el enlace");
  await page.waitForFunction(b => document.querySelector(".gp-link")?.textContent !== b, before);
  ok(true, w + "px: el dueño puede cambiar el enlace");
  await page.click("summary:has-text('Ajustes')"); await page.click("text=Apagar las invitaciones");
  await page.waitForSelector("text=Invitaciones cerradas");
  ok(await page.locator(".gp-link").count() === 0, w + "px: [C9] con invitaciones apagadas no se muestra el enlace");
  await page.click("text=Crear un enlace nuevo (30 días)");
  await page.waitForSelector(".gp-link");
  ok(true, w + "px: [C9] crear enlace nuevo vuelve a abrir las invitaciones");
  await page.click("summary:has-text('Ajustes')");
  ok(await page.getByText("Eres la persona responsable: para salir, primero traspasa el Patio.").isVisible(), w + "px: [C4] la dueña con familia no puede salir sin traspasar");
  await page.click("button:has-text('Traspasar el Patio')");
  await page.waitForFunction(() => __st.groups[0].owner_id === __ANA);
  ok(true, w + "px: [C4] traspaso del Patio a Ana");
  await page.waitForSelector("text=2 personas en el Patio"); await page.click("summary:has-text('Ajustes')");
  await page.waitForSelector("text=Salir de este Patio");
  ok(await page.locator("text=Cambiar el enlace").count() === 0, w + "px: [C4] tras traspasar ya no administra");
  await page.evaluate(async () => { __st.groups[0].owner_id = __ME; __st.members.forEach(m => m.role = m.user_id === __ME ? "owner" : "member"); await __go(); });
  // Invitación: diálogo y unión
  await page.evaluate(() => { __m.offerJoin({ db: __db, code: "abcdefgh23", storage: localStorage, onJoined: id => __opened.push("unido:" + id) }); });
  await page.waitForSelector("dialog.gp-dialog[open]");
  ok(await page.getByText("Ana te invita a «Los Pérez»").isVisible(), w + "px: invitación con nombre de quien invita");
  const box = await page.locator("dialog.gp-dialog").boundingBox(); ok(box.x >= 0 && box.x + box.width <= w, w + "px: el diálogo cabe");
  ok(await page.getByText(/Es opcional: puedes estar en El Patio sin seguir a nadie/).isVisible(), w + "px: [C3] antes de unirse explica los seguimientos mutuos");
  ok(!(await page.locator("#gp-join-follow").isChecked()), w + "px: [C3] los seguimientos NO están aceptados por defecto");
  await page.click("text=Unirme a la familia");
  await page.waitForFunction(() => __opened.includes("unido:gX"));
  ok(await page.evaluate(() => __st.lastJoin.p_follow) === false, w + "px: [C3] se une sin seguimientos si no los acepta");
  // ROMPER 2: Patio lleno
  await page.evaluate(() => { localStorage.setItem("gyste-familia-pendiente-v1", JSON.stringify({ code: "llenollen2", at: Date.now() })); __m.offerJoin({ db: __db, code: "llenollen2", storage: localStorage }); });
  await page.waitForSelector("dialog.gp-dialog[open]"); await page.click("text=Unirme a la familia");
  await page.waitForSelector("text=ya tiene 30 personas");
  ok(true, w + "px: [romper] Patio lleno muestra mensaje claro");
  ok(await page.evaluate(() => localStorage.getItem("gyste-familia-pendiente-v1")) === null, w + "px: [romper] el enlace lleno no se vuelve a ofrecer");
  ok(await page.locator("dialog.gp-dialog[open] button:has-text('Unirme')").isDisabled(), w + "px: [romper] no deja reintentar un Patio lleno");
  await page.click("text=Ahora no");
  // Enlace que no existe: no muestra nada
  await page.evaluate(() => __m.offerJoin({ db: __db, code: "zzzzzzzzzz", storage: localStorage }));
  ok(await page.locator("dialog.gp-dialog").count() === 0, w + "px: enlace inexistente no abre diálogo");
  // [C10] El Patio APAGADO (reversión: sin permisos) → mensaje tranquilo, sin errores
  await page.evaluate(async () => {
    const denied = { data: null, error: { code: "42501", message: "permission denied for table gyste_family_members" } };
    const off = { from: () => { const q = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q, then: (a, b) => Promise.resolve(denied).then(a, b) }; return q; },
      rpc: async () => ({ data: null, error: { code: "42501", message: "permission denied for function gyste_family_preview" } }) };
    await __m.render({ db: off, me: { id: __ME }, host: document.getElementById("host"), storage: localStorage });
    await __m.offerJoin({ db: off, code: "abcdefgh23", storage: localStorage });
  });
  ok(await page.getByText("El Patio llega muy pronto a GYSTE.").isVisible(), w + "px: [C10] apagado: muestra «llega muy pronto»");
  ok(await page.locator("dialog.gp-dialog").count() === 0, w + "px: [C10] apagado: no ofrece unirse");
  await page.close();
}
await browser.close(); srv.close();
console.log(fails ? "FALLOS: " + fails : "TODO OK"); process.exit(fails ? 1 : 0);
