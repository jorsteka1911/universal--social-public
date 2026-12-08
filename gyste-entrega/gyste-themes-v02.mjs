// gyste-themes-v02.mjs — 12 combinaciones de colores para GYSTE.
// Autoría: Muse (2026-12-08). Módulo aparte, sin tocar index.html.
// Lo más llamativo de 2026: los degradados llamativos están en ~40% de
// las apps más descargadas; los colores del icono influyen hasta un 47%
// en las descargas; el color estratégico sube la interacción un 23% y
// el tiempo de sesión un 31%. Cada tema es una combinación completa
// (fondo, superficie, texto, acento, degradado) para que el usuario
// cambie el aspecto de GYSTE con un toque.
//
// Uso (lo cablea ChatGPT en index.html, ver INSTRUCCIONES_CHATGPT.md):
//   import { GYSTE_THEMES, themeById, themePickerHTML, applyTheme } from "./gyste-themes-v02.mjs";
//   themePickerHTML("atardecer-neon")  -> HTML del selector de temas
//   applyTheme(themeById("caribe"))    -> aplica el tema (variables CSS)
// El tema elegido se guarda en localStorage (clave "gyste-theme") y se
// aplica al arrancar.

// Cada tema: fondo, superficie (tarjetas), texto, texto suave, acento,
// segundo acento y degradado principal (para cabeceras y botones).
export const GYSTE_THEMES = [
  { id: "oceano", name: "Océano profundo", desc: "El aspecto actual de GYSTE: azul oscuro y tranquilo.",
    bg: "#0A1929", surface: "#0E2438", text: "#E8F0F8", muted: "#9DB4C8", accent: "#1C6EA4", accent2: "#2A9D8F",
    gradient: "linear-gradient(135deg, #0A1929, #1C6EA4)" },
  { id: "atardecer-neon", name: "Atardecer neón", desc: "Cristal oscuro con orbes violeta, azul neón y rosa: lo más 2026.",
    bg: "#12081F", surface: "#1E1030", text: "#F5F0FF", muted: "#B9A8D6", accent: "#7C4DFF", accent2: "#FF4081",
    gradient: "linear-gradient(135deg, #7C4DFF, #00E5FF, #FF4081)" },
  { id: "amanecer-coral", name: "Amanecer coral", desc: "Coral intenso sobre arena cálida: energía y acción.",
    bg: "#FFF3EC", surface: "#FFFFFF", text: "#2B1A12", muted: "#8A6A5C", accent: "#FF6B4A", accent2: "#FFB703",
    gradient: "linear-gradient(135deg, #FF6B4A, #FFB703)" },
  { id: "selva", name: "Selva", desc: "Verdes musgo y terracota: natural y sostenible.",
    bg: "#1C2B1A", surface: "#263D24", text: "#EAF2E4", muted: "#A8BFA0", accent: "#7FB069", accent2: "#C67B5C",
    gradient: "linear-gradient(135deg, #556B2F, #C67B5C)" },
  { id: "aurora", name: "Aurora", desc: "Pastel etéreo que pasa a violeta profundo: calma y profundidad.",
    bg: "#E0F7FA", surface: "#FFFFFF", text: "#1A2A3A", muted: "#5A7A8A", accent: "#7C4DFF", accent2: "#00B8D4",
    gradient: "linear-gradient(135deg, #E0F7FA, #7C4DFF)" },
  { id: "neon-nocturno", name: "Neón nocturno", desc: "Negro con cian y rosa eléctricos: alto contraste, muy llamativo.",
    bg: "#000000", surface: "#101018", text: "#F0F0F5", muted: "#8A8A9A", accent: "#00E5FF", accent2: "#FF4081",
    gradient: "linear-gradient(135deg, #00E5FF, #FF4081)" },
  { id: "arena-calida", name: "Arena cálida", desc: "Minimalismo cálido: moca, avena y arcilla, cómodo para horas.",
    bg: "#F5EFE6", surface: "#FFFDF8", text: "#2E2620", muted: "#8A7A6A", accent: "#A67C52", accent2: "#C9A227",
    gradient: "linear-gradient(135deg, #D9C7A7, #A67C52)" },
  { id: "neubrutalista", name: "Neubrutalista", desc: "Bloques saturados y bordes gruesos: atrevido, para la generación Z.",
    bg: "#FFF200", surface: "#FFFFFF", text: "#111111", muted: "#555555", accent: "#FF2E88", accent2: "#2E5BFF",
    gradient: "linear-gradient(135deg, #FF2E88, #2E5BFF)" },
  { id: "rosa-amanecer", name: "Rosa amanecer", desc: "Pastel suave rosa y lavanda: dulce y humano.",
    bg: "#FFF0F3", surface: "#FFFFFF", text: "#33202A", muted: "#9A7A88", accent: "#FF8FAB", accent2: "#B8A9E8",
    gradient: "linear-gradient(135deg, #FF8FAB, #B8A9E8)" },
  { id: "bosque", name: "Bosque", desc: "Verde oscuro con dorado: elegante y natural.",
    bg: "#0C1F16", surface: "#142E22", text: "#EAF5EC", muted: "#8FB89A", accent: "#2E9E5B", accent2: "#C9A227",
    gradient: "linear-gradient(135deg, #0C1F16, #2E9E5B)" },
  { id: "caribe", name: "Caribe", desc: "Turquesa, coral y arena: el mar, el sol y Cuba.",
    bg: "#062A33", surface: "#0B3D46", text: "#E8FBFF", muted: "#8FC9D4", accent: "#00C2A8", accent2: "#FF7A59",
    gradient: "linear-gradient(135deg, #00C2A8, #FFD166, #FF7A59)" },
  { id: "medianoche-violeta", name: "Medianoche violeta", desc: "Violeta profundo y premium: noche y misterio.",
    bg: "#14082B", surface: "#1E0F3D", text: "#F0EAFB", muted: "#A894CC", accent: "#9D4EDD", accent2: "#E0AAFF",
    gradient: "linear-gradient(135deg, #5A189A, #9D4EDD)" },
];

