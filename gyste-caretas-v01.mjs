// GYSTE · Caretas GYSTE (r194 paso 1, r195 paso 2 con la cara detectada sola): eliges una foto y le pones caretas dibujadas por GYSTE con el dedo
// (arrastrar, agrandar con dos dedos, girar). Todo ocurre dentro del teléfono: la foto no se envía a ningún sitio
// hasta que tú decides compartirla o publicarla. Sin red, sin «cerebros» descargables, sin base de datos.
export const MAX_SIDE = 1600, MAX_STICKERS = 12;
const M = "#36c7b2", C = "#ff7a59", S = "#ffcf91", D = "#1f2a33", W = "#ffffff", P = "#ff9fb2";
const svg = (vb, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`;
// Dibujos propios de GYSTE (formas simples, colores de la marca). aspect = alto / ancho.
export const STICKERS = [
  { key: "orejas", name: "Orejas de gato", aspect: 0.45, svg: svg("0 0 200 90",
    `<path d="M20 88 L45 5 L85 80 Z" fill="${D}"/><path d="M36 80 L47 28 L70 76 Z" fill="${P}"/><path d="M115 80 L155 5 L180 88 Z" fill="${D}"/><path d="M130 76 L153 28 L164 80 Z" fill="${P}"/>`) },
  { key: "nariz", name: "Nariz y bigotes", aspect: 0.5, svg: svg("0 0 200 100",
    `<path d="M82 38 Q100 28 118 38 Q112 58 100 60 Q88 58 82 38 Z" fill="${P}" stroke="${D}" stroke-width="4"/><g stroke="${D}" stroke-width="5" stroke-linecap="round"><path d="M70 50 L8 38"/><path d="M70 60 L6 64"/><path d="M130 50 L192 38"/><path d="M130 60 L194 64"/></g>`) },
  { key: "yarey", name: "Sombrero de yarey", aspect: 0.55, svg: svg("0 0 200 110",
    `<ellipse cx="100" cy="88" rx="96" ry="18" fill="${S}" stroke="#c9963f" stroke-width="4"/><path d="M52 86 Q56 20 100 18 Q144 20 148 86 Z" fill="${S}" stroke="#c9963f" stroke-width="4"/><path d="M54 70 Q100 80 146 70 L147 82 Q100 92 53 82 Z" fill="${M}"/><g stroke="#c9963f" stroke-width="2" opacity=".6"><path d="M70 30 L80 84"/><path d="M100 20 L100 84"/><path d="M130 30 L120 84"/></g>`) },
  { key: "gafas", name: "Gafas de sol", aspect: 0.4, svg: svg("0 0 200 80",
    `<path d="M88 34 Q100 26 112 34" fill="none" stroke="${M}" stroke-width="7"/><rect x="10" y="20" width="78" height="50" rx="24" fill="${D}" stroke="${M}" stroke-width="7"/><rect x="112" y="20" width="78" height="50" rx="24" fill="${D}" stroke="${M}" stroke-width="7"/><path d="M26 34 L46 30" stroke="${W}" stroke-width="5" stroke-linecap="round" opacity=".7"/><path d="M128 34 L148 30" stroke="${W}" stroke-width="5" stroke-linecap="round" opacity=".7"/>`) },
  { key: "flores", name: "Corona de flores", aspect: 0.4, svg: svg("0 0 200 80",
    `<path d="M10 60 Q100 10 190 60" fill="none" stroke="#2f9e5b" stroke-width="6"/>${[[22,52,C],[52,36,S],[84,28,M],[116,28,C],[148,36,S],[178,52,M]].map(([x,y,f])=>`<g transform="translate(${x} ${y})">${[0,72,144,216,288].map(a=>`<ellipse rx="7" ry="12" cy="-10" fill="${f}" transform="rotate(${a})"/>`).join("")}<circle r="6" fill="${W}"/></g>`).join("")}`) },
  { key: "bigote", name: "Bigote", aspect: 0.35, svg: svg("0 0 200 70",
    `<path d="M100 22 Q120 4 150 18 Q176 30 196 14 Q190 56 146 52 Q118 50 100 34 Q82 50 54 52 Q10 56 4 14 Q24 30 50 18 Q80 4 100 22 Z" fill="${D}"/>`) },
  { key: "corazones", name: "Ojos de corazón", aspect: 0.42, svg: svg("0 0 200 84",
    `${[50,150].map(x=>`<path transform="translate(${x} 44)" d="M0 30 C-40 4 -34 -30 -10 -30 C-2 -30 0 -22 0 -18 C0 -22 2 -30 10 -30 C34 -30 40 4 0 30 Z" fill="${C}" stroke="${W}" stroke-width="5"/>`).join("")}`) },
  { key: "brillos", name: "Brillos", aspect: 1, svg: svg("0 0 100 100",
    `${[[30,30,22,S],[72,62,16,M],[70,22,9,C]].map(([x,y,r,f])=>`<path transform="translate(${x} ${y})" d="M0 ${-r} Q${r*.18} ${-r*.18} ${r} 0 Q${r*.18} ${r*.18} 0 ${r} Q${-r*.18} ${r*.18} ${-r} 0 Q${-r*.18} ${-r*.18} 0 ${-r} Z" fill="${f}"/>`).join("")}`) },
  // Bromas: se abren a propósito (pueden asustar a niños pequeños).
  { key: "arana", name: "Araña", aspect: 0.8, joke: true, svg: svg("0 0 100 80",
    `<g stroke="${D}" stroke-width="4" fill="none" stroke-linecap="round">${[-1,1].map(s=>[[22,-14],[28,-2],[28,10],[22,22]].map(([dx,dy])=>`<path d="M50 40 Q${50+s*dx} ${40+dy-14} ${50+s*(dx+20)} ${40+dy+8}"/>`).join("")).join("")}</g><ellipse cx="50" cy="42" rx="16" ry="20" fill="${D}"/><circle cx="50" cy="22" r="10" fill="${D}"/><circle cx="46" cy="20" r="3" fill="${W}"/><circle cx="54" cy="20" r="3" fill="${W}"/>`) },
  { key: "raton", name: "Ratoncito", aspect: 0.6, joke: true, svg: svg("0 0 120 72",
    `<path d="M16 50 Q2 40 10 26" fill="none" stroke="${P}" stroke-width="4" stroke-linecap="round"/><ellipse cx="60" cy="46" rx="42" ry="22" fill="#9aa4ad"/><circle cx="92" cy="26" r="14" fill="#9aa4ad"/><circle cx="92" cy="26" r="8" fill="${P}"/><circle cx="100" cy="44" r="3.5" fill="${D}"/><circle cx="112" cy="50" r="4" fill="${P}"/>`) },
];
const byKey = new Map(STICKERS.map(s => [s.key, s]));
export function sticker(key) { return byKey.get(key) || null; }
export function svgUrl(key) { const s = sticker(key); return s ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s.svg) : ""; }

// Tamaño de trabajo: la foto se reduce para que el lado mayor no pase de MAX_SIDE (menos memoria y menos datos al compartir).
export function fitSize(w, h, max = MAX_SIDE) {
  w = Number(w) || 0; h = Number(h) || 0; if (w <= 0 || h <= 0) return null;
  const k = Math.min(1, max / Math.max(w, h)); return { w: Math.round(w * k), h: Math.round(h * k) };
}
// Una careta nueva: centrada, con un ancho del 45 % del lado menor.
export function place(key, W_, H_) {
  const s = sticker(key); if (!s) return null;
  return { key, x: W_ / 2, y: H_ / 2, w: Math.round(Math.min(W_, H_) * 0.45), r: 0 };
}
// ¿El punto (px,py) cae dentro de la careta (con su giro)?
export function hit(it, px, py) {
  const s = sticker(it?.key); if (!s) return false;
  const dx = px - it.x, dy = py - it.y, c = Math.cos(-it.r), n = Math.sin(-it.r);
  const lx = dx * c - dy * n, ly = dx * n + dy * c;
  return Math.abs(lx) <= it.w / 2 && Math.abs(ly) <= (it.w * s.aspect) / 2;
}
export function topHit(items, px, py) { for (let i = items.length - 1; i >= 0; i--) if (hit(items[i], px, py)) return i; return -1; }
// Gesto con dos dedos: escala y giro respecto al inicio, y desplazamiento del punto medio.
export function pinch(start, a0, b0, a1, b1, minW = 24, maxW = 4000) {
  const d = (p, q) => Math.hypot(q.x - p.x, q.y - p.y), ang = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
  const d0 = d(a0, b0) || 1, k = d(a1, b1) / d0;
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }, m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
  return { ...start, w: Math.max(minW, Math.min(maxW, start.w * k)), r: start.r + ang(a1, b1) - ang(a0, b0), x: start.x + m1.x - m0.x, y: start.y + m1.y - m0.y };
}
export function fileName(now = new Date()) { const p = n => String(n).padStart(2, "0"); return `gyste-caretas-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.jpg`; }

function loadImg(src) { return new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("imagen")); i.src = src; }); }
function el(doc, tag, props = {}, kids = []) {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v; else if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of [].concat(kids)) if (c != null) n.append(c);
  return n;
}

// Abre el editor. onPublish(file) recibe la foto final para usarla en una publicación.
export function openCaretas(doc, { onPublish, onCamara, loadCara = () => import("./gyste-caretas-cara-v01.mjs?v=r195") } = {}) {
  doc.getElementById("gyste-caretas")?.remove();
  const nav = doc.defaultView?.navigator;
  const dialog = el(doc, "dialog", { id: "gyste-caretas", class: "gyste-caretas", "aria-labelledby": "gyste-caretas-t" });
  const status = el(doc, "p", { class: "muted", role: "status", "aria-live": "polite", text: "Elige una foto. Todo se hace dentro de tu teléfono." });
  const pick = el(doc, "input", { type: "file", accept: "image/jpeg,image/png,image/webp", id: "gyste-caretas-file", "aria-label": "Elegir foto" });
  const canvas = el(doc, "canvas", { class: "gyste-caretas-canvas", hidden: true, "aria-label": "Foto con caretas. Arrastra para mover, dos dedos para agrandar y girar." });
  const ctx = canvas.getContext("2d");
  let photo = null, items = [], sel = -1, busy = false, closed = false;
  // Paso 2: caras detectadas (solo si la persona lo pide) y efectos sobre la foto original.
  let base = null, faces = [], cara = null, fx = { eyes: false, mouth: false, long: false }, detecting = false, serial = 0;
  const imgs = new Map();
  const getImg = async key => { if (!imgs.has(key)) imgs.set(key, loadImg(svgUrl(key))); return imgs.get(key); };
  async function draw(withSel = true) {
    if (!photo) return;
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
    for (let i = 0; i < items.length; i++) {
      const it = items[i], s = sticker(it.key), im = await getImg(it.key).catch(() => null); if (!s || !im) continue;
      const h = it.w * s.aspect;
      ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.r); ctx.drawImage(im, -it.w / 2, -h / 2, it.w, h);
      if (withSel && i === sel) { ctx.setLineDash([12, 8]); ctx.lineWidth = Math.max(3, canvas.width / 300); ctx.strokeStyle = M; ctx.strokeRect(-it.w / 2 - 6, -h / 2 - 6, it.w + 12, h + 12); }
      ctx.restore();
    }
  }
  const redraw = () => { void draw(true); paintTools(); };
  // Herramientas para la careta elegida (también sin gestos: accesible con un dedo o con lector de pantalla).
  const tool = (label, text, fn) => el(doc, "button", { type: "button", class: "secondary", "aria-label": label, text, onclick: () => { if (sel < 0) return; fn(items[sel]); redraw(); } });
  const tools = el(doc, "div", { class: "gyste-caretas-tools", hidden: true }, [
    tool("Agrandar", "＋", it => { it.w = Math.min(canvas.width * 2, it.w * 1.15); }),
    tool("Achicar", "－", it => { it.w = Math.max(24, it.w / 1.15); }),
    tool("Girar a la izquierda", "↺", it => { it.r -= Math.PI / 12; }),
    tool("Girar a la derecha", "↻", it => { it.r += Math.PI / 12; }),
    el(doc, "button", { type: "button", class: "secondary", "aria-label": "Quitar careta", text: "🗑", onclick: () => { if (sel < 0) return; items.splice(sel, 1); sel = items.length - 1; redraw(); } }),
  ]);
  function paintTools() { tools.hidden = sel < 0; }
  const shelf = (list) => el(doc, "div", { class: "gyste-caretas-shelf" }, list.map(s => {
    const b = el(doc, "button", { type: "button", class: "gyste-caretas-item", "data-careta": s.key, "aria-label": "Poner " + s.name, title: s.name }, [el(doc, "img", { src: svgUrl(s.key), alt: "", width: "56", height: "40" })]);
    b.onclick = () => { if (!photo) { status.textContent = "Primero elige una foto."; return; } if (items.length >= MAX_STICKERS) { status.textContent = "Máximo " + MAX_STICKERS + " caretas por foto."; return; }
      const onFace = faces.length && cara ? cara.autoPlace(s.key, faces[items.filter(x => x.key === s.key).length % faces.length]) : null;
      items.push(onFace || place(s.key, canvas.width, canvas.height)); sel = items.length - 1; status.textContent = s.name + " puesta. Muévela con el dedo sobre la foto."; redraw(); };
    return b;
  }));
  // ——— Paso 2: detectar la cara (descarga opcional) y efectos ———
  const detectBtn = el(doc, "button", { type: "button", class: "secondary full", id: "gyste-caretas-detect", text: "✨ Colocar sola en la cara (descarga de unos " + 4 + " MB, una sola vez)" });
  const fxBtn = (k, text) => el(doc, "button", { type: "button", class: "secondary", "data-efecto": k, "aria-pressed": "false", text, onclick: () => { fx[k] = !fx[k]; paintEffects(); renderEffects(); } });
  const effects = el(doc, "div", { class: "gyste-caretas-fx", hidden: true, role: "group", "aria-label": "Efectos de la cara" }, [fxBtn("eyes", "👀 Ojos grandes"), fxBtn("mouth", "😮 Boca grande"), fxBtn("long", "🥒 Cara larga")]);
  const faceBox = el(doc, "div", { class: "gyste-caretas-face", hidden: true }, [detectBtn, effects]);
  function paintEffects() { effects.querySelectorAll("[data-efecto]").forEach(b => b.setAttribute("aria-pressed", String(!!fx[b.dataset.efecto]))); }
  function renderEffects() {
    if (!photo || !base || !cara) return;
    const img = cara.applyEffects(base, faces, fx), data = new ImageData(img.data, img.width, img.height);
    photo.getContext("2d").putImageData(data, 0, 0); redraw();
  }
  detectBtn.onclick = async () => {
    if (!photo || detecting) return; detecting = true; detectBtn.disabled = true; const my = serial;
    status.textContent = "Preparando el detector de caras… (solo la primera vez descarga unos 4 MB)";
    try {
      cara = cara || await loadCara();
      const det = await cara.loadDetector();
      if (closed || my !== serial) return;
      const clean = doc.createElement("canvas"); clean.width = canvas.width; clean.height = canvas.height;
      if (base) clean.getContext("2d").putImageData(base, 0, 0); else clean.getContext("2d").drawImage(photo, 0, 0);
      faces = cara.toFaces(det.detect(clean), canvas.width, canvas.height);
      if (!faces.length) { status.textContent = "No encontramos ninguna cara en esta foto. Puedes poner las caretas con el dedo."; detectBtn.disabled = false; return; }
      for (const it of items) { const p = cara.autoPlace(it.key, faces[0]); if (p) Object.assign(it, p); }
      effects.hidden = false; detectBtn.textContent = faces.length === 1 ? "✅ Cara encontrada" : "✅ " + faces.length + " caras encontradas";
      status.textContent = "Toca una careta y se colocará sola en la cara. Prueba también los efectos."; redraw();
    } catch { status.textContent = "No se pudo preparar el detector (¿sin conexión?). Puedes seguir poniendo las caretas con el dedo."; detectBtn.disabled = false; }
    finally { detecting = false; }
  };
  const jokes = el(doc, "details", { class: "gyste-caretas-jokes" }, [el(doc, "summary", { text: "😜 Bromas (pueden asustar a niños pequeños)" }), shelf(STICKERS.filter(s => s.joke))]);
  // Gestos: un dedo mueve; dos dedos agrandan y giran.
  const pts = new Map(); let gesture = null;
  const toImg = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * canvas.width / (r.width || 1), y: (e.clientY - r.top) * canvas.height / (r.height || 1) }; };
  canvas.addEventListener("pointerdown", e => {
    if (!photo) return; canvas.setPointerCapture?.(e.pointerId); const p = toImg(e); pts.set(e.pointerId, p);
    if (pts.size === 1) { const i = topHit(items, p.x, p.y); sel = i; if (i >= 0) { const [it] = items.splice(i, 1); items.push(it); sel = items.length - 1; gesture = { kind: "move", start: { ...items[sel] }, p0: p }; } else gesture = null; redraw(); }
    else if (pts.size === 2 && sel >= 0) { const [a, b] = [...pts.values()]; gesture = { kind: "pinch", start: { ...items[sel] }, a0: a, b0: b }; }
    e.preventDefault();
  });
  canvas.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId) || !gesture || sel < 0) return; const p = toImg(e); pts.set(e.pointerId, p);
    if (gesture.kind === "move" && pts.size === 1) { items[sel] = { ...gesture.start, x: gesture.start.x + p.x - gesture.p0.x, y: gesture.start.y + p.y - gesture.p0.y }; }
    else if (gesture.kind === "pinch" && pts.size === 2) { const [a, b] = [...pts.values()]; items[sel] = pinch(gesture.start, gesture.a0, gesture.b0, a, b, 24, canvas.width * 2); }
    void draw(true); e.preventDefault();
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2 && gesture?.kind === "pinch") gesture = null; if (!pts.size) gesture = null; };
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  pick.onchange = async () => {
    const f = pick.files?.[0]; pick.value = ""; if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { status.textContent = "Elige una foto JPG, PNG o WEBP."; return; }
    status.textContent = "Abriendo la foto…"; let url;
    try {
      url = URL.createObjectURL(f); const im = await loadImg(url); const size = fitSize(im.naturalWidth, im.naturalHeight); if (!size) throw new Error("tamaño");
      if (closed) return;
      const work = doc.createElement("canvas"); work.width = size.w; work.height = size.h; const wctx = work.getContext("2d"); wctx.drawImage(im, 0, 0, size.w, size.h);
      canvas.width = size.w; canvas.height = size.h; photo = work; items = []; sel = -1; canvas.hidden = false; actions.hidden = false; paso.hidden = false;
      serial++; faces = []; fx = { eyes: false, mouth: false, long: false }; try { base = wctx.getImageData(0, 0, size.w, size.h); } catch { base = null; }
      faceBox.hidden = false; effects.hidden = true; paintEffects(); detectBtn.disabled = false;
      status.textContent = "Foto lista. Toca abajo la careta que quieras.";
      redraw();
    } catch { status.textContent = "No se pudo abrir esa foto. Prueba con otra."; }
    finally { if (url) setTimeout(() => URL.revokeObjectURL(url), 30000); }
  };
  async function result() {
    sel = -1; paintTools(); await draw(false);
    return new Promise(ok => canvas.toBlob(b => ok(b), "image/jpeg", 0.88));
  }
  async function withFile(fn) {
    if (busy || !photo) return; busy = true;
    try { const blob = await result(); if (!blob) { status.textContent = "No se pudo preparar la foto."; return; } await fn(new File([blob], fileName(), { type: "image/jpeg" })); }
    catch (e) { if (e?.name !== "AbortError") status.textContent = "No se pudo completar. Inténtalo otra vez."; }
    finally { busy = false; void draw(true); }
  }
  const actions = el(doc, "div", { class: "gyste-caretas-actions", hidden: true }, [
    el(doc, "button", { type: "button", class: "primary", text: "Publicar en GYSTE", onclick: () => withFile(async file => { close(); onPublish?.(file); }) }),
    el(doc, "button", { type: "button", class: "secondary", text: "Compartir", onclick: () => withFile(async file => {
      if (nav?.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: "Caretas GYSTE" }); status.textContent = "¡Compartida!"; }
      else { save(file); }
    }) }),
    el(doc, "button", { type: "button", class: "secondary", text: "Guardar", onclick: () => withFile(async file => save(file)) }),
  ]);
  function save(file) { const u = URL.createObjectURL(file); const a = el(doc, "a", { href: u, download: file.name }); doc.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); status.textContent = "Foto guardada en tu teléfono."; }
  function close() { closed = true; try { dialog.close(); } catch {} dialog.remove(); }
  // r239: primero la foto, justo debajo las caretas, y las herramientas solo cuando hay una careta puesta.
  if (!doc.getElementById("gyste-caretas-css")) doc.head.append(el(doc, "style", { id: "gyste-caretas-css", text: ".gyste-caretas [hidden]{display:none!important}.gyste-caretas .gyste-caretas-canvas{max-height:40dvh}.gyste-caretas-paso{margin:10px 0 0;font-weight:800}.gyste-caretas .gyste-caretas-item{min-width:76px;min-height:60px}.gyste-caretas-tools button{font-weight:800}" }));
  const paso = el(doc, "p", { class: "gyste-caretas-paso", hidden: true, text: "Toca una careta para ponerla:" });
  dialog.append(
    el(doc, "div", { class: "gyste-caretas-head" }, [el(doc, "h2", { id: "gyste-caretas-t", text: "🎭 Caretas GYSTE" }), el(doc, "button", { type: "button", class: "secondary", "aria-label": "Cerrar", text: "✕", onclick: close })]),
    onCamara ? el(doc, "button", { type: "button", class: "primary full", id: "gyste-caretas-camara", text: "🤳 Usar la cámara con filtros", onclick: () => { close(); onCamara(); } }) : "",
    el(doc, "label", { class: "gyste-caretas-pick", for: "gyste-caretas-file" }, ["📷 O elige una foto guardada", pick]),
    canvas, status, paso, shelf(STICKERS.filter(s => !s.joke)), tools, faceBox, actions, jokes,
    el(doc, "p", { class: "muted", text: "Para tus fotos y las de tu familia. Respeta a los demás: no deformes la cara de otra persona sin su permiso." }));
  dialog.addEventListener("close", () => { closed = true; dialog.remove(); });
  doc.body.append(dialog);
  try { dialog.showModal(); } catch { dialog.setAttribute("open", ""); }
  return dialog;
}
