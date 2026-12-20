// GYSTE · Invitar a GYSTE (r191). Comparte una invitación con el menú del teléfono (WhatsApp, SMS, correo…).
// Sin base de datos y sin seguimiento: el enlace no lleva datos de quien invita.
export const INVITE_URL = "https://gyste2025.vercel.app/";
export function inviteText(name) {
  const first = String(name || "").trim().split(/\s+/)[0].slice(0, 30);
  return (first ? first + " te invita a GYSTE" : "Te invito a GYSTE") +
    ": la red social para estar cerca de tu familia y tus amistades, estés donde estés. " +
    "🫂 Mi Círculo sin algoritmo, ✉ mensajes y llamadas dentro de la app, ⏳ historias y 📶 ahorro de datos. Es gratis:";
}
export function whatsappLink(text, url = INVITE_URL) { return "https://wa.me/?text=" + encodeURIComponent(text + " " + url); }
// Devuelve "shared" | "cancelled" | "copied" | "whatsapp". nav: navigator (inyectable en las pruebas).
export async function shareInvite({ nav, name, open }) {
  const text = inviteText(name), url = INVITE_URL;
  if (typeof nav?.share === "function") {
    try { await nav.share({ title: "GYSTE", text, url }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancelled"; }
  }
  try { await nav.clipboard.writeText(text + " " + url); return "copied"; } catch {}
  open?.(whatsappLink(text, url));
  return "whatsapp";
}
export function statusText(result) {
  return { shared: "¡Gracias por invitar! Cada persona que llega hace GYSTE más grande.", copied: "Invitación copiada. Pégala en WhatsApp, Telegram o un SMS.", whatsapp: "Abriendo WhatsApp con tu invitación…", cancelled: "" }[result] ?? "";
}

// r198 · Compartir una ficha de negocio. El enlace solo lleva el identificador público de la ficha publicada.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function businessUrl(id) { return UUID_RE.test(String(id || "")) ? INVITE_URL + "?negocio=" + String(id).toLowerCase() : INVITE_URL; }
export function businessText(biz, categoryLabel) {
  const name = String(biz?.name || "").trim().slice(0, 80) || "Un negocio";
  const bits = [categoryLabel, String(biz?.city || "").trim().slice(0, 60)].filter(Boolean).join(" · ");
  return "🏪 " + name + (bits ? " (" + bits + ")" : "") + ". Míralo en GYSTE, con su catálogo y chat directo:";
}
// Devuelve "shared" | "cancelled" | "copied" | "whatsapp".
export async function shareBusiness({ nav, biz, categoryLabel, open }) {
  const text = businessText(biz, categoryLabel), url = businessUrl(biz?.id);
  if (typeof nav?.share === "function") {
    try { await nav.share({ title: String(biz?.name || "GYSTE"), text, url }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancelled"; }
  }
  try { await nav.clipboard.writeText(text + " " + url); return "copied"; } catch {}
  open?.(whatsappLink(text, url));
  return "whatsapp";
}
export function businessStatusText(result) {
  return { shared: "¡Compartido! Más personas conocerán este negocio.", copied: "Enlace copiado. Pégalo en WhatsApp, redes o un SMS.", whatsapp: "Abriendo WhatsApp…", cancelled: "" }[result] ?? "";
}
