// GYSTE · Caretas GYSTE, paso 2 (r195): la cara se detecta sola, dentro del teléfono.
// - El detector (MediaPipe BlazeFace, Apache-2.0) está alojado en GYSTE (/vendor/caretas) y solo se descarga si la
//   persona lo pide (unos 4 MB, una vez). La foto nunca sale del teléfono; no se guarda nada de la cara.
// - Coloca cada careta en su sitio (gafas en los ojos, sombrero en la cabeza…) y aplica efectos: ojos grandes,
//   boca grande y cara larga. Los cálculos son funciones puras para poder probarlos sin navegador.
export const DOWNLOAD_MB = 4;
export const BASE = "/vendor/caretas";
let pending = null;

// Carga perezosa del detector (una sola vez por página; si falla, se puede reintentar).
export function loadDetector(base = BASE, importer = u => import(u)) {
  if (pending) return pending;
  pending = (async () => {
    const v = await importer(base + "/vision_bundle.mjs");
    return v.FaceDetector.createFromOptions(
      { wasmLoaderPath: base + "/vision_wasm_internal.js", wasmBinaryPath: base + "/vision_wasm_internal.wasm" },
      { baseOptions: { modelAssetPath: base + "/blaze_face_short_range.tflite", delegate: "CPU" }, runningMode: "IMAGE", minDetectionConfidence: 0.5 });
  })();
  pending.catch(() => { pending = null; });
  return pending;
}

// r238: el mismo detector, en modo vídeo, para la Cámara con filtros. Instancia aparte: las fotos siguen igual.
let livePending = null;
export function loadLiveDetector(base = BASE, importer = u => import(u)) {
  if (livePending) return livePending;
  livePending = (async () => {
    const v = await importer(base + "/vision_bundle.mjs");
    return v.FaceDetector.createFromOptions(
      { wasmLoaderPath: base + "/vision_wasm_internal.js", wasmBinaryPath: base + "/vision_wasm_internal.wasm" },
      { baseOptions: { modelAssetPath: base + "/blaze_face_short_range.tflite", delegate: "CPU" }, runningMode: "VIDEO", minDetectionConfidence: 0.5 });
  })();
  livePending.catch(() => { livePending = null; });
  return livePending;
}

// Convierte el resultado de MediaPipe en caras simples, en píxeles de la imagen. Máximo 6, de la más grande a la menor.
export function toFaces(result, w, h) {
  const out = [];
  for (const d of result?.detections || []) {
    const b = d.boundingBox, k = d.keypoints || [];
    if (!b || k.length < 4 || !(b.width > 0 && b.height > 0)) continue;
    const P = i => ({ x: k[i].x * w, y: k[i].y * h });
    const [e1, e2] = [P(0), P(1)].sort((a, c) => a.x - c.x);
    out.push({ eyeL: e1, eyeR: e2, nose: P(2), mouth: P(3), box: { x: b.originX, y: b.originY, w: b.width, h: b.height } });
  }
  return out.sort((a, c) => c.box.w * c.box.h - a.box.w * a.box.h).slice(0, 6);
}

export function geometry(f) {
  const mid = { x: (f.eyeL.x + f.eyeR.x) / 2, y: (f.eyeL.y + f.eyeR.y) / 2 };
  const r = Math.atan2(f.eyeR.y - f.eyeL.y, f.eyeR.x - f.eyeL.x);
  const eye = Math.hypot(f.eyeR.x - f.eyeL.x, f.eyeR.y - f.eyeL.y) || f.box.w * 0.4;
  return { mid, r, eye, up: { x: Math.sin(r), y: -Math.cos(r) } };
}

