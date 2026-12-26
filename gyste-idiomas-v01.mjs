// r236 · Inglés por sonidos: frases enteras, cómo suenan escritas en español y la voz del propio teléfono.
// Sin gramática, sin cuenta externa y sin enviar nada: el progreso se guarda solo en este dispositivo.
export const LEVELS = [
  ["👋 Saludar", [
    ["Hi, how are you?", "Jai, jáu ar iú?", "Hola, ¿cómo estás?"],
    ["I'm fine, thank you.", "Aim fáin, zénk iú", "Estoy bien, gracias."],
    ["What's your name?", "Uáts ior néim?", "¿Cómo te llamas?"],
    ["My name is Ana.", "Mai néim is Ana", "Me llamo Ana."],
    ["Nice to meet you.", "Náis tu mít iú", "Encantado de conocerte."],
    ["See you tomorrow.", "Sí iú tumórou", "Hasta mañana."]]],
  ["🙋 Pedir ayuda", [
    ["Can you help me, please?", "Kan iú jélp mi, plís?", "¿Me ayudas, por favor?"],
    ["I don't understand.", "Ai dóunt anderstánd", "No entiendo."],
    ["Can you repeat that?", "Kan iú ripít dat?", "¿Lo repites?"],
    ["Speak slowly, please.", "Spík slóuli, plís", "Habla despacio, por favor."],
    ["Where is the bathroom?", "Uér is de báz-rum?", "¿Dónde está el baño?"],
    ["I'm lost.", "Aim lóst", "Estoy perdido."]]],
  ["🛒 Comprar y comer", [
    ["How much is it?", "Jáu mach ís it?", "¿Cuánto cuesta?"],
    ["I would like a coffee.", "Ai uúd láik a kófi", "Quisiera un café."],
    ["Water, please.", "Uóter, plís", "Agua, por favor."],
    ["I'm hungry.", "Aim jángri", "Tengo hambre."],
    ["It's very good.", "Its véri gud", "Está muy bueno."],
    ["The bill, please.", "De bil, plís", "La cuenta, por favor."]]],
  ["💼 Trabajo", [
    ["I'm looking for a job.", "Aim lúkin for a yob", "Busco trabajo."],
    ["I can start today.", "Ai kan start tudéi", "Puedo empezar hoy."],
    ["I have experience.", "Ai jav ekspíriens", "Tengo experiencia."],
    ["What time do I start?", "Uát táim du ai start?", "¿A qué hora empiezo?"],
    ["I need a day off.", "Ai níid a déi of", "Necesito un día libre."],
    ["Thank you for the opportunity.", "Zénk iú for di oportiúniti", "Gracias por la oportunidad."]]],
  ["❤️ Familia", [
    ["This is my mother.", "Dis is mai máder", "Esta es mi madre."],
    ["I have a daughter.", "Ai jav a dóter", "Tengo una hija."],
    ["I miss you.", "Ai mis iú", "Te extraño."],
    ["I love you so much.", "Ai lav iú so mach", "Te quiero mucho."],
    ["Take care of yourself.", "Téik kér of iorsélf", "Cuídate mucho."],
    ["Call me when you can.", "Kol mi uén iú kan", "Llámame cuando puedas."]]],
  ["🚑 Urgencias", [
    ["I need a doctor.", "Ai níid a dóktor", "Necesito un médico."],
    ["It hurts here.", "It jérts jíer", "Me duele aquí."],
    ["Call an ambulance.", "Kol an ámbiulans", "Llama a una ambulancia."],
    ["I lost my phone.", "Ai lóst mai fóun", "Perdí mi teléfono."],
    ["Where is the hospital?", "Uér is de jóspital?", "¿Dónde está el hospital?"],
    ["Please, wait for me.", "Plís, uéit for mi", "Por favor, espérame."]]]
];
export const TOTAL = LEVELS.reduce((n, l) => n + l[1].length, 0);
const KEY = "gyste-ingles-v1:";
export function known(storage, uid) {
  try { const v = JSON.parse(storage?.getItem(KEY + uid) || "[]"); const all = new Set(LEVELS.flatMap(l => l[1].map(p => p[0]))); return new Set((Array.isArray(v) ? v : []).filter(x => all.has(x))); } catch { return new Set(); }
}
export function save(storage, uid, set) { try { storage?.setItem(KEY + uid, JSON.stringify([...set])); return true; } catch { return false; } }
export function pickVoice(voices) {
  const en = Array.from(voices || []).filter(v => /^en(?:[-_]|$)/i.test(String(v?.lang || "")));
  return en.sort((a, b) => Number(b.localService === true) - Number(a.localService === true) || Number(/US/i.test(b.lang)) - Number(/US/i.test(a.lang)))[0] || null;
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const CSS = `.gi-tabs{display:flex;gap:8px;overflow-x:auto;padding:2px 0 8px;margin:10px 0 0}.gi-tabs button{flex:0 0 auto;min-height:44px}.gi-tabs button[aria-pressed=true]{background:#4de3be;color:#062333;border-color:transparent}
.gi-card{border:1px solid #ffffff24;border-radius:16px;padding:14px;margin:10px 0;display:grid;gap:6px}.gi-card.is-known{border-color:#4de3be}
.gi-en{font-size:21px;font-weight:800;line-height:1.25;overflow-wrap:anywhere}.gi-son{font-size:19px;color:#4de3be;overflow-wrap:anywhere}.gi-es{opacity:.85}
.gi-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px}.gi-row button{min-height:44px}.gi-row button:last-child{grid-column:1/-1}
.gi-bar{height:10px;border-radius:99px;background:#ffffff1f;overflow:hidden;margin:10px 0 4px}.gi-bar i{display:block;height:100%;background:#4de3be}`;
export function render({ host, uid, storage = globalThis.localStorage, synth = globalThis.speechSynthesis, active = () => true }) {
  if (!host || !uid) return;
  const doc = host.ownerDocument; if (!doc.getElementById("gi-style")) { const s = doc.createElement("style"); s.id = "gi-style"; s.textContent = CSS; doc.head.append(s); }
  let level = 0; const mine = known(storage, uid), live = () => active() && host.isConnected;
  const bar = el("div", "gi-bar"), fill = el("i"), count = el("p", "muted"), tabs = el("div", "gi-tabs"), list = el("div"), status = el("p", "muted");
  bar.append(fill); status.setAttribute("role", "status"); tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "Temas");
  const say = (text, rate) => {
    if (!synth || typeof SpeechSynthesisUtterance !== "function") { status.textContent = "Este navegador no puede hablar. Lee la línea verde en voz alta: suena así."; return; }
    const voice = pickVoice(synth.getVoices());
    try { synth.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = voice?.lang || "en-US"; if (voice) u.voice = voice; u.rate = rate; u.onerror = e => { if (live() && !/interrupted|canceled/.test(e?.error || "")) status.textContent = "No se pudo oír la voz. Sube el volumen o revisa la voz en inglés del teléfono."; }; synth.speak(u); status.textContent = "Escucha y repite en voz alta."; }
    catch { status.textContent = "No se pudo oír la voz en este teléfono."; }
  };
  const progress = () => { fill.style.width = Math.round(100 * mine.size / TOTAL) + "%"; count.textContent = `Ya sabes ${mine.size} de ${TOTAL} frases`; };
  const paint = () => {
    tabs.replaceChildren(...LEVELS.map(([name], i) => { const b = el("button", "secondary", name); b.type = "button"; b.setAttribute("aria-pressed", String(i === level)); b.onclick = () => { level = i; status.textContent = ""; paint(); }; return b; }));
    list.replaceChildren(...LEVELS[level][1].map(([en, son, es]) => {
      const card = el("article", "gi-card"), a = el("p", "gi-en", en), row = el("div", "gi-row"), play = el("button", "primary", "▶ Escuchar"), slow = el("button", "secondary", "🐢 Despacio"), ok = el("button", "secondary");
      a.lang = "en"; for (const x of [a]) x.style.margin = "0";
      const son1 = el("p", "gi-son", "Suena: " + son), es1 = el("p", "gi-es", es); son1.style.margin = es1.style.margin = "0";
      const mark = () => { const k = mine.has(en); card.classList.toggle("is-known", k); ok.textContent = k ? "✅ Ya la sé" : "Marcar: ya la sé"; ok.setAttribute("aria-pressed", String(k)); };
      for (const b of [play, slow, ok]) b.type = "button"; play.setAttribute("aria-label", "Escuchar: " + en); slow.setAttribute("aria-label", "Escuchar despacio: " + en);
      play.onclick = () => say(en, .95); slow.onclick = () => say(en, .6);
      ok.onclick = () => { mine.has(en) ? mine.delete(en) : mine.add(en); if (!save(storage, uid, mine)) status.textContent = "No se pudo guardar tu progreso en este teléfono."; mark(); progress(); };
      row.append(play, slow, ok); card.append(a, son1, es1, row); mark(); return card;
    }));
  };
  host.replaceChildren(el("h2", null, "🗣️ Inglés por sonidos"), el("p", null, "Aprende como un niño: escucha la frase, léela como suena y repítela. Sin gramática."), bar, count, tabs, status, list,
    el("p", "muted", "«Suena» es una ayuda aproximada en español; la voz del teléfono manda. Tu progreso se guarda solo en este dispositivo."));
  try { synth?.getVoices(); } catch {}
  progress(); paint();
}
