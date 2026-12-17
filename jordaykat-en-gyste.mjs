// Fixed destination: never take it from a query parameter or API response.
const STANDALONE = "https://jordaykat-memory-lab.vercel.app/";
const STATUS = "/api/creative-status";
const start = document.querySelector("#assistant-start");
const close = document.querySelector("#assistant-close");
const status = document.querySelector("#assistant-status");
const panel = document.querySelector("#assistant-panel");
let enabled = false;

function describe(message) {
  status.textContent = message;
}
function closeAssistant() {
  panel.replaceChildren();
  close.hidden = true;
  start.disabled = !enabled;
}
start.addEventListener("click", () => {
  if (!enabled || panel.childElementCount) return;
  const frame = document.createElement("iframe");
  frame.title = "JORDAYKAT AI, servicio y cuenta independientes";
  frame.referrerPolicy = "no-referrer";
  // Scripts/forms and the assistant's own origin are needed for its separate
  // account. Never grant navigation of GYSTE, popups or unpartitioned storage.
  frame.setAttribute("sandbox", "allow-forms allow-scripts allow-same-origin");
  frame.setAttribute("allow", "camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'");
  frame.src = STANDALONE;
  panel.replaceChildren(frame);
  start.disabled = true;
  close.hidden = false;
  close.focus();
  describe("Si la ventana no carga o tu navegador no permite iniciar sesión en ella, abre JORDAYKAT por separado.");
});
close.addEventListener("click", () => {
  closeAssistant();
  start.focus();
  describe("Panel cerrado. GYSTE sigue disponible.");
});

async function checkAvailability() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(STATUS, {
      method: "GET", credentials: "omit", cache: "no-store",
      redirect: "error", referrerPolicy: "no-referrer", signal: controller.signal
    });
    if (!response.ok) throw Error("unavailable");
    const data = await response.json();
    enabled = data?.schemaVersion === 1 && data?.billingEnabled === false &&
      data?.assistantEmbed?.available === true && data?.assistantEmbed?.reason === "enabled";
    start.disabled = !enabled;
    describe(enabled
      ? "El panel está habilitado. JORDAYKAT se cargará solo si pulsas Abrir panel integrado."
      : "El panel integrado no está habilitado. Puedes abrir el asistente por separado y seguir usando GYSTE.");
  } catch {
    describe("No se pudo consultar la disponibilidad. El enlace independiente, el Estudio local y GYSTE siguen accesibles.");
  } finally {
    clearTimeout(timeout);
  }
}
void checkAvailability();