// Dónde va cada careta en una cara.
export function autoPlace(key, f) {
  if (!f) return null;
  const { mid, r, eye, up } = geometry(f), bw = f.box.w, bh = f.box.h;
  const at = (p, dist, w) => ({ key, x: p.x + up.x * dist, y: p.y + up.y * dist, w: Math.round(w), r });
  const between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  switch (key) {
    case "gafas": return at(mid, 0, eye * 2.3);
    case "corazones": return at(mid, 0, eye * 2.2);
    case "nariz": return at(f.nose, 0, eye * 2.6);
    case "bigote": return at(between(f.nose, f.mouth, 0.5), 0, eye * 1.5);
    case "orejas": return at(mid, bh * 0.62, bw * 1.3);
    case "yarey": return at(mid, bh * 0.66, bw * 1.9);
    case "flores": return at(mid, bh * 0.52, bw * 1.45);
    case "brillos": return { key, x: mid.x + Math.cos(r) * eye * 1.3, y: mid.y + Math.sin(r) * eye * 1.3 - eye * 0.2, w: Math.round(eye * 0.9), r: 0 };
    case "arana": return at(mid, bh * 0.38, eye * 1.1);
    case "raton": return at(f.mouth, -eye * 0.2, eye * 1.7);
    default: return null;
  }
}

// ——— Efectos sobre los píxeles (img = {width, height, data: Uint8ClampedArray RGBA}) ———
function sample(src, x, y, out, o) {
  const w = src.width, h = src.height, d = src.data;
  x = Math.min(w - 1, Math.max(0, x)); y = Math.min(h - 1, Math.max(0, y));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
  for (let c = 0; c < 4; c++) {
    const a = d[(y0 * w + x0) * 4 + c], b = d[(y0 * w + x1) * 4 + c], e = d[(y1 * w + x0) * 4 + c], g = d[(y1 * w + x1) * 4 + c];
    out[o + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + g * fx) * fy;
  }
}
// Lupa redonda: agranda lo que hay en el centro, sin cortes en el borde.
export function bulge(src, cx, cy, radius, strength = 0.45) {
  const out = new Uint8ClampedArray(src.data), w = src.width, h = src.height, R = Math.max(1, radius);
  const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(w - 1, Math.ceil(cx + R)), y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(h - 1, Math.ceil(cy + R));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x - cx, dy = y - cy, rr = Math.hypot(dx, dy); if (rr >= R || rr === 0) continue;
    const k = Math.pow(rr / R, strength);   // < 1 → se toma de más cerca del centro → se ve más grande
    sample(src, cx + dx * k, cy + dy * k, out, (y * w + x) * 4);
  }
  return { width: w, height: h, data: out };
}
// Cara larga: estira hacia abajo la parte de la cara bajo los ojos, con transición suave a los lados.
export function stretch(src, f, amount = 0.35) {
  const out = new Uint8ClampedArray(src.data), w = src.width, h = src.height, { mid } = geometry(f);
  const top = mid.y, half = f.box.w * 0.75, bottom = Math.min(h - 1, f.box.y + f.box.h * (1.25 + amount));
  const x0 = Math.max(0, Math.floor(mid.x - half)), x1 = Math.min(w - 1, Math.ceil(mid.x + half));
  for (let y = Math.max(0, Math.ceil(top)); y <= bottom; y++) {
    const v = (y - top) / Math.max(1, bottom - top);          // 0 en los ojos, 1 abajo
    const fall = Math.sin(Math.PI * Math.min(1, v));          // nada en los extremos (sin cortes)
    for (let x = x0; x <= x1; x++) {
      const t = 1 - Math.pow(Math.abs(x - mid.x) / half, 2); if (t <= 0) continue;
      const sy = y - (y - top) * amount / (1 + amount) * fall * t;
      sample(src, x, sy, out, (y * w + x) * 4);
    }
  }
  return { width: w, height: h, data: out };
}
// Aplica los efectos elegidos a todas las caras.
export function applyEffects(src, faces, fx = {}) {
  let img = src;
  for (const f of faces || []) {
    const { eye } = geometry(f);
    // Orden: ojos y boca primero (en su sitio original) y después la cara larga, que lo desplaza todo hacia abajo.
    if (fx.eyes) { img = bulge(img, f.eyeL.x, f.eyeL.y, eye * 0.5, 0.45); img = bulge(img, f.eyeR.x, f.eyeR.y, eye * 0.5, 0.45); }
    if (fx.mouth) img = bulge(img, f.mouth.x, f.mouth.y, eye * 0.62, 0.45);
    if (fx.long) img = stretch(img, f, 0.35);
  }
  return img;
}