export function themeById(id) {
  return GYSTE_THEMES.find((t) => t.id === id) || GYSTE_THEMES[0];
}

// Selector de temas: una cuadrícula de muestras con el nombre de cada tema.
// Cada muestra lleva data-theme-id para que ChatGPT conecte el clic.
export function themePickerHTML(currentId = "oceano") {
  const cards = GYSTE_THEMES.map((t) => {
    const active = t.id === currentId ? " active" : "";
    return `<button type="button" class="gyste-theme-card${active}" data-theme-id="${t.id}" style="background:${t.gradient}" aria-label="${escapeHtml(t.name)}" title="${escapeHtml(t.name)} — ${escapeHtml(t.desc)}"><span class="gyste-theme-name">${escapeHtml(t.name)}</span></button>`;
  }).join("");
  return `<div class="gyste-theme-picker" role="group" aria-label="Temas de color">${cards}</div>`;
}

// Aplica un tema poniendo variables CSS en el documento. GYSTE ya usa
// colores fijos en su CSS; ChatGPT debe hacer que los colores principales
// lean de estas variables (ver INSTRUCCIONES_CHATGPT.md).
export function applyTheme(theme, doc = null) {
  const root = (doc || (typeof document !== "undefined" ? document : null))?.documentElement;
  if (!root) return false;
  const vars = {
    "--gyste-bg": theme.bg, "--gyste-surface": theme.surface,
    "--gyste-text": theme.text, "--gyste-muted": theme.muted,
    "--gyste-accent": theme.accent, "--gyste-accent2": theme.accent2,
    "--gyste-gradient": theme.gradient,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  try { (doc || (typeof localStorage !== "undefined" ? localStorage : null))?.setItem?.("gyste-theme", theme.id); } catch { /* sin almacenamiento */ }
  return true;
}

// Lee el tema guardado (o el primero si no hay ninguno).
export function savedThemeId(storage = null) {
  try {
    const s = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    const id = s?.getItem?.("gyste-theme");
    return GYSTE_THEMES.some((t) => t.id === id) ? id : GYSTE_THEMES[0].id;
  } catch { return GYSTE_THEMES[0].id; }
}

function escapeHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
