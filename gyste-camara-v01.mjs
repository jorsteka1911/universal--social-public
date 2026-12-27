// GYSTE · Cámara con filtros (r238): filtros que siguen la cara en directo, colores y juegos para grabarse y retarse.
// - Todo ocurre dentro del teléfono: la imagen no sale de él hasta que la persona decide publicar o compartir.
// - Reutiliza el detector de caras propio (/vendor/caretas) y los dibujos de Caretas GYSTE. No reconoce a nadie: solo
//   busca dónde están los ojos, la nariz y la boca para colocar el dibujo, y no guarda nada de la cara.
// - La cámara se enciende al abrir y se apaga al cerrar o al salir de la app. El micrófono solo se pide al grabar.
export const MAX_SECONDS = 15, OUT_W = 540, OUT_H = 960;
const M = "#36c7b2", C = "#ff7a59", S = "#ffcf91", D = "#1f2a33", W = "#ffffff", P = "#ff9fb2", R = "#d8343f", G = "#f5b301", B = "#8a5a33";
const svg = (vb, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`;
// Dibujos nuevos, propios de GYSTE. aspect = alto / ancho.
export const DIBUJOS = {
  perroOrejas: { aspect: 0.5, svg: svg("0 0 220 110", `<path d="M58 22 C20 4 -2 44 12 98 C34 104 62 70 74 34 Z" fill="${B}" stroke="${D}" stroke-width="4"/><path d="M162 22 C200 4 222 44 208 98 C186 104 158 70 146 34 Z" fill="${B}" stroke="${D}" stroke-width="4"/>`) },
  perroNariz: { aspect: 0.62, svg: svg("0 0 100 62", `<ellipse cx="50" cy="26" rx="32" ry="22" fill="${D}"/><ellipse cx="40" cy="17" rx="9" ry="5" fill="${W}" opacity=".75"/><path d="M50 48 V60" stroke="${D}" stroke-width="5" stroke-linecap="round"/>`) },
  lengua: { aspect: 1.25, svg: svg("0 0 80 100", `<path d="M8 4 H72 V58 C72 84 58 97 40 97 C22 97 8 84 8 58 Z" fill="${P}" stroke="#d9637b" stroke-width="4"/><path d="M40 10 V66" stroke="#d9637b" stroke-width="5" stroke-linecap="round"/>`) },
  corona: { aspect: 0.62, svg: svg("0 0 200 124", `<path d="M16 116 L6 28 L56 70 L100 8 L144 70 L194 28 L184 116 Z" fill="${G}" stroke="#a87400" stroke-width="5" stroke-linejoin="round"/><path d="M18 96 H182" stroke="#a87400" stroke-width="5"/>${[[6, 26, C], [100, 10, M], [194, 26, C]].map(([x, y, f]) => `<circle cx="${Math.min(190, Math.max(10, x))}" cy="${y}" r="9" fill="${f}"/>`).join("")}<circle cx="60" cy="106" r="6" fill="${R}"/><circle cx="100" cy="106" r="7" fill="${M}"/><circle cx="140" cy="106" r="6" fill="${R}"/>`) },
  gorro: { aspect: 0.72, svg: svg("0 0 200 144", `<path d="M22 116 C30 30 96 -6 178 62 C150 58 146 78 176 116 Z" fill="${R}" stroke="#9c1f2a" stroke-width="4"/><rect x="8" y="104" width="180" height="34" rx="17" fill="${W}" stroke="#d6dde2" stroke-width="3"/><circle cx="180" cy="70" r="17" fill="${W}" stroke="#d6dde2" stroke-width="3"/>`) },
  cuernos: { aspect: 0.62, svg: svg("0 0 200 124", `<g fill="none" stroke="${B}" stroke-width="13" stroke-linecap="round"><path d="M72 120 C60 80 40 70 26 24"/><path d="M50 74 C34 70 20 66 8 50"/><path d="M36 48 C48 40 54 28 56 14"/><path d="M128 120 C140 80 160 70 174 24"/><path d="M150 74 C166 70 180 66 192 50"/><path d="M164 48 C152 40 146 28 144 14"/></g>`) },
  narizRoja: { aspect: 1, svg: svg("0 0 60 60", `<circle cx="30" cy="30" r="26" fill="${R}"/><ellipse cx="21" cy="20" rx="8" ry="6" fill="${W}" opacity=".7"/>`) },
  halo: { aspect: 0.34, svg: svg("0 0 200 68", `<ellipse cx="100" cy="34" rx="84" ry="22" fill="none" stroke="${G}" stroke-width="14"/><ellipse cx="100" cy="31" rx="84" ry="20" fill="none" stroke="#fff3c4" stroke-width="4"/>`) },
  diadema2027: { aspect: 0.56, svg: svg("0 0 260 146", `<path d="M14 142 Q130 96 246 142" fill="none" stroke="${G}" stroke-width="12" stroke-linecap="round"/><path d="M78 118 L72 88 M130 112 V84 M182 118 L188 88" stroke="${G}" stroke-width="6"/><g font-family="Arial,Helvetica,sans-serif" font-weight="900" font-size="92" text-anchor="middle" stroke="${W}" stroke-width="7" paint-order="stroke" stroke-linejoin="round"><text x="40" y="92" fill="${C}">2</text><text x="99" y="84" fill="${G}">0</text><text x="161" y="84" fill="${M}">2</text><text x="220" y="92" fill="${R}">7</text></g>`) },
};
const e = (key, name, icon, piezas, extra = {}) => ({ key, name, icon, piezas, ...extra });
// Cada filtro: piezas (dibujos que siguen la cara), color (aspecto de la imagen), flota (dibujo que cae) o juego.
export const FILTROS = [
  e("nada", "Sin filtro", "🚫", []),
  e("perrito", "Perrito", "🐶", ["perroOrejas", "perroNariz", "lengua"]),
  e("gatito", "Gatito", "🐱", ["orejas", "nariz"]),
  e("fin", "Año nuevo", "🎆", ["diadema2027"], { flota: ["✨", "🎉", "🎊"] }),
  e("suerte", "Mi 2027", "🔮", [], { juego: "ruleta", tema: "suerte" }),
  e("eliges", "¿Cuál eliges?", "↔️", [], { juego: "eliges" }),
  e("comida", "¿Qué comida soy?", "🍽️", [], { juego: "ruleta", tema: "comida" }),
  e("rey", "Corona", "👑", ["corona"], { flota: ["✨"] }),
  e("guajiro", "Guajiro", "🌾", ["yarey", "bigote"]),
  e("amor", "Enamorado", "😍", ["corazones"], { flota: ["❤️", "💕"] }),
  e("flores", "Flores", "🌸", ["flores"], { flota: ["🌸"], color: "calido" }),
  e("playa", "Playa", "😎", ["gafas"], { color: "vivo" }),
  e("angel", "Ángel", "😇", ["halo"], { color: "suave", flota: ["✨"] }),
  e("navidad", "Navidad", "🎅", ["gorro"], { flota: ["❄️"] }),
  e("reno", "Reno", "🦌", ["cuernos", "narizRoja"], { flota: ["❄️"] }),
  e("animal", "¿Qué animal soy?", "🦁", [], { juego: "ruleta", tema: "animal" }),
  e("luz", "Luz", "☀️", [], { color: "luz" }),
  e("calido", "Cálido", "🌅", [], { color: "calido" }),
  e("cine", "Cine", "🎬", [], { color: "cine" }),
  e("bn", "Blanco y negro", "🖤", [], { color: "bn" }),
  e("vivo", "Vivo", "🎨", [], { color: "vivo" }),
  e("suave", "Suave", "☁️", [], { color: "suave" }),
  e("amanecer", "Amanecer", "🌅", [], { color: "amanecer" }),
  e("mar", "Mar", "🌊", [], { color: "mar" }),
  e("rosa", "Rosa", "🌷", [], { color: "rosa" }),
  e("vintage", "Vintage", "📷", [], { color: "vintage" }),
  e("noche", "Poca luz", "🌙", [], { color: "noche" }),
  e("neon", "Neón", "💜", [], { color: "neon" }),
];
export const COLORES = {
  amanecer: "brightness(1.09) sepia(.17) saturate(1.18)",
  mar: "hue-rotate(8deg) saturate(1.24) contrast(1.07)",
  rosa: "sepia(.14) hue-rotate(320deg) saturate(1.14) brightness(1.07)",
  vintage: "sepia(.48) contrast(.93) saturate(.78)",
  noche: "brightness(1.30) contrast(.91) saturate(.95)",
  neon: "saturate(1.48) hue-rotate(345deg) contrast(1.14)",
  luz: "brightness(1.18) contrast(1.03)", calido: "sepia(.28) saturate(1.3) brightness(1.05)", vivo: "saturate(1.6) contrast(1.08)",
  suave: "contrast(.88) brightness(1.12) saturate(.95)", cine: "contrast(1.18) saturate(.82) sepia(.12)", bn: "grayscale(1) contrast(1.12)",
};
export const TEMAS = {
  suerte: { pregunta: "Mi 2027 será…", opciones: ["💰 De dinero", "❤️ De mucho amor", "✈️ De viajes", "🏠 De casa nueva", "💼 De buen trabajo", "👨‍👩‍👧 De familia unida", "💪 De salud", "😂 De mucha risa", "🎓 De aprender", "🤝 De amigos nuevos", "🌅 De empezar de cero", "🫂 De un reencuentro"] },
  comida: { pregunta: "¿Qué comida soy?", opciones: ["🍚 Congrí", "🍌 Tostones", "🌽 Tamal", "🥘 Ropa vieja", "🍕 Pizza", "🥚 Tortilla", "🍰 Tres leches", "☕ Café fuerte", "🫓 Arepa", "🌮 Taco", "🥟 Empanada", "🍮 Flan"] },
  animal: { pregunta: "¿Qué animal soy?", opciones: ["🦁 León", "🐢 Tortuga", "🦜 Cotorra", "🐺 Lobo", "🐬 Delfín", "🦉 Búho", "🐓 Gallo", "🐈 Gato", "🦋 Mariposa", "🐎 Caballo", "🐜 Hormiga", "🦥 Perezoso"] },
};
export const PREGUNTAS = [["🏖️ Playa", "Montaña 🏔️"], ["☕ Café", "Chocolate 🍫"], ["💃 Bailar", "Dormir 😴"], ["📞 Llamar", "Escribir 💬"], ["🌞 Mañana", "Noche 🌙"], ["🍖 Salado", "Dulce 🍰"], ["🎬 Cine", "Fiesta 🎉"], ["💵 Dinero", "Amor ❤️"], ["🏙️ Ciudad", "Campo 🌾"], ["🎵 Cantar", "Cocinar 🍳"]];
export const filtro = key => FILTROS.find(f => f.key === key) || FILTROS[0];

// Dónde va cada dibujo nuevo en una cara (los de Caretas usan autoPlace). Función pura.
export function colocar(key, f, geo) {
  const { mid, r, eye, up } = geo, bw = f.box.w, bh = f.box.h, at = (p, dist, w) => ({ x: p.x + up.x * dist, y: p.y + up.y * dist, w, r });
  switch (key) {
    case "perroOrejas": return at(mid, bh * 0.36, bw * 1.5);
    case "perroNariz": return at(f.nose, 0, eye * 0.8);
    case "lengua": return at(f.mouth, -eye * 0.5, eye * 0.62);
    case "corona": return at(mid, bh * 0.68, bw * 1.05);
    case "gorro": return at(mid, bh * 0.68, bw * 1.35);
    case "cuernos": return at(mid, bh * 0.76, bw * 1.35);
    case "narizRoja": return at(f.nose, 0, eye * 0.55);
    case "halo": return at(mid, bh * 0.92, bw * 1.05);
    case "diadema2027": return at(mid, bh * 0.66, bw * 1.3);
    default: return null;
  }
}
// Suaviza el movimiento entre una lectura y la siguiente para que el dibujo no tiemble.
export function suavizar(prev, next, k = 0.55) {
  if (!prev || Math.hypot(prev.nose.x - next.nose.x, prev.nose.y - next.nose.y) > next.box.w * 0.6) return next;
  const m = (a, b) => a + (b - a) * k, p = (a, b) => ({ x: m(a.x, b.x), y: m(a.y, b.y) });
  return { eyeL: p(prev.eyeL, next.eyeL), eyeR: p(prev.eyeR, next.eyeR), nose: p(prev.nose, next.nose), mouth: p(prev.mouth, next.mouth), box: { x: m(prev.box.x, next.box.x), y: m(prev.box.y, next.box.y), w: m(prev.box.w, next.box.w), h: m(prev.box.h, next.box.h) } };
}
// Recorte centrado que llena el cuadro vertical sin deformar.
export function recorte(vw, vh, w = OUT_W, h = OUT_H) {
  if (!(vw > 0 && vh > 0)) return null;
  const s = Math.min(vw / w, vh / h), sw = w * s, sh = h * s;
  return { sx: (vw - sw) / 2, sy: (vh - sh) / 2, sw, sh };
}
// Juegos. El azar entra por parámetro para poder probarlos.
export function crearRuleta(tema, rnd = Math.random) {
  const t = TEMAS[tema], n = t.opciones.length; let ini = null, fin = 0;
  return {
    girar(now) { if (ini !== null && now - ini < 2600) return; ini = now; fin = Math.floor(rnd() * n) % n; },
    leer(now) {
      if (ini === null) return { titulo: t.pregunta, texto: "Toca la pantalla", listo: false, girando: false };
      const q = (now - ini) / 2600; if (q >= 1) return { titulo: t.pregunta, texto: t.opciones[fin], listo: true, girando: false };
      const paso = Math.floor((1 - Math.pow(1 - q, 3)) * 26); return { titulo: t.pregunta, texto: t.opciones[(fin + 26 - paso) % n], listo: false, girando: true };
    },
  };
}
// Se elige inclinando la cabeza (o tocando un lado de la pantalla). Hay que mantenerla 0,6 s y volver al centro.
export function crearEliges(rnd = Math.random, total = 5) {
  const orden = PREGUNTAS.map((p, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).slice(0, total).map(x => PREGUNTAS[x[1]]);
  let i = 0, lado = 0, desde = 0, espera = 0, centro = true; const hechas = [];
  const anotar = (l, now) => { hechas.push(orden[i][l < 0 ? 0 : 1]); i++; espera = now + 700; lado = 0; centro = false; };
  return {
    mover(grados, now) {
      if (i >= total || now < espera) return; const l = grados > 14 ? 1 : grados < -14 ? -1 : 0;
      if (l === 0) { centro = true; lado = 0; return; } if (!centro) return;
      if (l !== lado) { lado = l; desde = now; return; } if (now - desde >= 600) anotar(l, now);
    },
    tocar(l, now) { if (i < total && now >= espera) anotar(l, now); },
    leer(now) { return i >= total && now >= espera ? { fin: true, hechas } : { fin: false, n: Math.min(i, total - 1) + 1, total, par: orden[Math.min(i, total - 1)], lado, avance: lado ? Math.min(1, (now - desde) / 600) : 0, elegida: now < espera ? hechas[hechas.length - 1] : "" }; },
  };
}
export function nombreArchivo(ext, now = new Date()) { const p = n => String(n).padStart(2, "0"); return `gyste-camara-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.${ext}`; }
export function mensajeCamara(err) {
  const n = err?.name || "";
  if (n === "NotAllowedError" || n === "SecurityError") return "GYSTE no tiene permiso para usar la cámara. Actívalo en los ajustes del navegador (candado de la barra de dirección → Permisos → Cámara) y toca «Probar otra vez».";
  if (n === "SinRespuesta") return "El teléfono no ha contestado. Mira si hay una ventana preguntando por el permiso de la cámara, toca «Permitir» y luego «Probar otra vez».";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "No encontramos una cámara en este dispositivo.";
  if (n === "NotReadableError" || n === "AbortError" || n === "SinImagen") return "El teléfono no nos da la imagen de la cámara. A veces es porque otra aplicación la está usando: una videollamada o la grabadora de pantalla con la bolita de tu cara. Ciérrala y toca «Probar otra vez».";
  return "No se pudo encender la cámara. Toca «Probar otra vez».";
}

function el(doc, tag, props = {}, kids = []) {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k === "text") n.textContent = v; else if (k === "class") n.className = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v); }
  for (const c of [].concat(kids)) if (c != null) n.append(c); return n;
}
const CSS = `.gyste-cam-src{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}.gyste-cam-src.espejo{transform:scaleX(-1)}.gyste-cam canvas{position:relative}.gyste-cam canvas.espera{opacity:0}.gyste-cam{width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#000;color:#fff;overflow:hidden}.gyste-cam[open]{display:flex;flex-direction:column}.gyste-cam-stage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center}.gyste-cam canvas,.gyste-cam-prev img,.gyste-cam-prev video{display:block;width:100%;height:100%;object-fit:contain;touch-action:manipulation}.gyste-cam-top{position:absolute;inset:8px 8px auto;display:flex;justify-content:space-between;gap:8px;z-index:2}.gyste-cam button{font:inherit;color:#fff;cursor:pointer}.gyste-cam-top button{width:48px;height:48px;border-radius:50%;border:0;background:rgba(0,0,0,.5);font-size:21px;padding:0}.gyste-cam-msg{position:absolute;left:12px;right:12px;bottom:10px;margin:0;text-align:center;font-size:15px;line-height:1.35;text-shadow:0 1px 4px #000;pointer-events:none;z-index:2}.gyste-cam-err{position:absolute;inset:0;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;padding:24px;text-align:center;font-size:17px;line-height:1.45;background:#101619;z-index:1}.gyste-cam-err[hidden],.gyste-cam-prev[hidden],.gyste-cam-bar[hidden],.gyste-cam-shelf[hidden]{display:none}.gyste-cam-shelf{display:flex;gap:8px;overflow-x:auto;padding:10px 10px 4px;scrollbar-width:none}.gyste-cam-shelf::-webkit-scrollbar{display:none}.gyste-cam-f{flex:none;width:76px;min-height:74px;border:2px solid transparent;border-radius:14px;background:#1d262b;padding:6px 2px;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:12px!important;line-height:1.15}.gyste-cam-f span:first-child{font-size:27px;line-height:1.1}.gyste-cam-f[aria-pressed=true]{border-color:#36c7b2;background:#12403a}.gyste-cam-bar{display:flex;align-items:center;justify-content:center;gap:16px;padding:8px 12px calc(12px + env(safe-area-inset-bottom))}.gyste-cam-bar button{min-height:52px;border-radius:26px;border:0;padding:0 20px;font-weight:800;background:#1d262b}.gyste-cam-bar .p{background:#36c7b2;color:#06231f}.gyste-cam-bar .rec{background:#d8343f}.gyste-cam-prev{position:absolute;inset:0;background:#000;z-index:3}.gyste-cam-bar.fin{flex-wrap:wrap;gap:8px}.gyste-cam-bar.fin button{flex:1;min-width:128px}.gyste-cam button:focus-visible{outline:3px solid #ffcf91;outline-offset:2px}`;

// Abre la cámara. onPublish(file) recibe la foto o el vídeo para el creador de publicaciones.
export function openCamara(doc, { onPublish, onFoto, esperaImagen = 5000, esperaPermiso = 20000, loadCara = () => import("./gyste-caretas-cara-v01.mjs?v=r239"), loadCaretas = () => import("./gyste-caretas-v01.mjs?v=r239"), nav = globalThis.navigator, inicio = "perrito" } = {}) {
  doc.getElementById("gyste-camara")?.remove();
  if (!doc.getElementById("gyste-camara-css")) doc.head.append(el(doc, "style", { id: "gyste-camara-css", text: CSS }));
  let stream = null, facing = "user", raf = 0, closed = false, serial = 0, rec = null, mic = null, timer = 0, blob = null, blobUrl = "", actual = filtro(inicio), cara = null, caretas = null, det = null, cargando = false, caras = [], ultimaDet = 0, ultimaCara = 0, juego = null, imgs = new Map(), previo = null, busy = false, encendiendo = false;
  const video = doc.createElement("video"); video.muted = true; video.playsInline = true; video.setAttribute("playsinline", ""); video.setAttribute("muted", ""); video.autoplay = true; video.setAttribute("aria-hidden", "true"); video.className = "gyste-cam-src";
  const canvas = el(doc, "canvas", { width: OUT_W, height: OUT_H, "aria-label": "Tu cámara con el filtro elegido" }), ctx = canvas.getContext("2d");
  const small = doc.createElement("canvas"); small.width = 216; small.height = 384; const sctx = small.getContext("2d", { willReadFrequently: true });
  const conColor = "filter" in ctx;
  const msg = el(doc, "p", { class: "gyste-cam-msg", role: "status" }), errT = el(doc, "p", { text: "" }), retry = el(doc, "button", { type: "button", class: "p", text: "Probar otra vez", onclick: () => encender() });
  const errBox = el(doc, "div", { class: "gyste-cam-err", hidden: true }, [errT, el(doc, "div", { class: "gyste-cam-bar fin" }, [retry, el(doc, "button", { type: "button", text: "Usar la otra cámara", onclick: () => { facing = facing === "user" ? "environment" : "user"; encender(); } }), onFoto ? el(doc, "button", { type: "button", text: "Poner caretas a una foto", onclick: () => { close(); onFoto(); } }) : null])]);
  const prev = el(doc, "div", { class: "gyste-cam-prev", hidden: true });
  const cerrar = el(doc, "button", { type: "button", "aria-label": "Cerrar la cámara", text: "✕", onclick: () => close() }), girar = el(doc, "button", { type: "button", "aria-label": "Cambiar entre cámara delantera y trasera", text: "🔄", onclick: () => { if (rec || encendiendo) return; facing = facing === "user" ? "environment" : "user"; encender(); } });
  const stage = el(doc, "div", { class: "gyste-cam-stage" }, [video, canvas, msg, errBox, el(doc, "div", { class: "gyste-cam-top" }, [cerrar, girar]), prev]);
  const shelf = el(doc, "div", { class: "gyste-cam-shelf", role: "group", "aria-label": "Filtros" }, FILTROS.filter(f => conColor || !(f.color && !f.piezas.length)).map(f => el(doc, "button", { type: "button", class: "gyste-cam-f", "data-filtro": f.key, "aria-pressed": "false", onclick: () => elegir(f.key) }, [el(doc, "span", { "aria-hidden": "true", text: f.icon }), el(doc, "span", { text: f.name })])));
  const foto = el(doc, "button", { type: "button", class: "p", id: "gyste-cam-foto", text: "📷 Foto", onclick: () => hacerFoto() }), graba = el(doc, "button", { type: "button", id: "gyste-cam-graba", text: "🎥 Grabar", onclick: () => rec ? parar() : grabar() });
  const puedeGrabar = typeof MediaRecorder !== "undefined" && typeof canvas.captureStream === "function"; graba.hidden = !puedeGrabar;
  const bar = el(doc, "div", { class: "gyste-cam-bar" }, [foto, graba]);
  const finBar = el(doc, "div", { class: "gyste-cam-bar fin", hidden: true }, [
    el(doc, "button", { type: "button", class: "p", text: "Publicar en GYSTE", onclick: () => { const f = archivo(); if (!f) return; close(); onPublish?.(f); } }),
    el(doc, "button", { type: "button", text: "Compartir", onclick: async () => { const f = archivo(); if (!f || busy) return; busy = true; try { if (nav?.canShare?.({ files: [f] })) await nav.share({ files: [f] }); else guardar(f); } catch (x) { if (x?.name !== "AbortError") guardar(f); } finally { busy = false; } } }),
    el(doc, "button", { type: "button", text: "Guardar", onclick: () => { const f = archivo(); if (f) guardar(f); } }),
    el(doc, "button", { type: "button", text: "Repetir", onclick: () => volver() }),
  ]);
  const dialog = el(doc, "dialog", { id: "gyste-camara", class: "gyste-cam", "aria-label": "Cámara con filtros" }, [stage, shelf, bar, finBar]);

  const reloj = () => (globalThis.performance?.now?.() ?? Date.now());
  function imagen(key) {
    if (imgs.has(key)) return imgs.get(key); const d = DIBUJOS[key] || caretas?.sticker(key); if (!d) return null;
    const i = new Image(); i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(d.svg.replace("<svg ", `<svg width="400" height="${Math.round(400 * d.aspect)}" `)); const o = { i, aspect: d.aspect }; imgs.set(key, o); return o;
  }
  const necesitaCara = f => f.piezas.length > 0 || f.juego === "eliges";
  async function prepararCara() {
    if (det || cargando) return; cargando = true; if (!encendiendo && errBox.hidden) decir("Preparando los filtros… (la primera vez descarga unos 4 MB)");
    try { [caretas, cara] = await Promise.all([caretas || loadCaretas(), cara || loadCara()]); const d = await cara.loadLiveDetector(); if (closed) return; det = d; if (!encendiendo && errBox.hidden) decir(pista()); }
    catch { if (!closed) decir("No se pudieron cargar los filtros de cara. Revisa tu conexión y vuelve a tocar el filtro."); }
    finally { cargando = false; }
  }
  function pista() { return actual.juego === "ruleta" ? "Toca la pantalla para girar" : actual.juego === "eliges" ? "Inclina la cabeza hacia tu respuesta, o toca un lado" : ""; }
  function decir(t) { if (msg.textContent !== t) msg.textContent = t; }
  function elegir(key) {
    actual = filtro(key); for (const b of shelf.children) b.setAttribute("aria-pressed", String(b.dataset.filtro === actual.key));
    juego = actual.juego === "ruleta" ? crearRuleta(actual.tema) : actual.juego === "eliges" ? crearEliges() : null; if (!encendiendo) decir(pista());
    if (necesitaCara(actual)) prepararCara();
  }
  async function encender() {
    const my = ++serial; encendiendo = true; errBox.hidden = true; soltar(); canvas.classList.add("espera"); video.classList.toggle("espejo", facing === "user"); decir("Encendiendo la cámara… Si el teléfono te pregunta, toca «Permitir».");
    try {
      if (!nav?.mediaDevices?.getUserMedia) throw Object.assign(new Error("sin cámara"), { name: "NotFoundError" });
      // De más a menos exigente; se da por buena solo la cámara que de verdad entrega imagen.
      const modos = [{ facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }, { facingMode: facing }, true]; let fallo = null, lista = false;
      for (const modo of modos) {
        let s = null; try { s = await pedir({ audio: false, video: modo }); } catch (x) { fallo = x; if (x?.name === "NotAllowedError" || x?.name === "SecurityError" || x?.name === "SinRespuesta") break; continue; }
        if (closed || my !== serial) { s.getTracks().forEach(t => t.stop()); return; }
        stream = s; video.srcObject = s; caras = []; video.play().catch(() => {});
        if (await hayImagen(my)) { lista = true; break; } if (closed || my !== serial) return; fallo = Object.assign(new Error("sin imagen"), { name: "SinImagen" }); soltar();
      }
      if (!lista) throw fallo;
      encendiendo = false; decir(cargando ? "Preparando los filtros… (la primera vez descarga unos 4 MB)" : pista()); vigilar(stream, my);
      cancelAnimationFrame(raf); raf = requestAnimationFrame(pintar);
    } catch (x) { if (!closed && my === serial) { errT.textContent = mensajeCamara(x) + ` (Código: ${x?.name || "?"}-${video.readyState}-${video.videoWidth})`; errBox.hidden = false; decir(""); } }
    finally { if (my === serial) encendiendo = false; }
  }
  // Algunos teléfonos no contestan a la petición: a los 20 s se avisa (y si contesta tarde, se apaga).
  function pedir(c) { return new Promise((ok, mal) => { let tarde = false; const t = setTimeout(() => { tarde = true; mal(Object.assign(new Error("sin respuesta"), { name: "SinRespuesta" })); }, esperaPermiso); nav.mediaDevices.getUserMedia(c).then(s => { clearTimeout(t); if (tarde) s.getTracks().forEach(k => k.stop()); else ok(s); }, x => { clearTimeout(t); mal(x); }); }); }
  // Espera a que llegue el primer fotograma de verdad.
  async function hayImagen(my) { const fin = reloj() + esperaImagen; while (reloj() < fin) { if (closed || my !== serial) return false; if (video.videoWidth > 0 && video.readyState >= 2 && !stream?.getVideoTracks()[0]?.muted) return true; await new Promise(ok => setTimeout(ok, 80)); } return false; }
  // Si a mitad otra aplicación se queda con la cámara, se dice en vez de dejar la imagen parada.
  function vigilar(s, my) { const t = s.getVideoTracks()[0]; if (!t) return; const cae = () => { if (closed || my !== serial || stream !== s || doc.visibilityState === "hidden") return; parar(); soltar(); if (blob) return; errT.textContent = mensajeCamara({ name: "SinImagen" }); errBox.hidden = false; decir(""); }; t.onended = cae; t.onmute = () => setTimeout(() => { if (t.muted) cae(); }, 2500); }
  function soltar() { cancelAnimationFrame(raf); raf = 0; stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }
  function detectar(now) {
    if (!det || !necesitaCara(actual) || now - ultimaDet < 60) return; ultimaDet = now;
    try {
      sctx.drawImage(canvas, 0, 0, small.width, small.height);
      const k = OUT_W / small.width, n = cara.toFaces(det.detectForVideo(small, now), small.width, small.height).slice(0, 4).map(f => { const q = p => ({ x: p.x * k, y: p.y * k }); return { eyeL: q(f.eyeL), eyeR: q(f.eyeR), nose: q(f.nose), mouth: q(f.mouth), box: { x: f.box.x * k, y: f.box.y * k, w: f.box.w * k, h: f.box.h * k } }; });
      if (n.length) { caras = n.map(f => suavizar(caras.filter(Boolean).sort((a, b) => Math.hypot(a.nose.x - f.nose.x, a.nose.y - f.nose.y) - Math.hypot(b.nose.x - f.nose.x, b.nose.y - f.nose.y))[0], f)); ultimaCara = now; }
      else if (now - ultimaCara > 350) caras = [];
    } catch { /* un fotograma perdido no detiene la cámara */ }
  }
  function letrero(txt, x, y, size, fondo, color = W, max = OUT_W - 60) {
    ctx.save(); let s = size; ctx.font = `800 ${s}px system-ui,sans-serif`; while (ctx.measureText(txt).width > max && s > 18) { s -= 2; ctx.font = `800 ${s}px system-ui,sans-serif`; }
    const w = ctx.measureText(txt).width + s * 1.1, h = s * 1.75; ctx.fillStyle = fondo; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2.6) : ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill(); ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(txt, x, y + s * 0.05); ctx.restore();
  }
  function flotar(lista, now) {
    ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let i = 0; i < 12; i++) { const v = 0.05 + (i % 5) * 0.012, y = ((now * v + i * 137) % (OUT_H + 80)) - 40, x = ((i * 193) % OUT_W) + Math.sin(now / 900 + i) * 22; ctx.globalAlpha = 0.85; ctx.font = `${22 + (i % 4) * 8}px system-ui,sans-serif`; ctx.fillText(lista[i % lista.length], x, y); }
    ctx.restore();
  }
  function pintarJuego(now) {
    if (actual.juego === "ruleta") { const j = juego.leer(now); letrero(j.titulo, OUT_W / 2, 150, 34, "rgba(0,0,0,.62)"); letrero(j.texto, OUT_W / 2, 226, j.listo ? 52 : 44, j.listo ? M : "rgba(255,255,255,.94)", j.listo ? "#06231f" : D); if (j.listo) flotar(["✨", "🎉"], now); return; }
    const f = caras[0]; if (f && cara) { const g = cara.geometry(f); juego.mover(g.r * 180 / Math.PI, now); }
    const j = juego.leer(now);
    if (j.fin) { letrero("Yo elegí:", OUT_W / 2, 130, 34, "rgba(0,0,0,.62)"); j.hechas.forEach((t, i) => letrero(t, OUT_W / 2, 192 + i * 58, 32, "rgba(255,255,255,.94)", D)); letrero("¿Y tú?", OUT_W / 2, OUT_H - 110, 44, C); return; }
    letrero(`${j.n} de ${j.total}`, OUT_W / 2, 104, 24, "rgba(0,0,0,.55)");
    if (j.elegida) { letrero(j.elegida, OUT_W / 2, 200, 52, M, "#06231f"); return; }
    letrero(j.par[0], OUT_W * 0.26, 200 , 32, j.lado < 0 ? M : "rgba(255,255,255,.94)", D, OUT_W * 0.4); letrero(j.par[1], OUT_W * 0.74, 200, 32, j.lado > 0 ? M : "rgba(255,255,255,.94)", D, OUT_W * 0.4);
  }
  function pintar() {
    if (closed) return; raf = requestAnimationFrame(pintar); const c = recorte(video.videoWidth, video.videoHeight); if (!c || video.readyState < 2) return;
    const now = reloj(); ctx.save(); if (facing === "user") { ctx.translate(OUT_W, 0); ctx.scale(-1, 1); }
    // La cara se busca en la imagen limpia; el color y los dibujos van después.
    ctx.drawImage(video, c.sx, c.sy, c.sw, c.sh, 0, 0, OUT_W, OUT_H); ctx.restore(); detectar(now);
    if (actual.color && conColor) { ctx.save(); ctx.filter = COLORES[actual.color]; if (facing === "user") { ctx.translate(OUT_W, 0); ctx.scale(-1, 1); } ctx.drawImage(video, c.sx, c.sy, c.sw, c.sh, 0, 0, OUT_W, OUT_H); ctx.restore(); }
    if (cara && actual.piezas.length) for (const f of caras) { const g = cara.geometry(f); for (const key of actual.piezas) { const o = imagen(key), p = DIBUJOS[key] ? colocar(key, f, g) : cara.autoPlace(key, f); if (!o || !p || !o.i.complete || !o.i.naturalWidth) continue; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.drawImage(o.i, -p.w / 2, -p.w * o.aspect / 2, p.w, p.w * o.aspect); ctx.restore(); } }
    if (actual.flota) flotar(actual.flota, now); if (juego) pintarJuego(now);
    ctx.save(); ctx.globalAlpha = 0.8; ctx.font = "800 22px system-ui,sans-serif"; ctx.textAlign = "right"; ctx.fillStyle = W; ctx.shadowColor = "#000"; ctx.shadowBlur = 5; ctx.fillText("GYSTE", OUT_W - 18, OUT_H - 20); ctx.restore(); if (canvas.classList.contains("espera")) canvas.classList.remove("espera");
  }
  canvas.addEventListener("click", ev => { if (!juego) return; if (juego.girar) juego.girar(reloj()); else { const r = canvas.getBoundingClientRect(); juego.leer(reloj()).fin ? (juego = crearEliges()) : juego.tocar(ev.clientX - r.left < r.width / 2 ? -1 : 1, reloj()); } });
  function hacerFoto() { if (!stream || rec || busy) return; busy = true; canvas.toBlob(b => { busy = false; if (b && !closed) mostrar(b, "jpg"); }, "image/jpeg", 0.9); }
  async function grabar() {
    if (!stream || rec || busy) return; busy = true;
    try { mic = await nav.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { mic = null; }
    busy = false; if (closed || !stream) { mic?.getTracks().forEach(t => t.stop()); mic = null; return; }
    const out = canvas.captureStream(24); mic?.getAudioTracks().forEach(t => out.addTrack(t));
    const tipos = (mic ? ["video/mp4;codecs=avc1.42001f,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"] : ["video/mp4;codecs=avc1.42001f", "video/webm;codecs=vp8", "video/webm", "video/mp4"]).filter(t => MediaRecorder.isTypeSupported(t));
    let r = null; for (const mimeType of tipos) { try { r = new MediaRecorder(out, { mimeType, videoBitsPerSecond: 1800000, audioBitsPerSecond: 64000 }); break; } catch { /* se prueba el siguiente formato */ } }
    if (!r) { mic?.getTracks().forEach(t => t.stop()); mic = null; decir("Este navegador no puede grabar. Puedes hacer fotos."); return; }
    const partes = []; rec = r; r.ondataavailable = x => { if (x.data?.size) partes.push(x.data); };
    r.onstop = () => { clearInterval(timer); out.getTracks().forEach(t => t.stop()); mic?.getTracks().forEach(t => t.stop()); mic = null; rec = null; graba.textContent = "🎥 Grabar"; graba.classList.remove("rec"); foto.disabled = false; shelf.hidden = false; if (closed) return; const tipo = (r.mimeType || "video/webm").split(";")[0], b = new Blob(partes, { type: tipo }); if (b.size) mostrar(b, tipo === "video/mp4" ? "mp4" : "webm"); else decir("No se grabó nada. Inténtalo otra vez."); };
    r.start(1000); const t0 = reloj(); graba.classList.add("rec"); foto.disabled = true; const pon = () => { const s = Math.floor((reloj() - t0) / 1000); graba.textContent = `⏹ Parar · ${Math.min(s, MAX_SECONDS)} s`; if (s >= MAX_SECONDS) parar(); }; pon(); timer = setInterval(pon, 250); decir(mic ? pista() : "Grabando sin sonido: no hay permiso de micrófono.");
  }
  function parar() { try { if (rec?.state !== "inactive") rec?.stop(); } catch { /* ya estaba parada */ } }
  function mostrar(b, ext) {
    blob = { b, ext }; blobUrl = URL.createObjectURL(b); prev.replaceChildren(ext === "jpg" ? el(doc, "img", { src: blobUrl, alt: "Tu foto con el filtro" }) : el(doc, "video", { src: blobUrl, controls: true, loop: true, playsinline: true, autoplay: true }));
    prev.hidden = false; shelf.hidden = true; bar.hidden = true; finBar.hidden = false; cancelAnimationFrame(raf); raf = 0; finBar.querySelector("button")?.focus();
  }
  function archivo() { return blob ? new File([blob.b], nombreArchivo(blob.ext), { type: blob.b.type || "image/jpeg" }) : null; }
  function guardar(f) { const u = URL.createObjectURL(f), a = el(doc, "a", { href: u, download: f.name }); dialog.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); }
  function limpiar() { prev.replaceChildren(); prev.hidden = true; if (blobUrl) URL.revokeObjectURL(blobUrl); blobUrl = ""; blob = null; }
  function volver() { limpiar(); shelf.hidden = false; bar.hidden = false; finBar.hidden = true; elegir(actual.key); if (stream) raf = requestAnimationFrame(pintar); else encender(); }
  const oculto = () => { if (doc.visibilityState === "hidden") { parar(); soltar(); } else if (!closed && !stream && !blob) encender(); };
  function close() { if (closed) return; closed = true; serial++; parar(); clearInterval(timer); mic?.getTracks().forEach(t => t.stop()); soltar(); limpiar(); doc.removeEventListener("visibilitychange", oculto); globalThis.removeEventListener?.("pagehide", close); try { dialog.close(); } catch { /* ya cerrada */ } dialog.remove(); previo?.focus?.(); }
  dialog.addEventListener("close", close); doc.addEventListener("visibilitychange", oculto); globalThis.addEventListener?.("pagehide", close);
  previo = doc.activeElement; doc.body.append(dialog); try { dialog.showModal(); } catch { dialog.setAttribute("open", ""); }
  elegir(actual.key); encender(); return { dialog, close };
}
