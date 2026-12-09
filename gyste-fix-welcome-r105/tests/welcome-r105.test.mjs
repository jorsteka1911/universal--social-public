// welcome-r105.test.mjs — Pruebas del paquete gyste-fix-welcome-r105.
// Ejecutar: node --test tests/welcome-r105.test.mjs
//
// Qué prueba:
//  1. La lógica de la bandera persistente, replicada expresión a
//     expresión desde el parche (simulación con un localStorage
//     falso; NO se ejecuta código de GYSTE).
//  2. El texto del módulo corregido: solo funciones verificadas.
//  3. Marcadores estáticos del parche (qué pone y qué quita).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { welcomeHTML, welcomeSteps, welcomeHighlights } from "../gyste-welcome-v01.mjs";

const patch = readFileSync(new URL("../gyste-welcome-r105.patch", import.meta.url), "utf8");
const added = patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
const removed = patch.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));

// ---------- 1. Simulación de la bandera (réplica del parche r105) ----------

function makeLS() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}
const PEND = (uid) => "gyste-welcome-pending-v1:" + uid;
const DONE = (uid) => "gyste-welcome-v1:" + uid;

// Réplica de la línea añadida al crear el perfil en boot():
function onProfileCreated(ls, uid) { try { ls.setItem(PEND(uid), "1"); } catch {} }
// Réplica de la decisión de mostrado tras renderTab() (feed, sin post compartido):
function shouldShow(ls, uid, isNewUser) {
  let wdone = false, wpend = isNewUser;
  try { wdone = !!ls.getItem(DONE(uid)); if (!wpend) wpend = !!ls.getItem(PEND(uid)); } catch {}
  return wpend && !wdone;
}
// Réplica del onclick de «Empezar a explorar»:
function onStartClick(ls, uid) { try { ls.removeItem(PEND(uid)); ls.setItem(DONE(uid), "1"); } catch {} }

test("cuenta nueva que completa la bienvenida: se muestra una vez y no vuelve", () => {
  const ls = makeLS(), uid = "u-nueva";
  onProfileCreated(ls, uid); // boot 1: boot() crea el perfil
  assert.equal(shouldShow(ls, uid, true), true, "primer arranque: se muestra");
  onStartClick(ls, uid); // pulsa «Empezar a explorar»
  assert.equal(ls.getItem(PEND(uid)), null, "la bandera se retira al completar");
  assert.equal(ls.getItem(DONE(uid)), "1", "queda marcada como completada");
  assert.equal(shouldShow(ls, uid, false), false, "segundo arranque: no se muestra");
  assert.equal(shouldShow(ls, uid, false), false, "tercer arranque: no se muestra");
});

test("cuenta nueva interrumpida antes de verla: la bienvenida reaparece al volver", () => {
  const ls = makeLS(), uid = "u-corte";
  onProfileCreated(ls, uid); // boot 1: se crea el perfil y se pone la bandera…
  // …y la conexión se pierde antes de mostrarla o completarla (sin clic).
  assert.equal(shouldShow(ls, uid, false), true, "segundo arranque (el perfil ya existe): se muestra");
  onStartClick(ls, uid);
  assert.equal(shouldShow(ls, uid, false), false, "tras completarla: no vuelve");
});

test("cuenta nueva que la ve pero cierra sin pulsar: vuelve a aparecer (con r102 desaparecía)", () => {
  const ls = makeLS(), uid = "u-cierra";
  onProfileCreated(ls, uid);
  assert.equal(shouldShow(ls, uid, true), true, "se muestra");
  // Cierra la app sin pulsar el botón: ni se retira la bandera ni se marca completada.
  assert.equal(ls.getItem(DONE(uid)), null, "mostrarla NO la marca como completada");
  assert.equal(shouldShow(ls, uid, false), true, "siguiente arranque: se muestra otra vez");
});

test("cuenta antigua sin bandera: nunca la ve", () => {
  const ls = makeLS(), uid = "u-antigua";
  assert.equal(shouldShow(ls, uid, false), false);
  assert.equal(shouldShow(ls, uid, false), false);
});

test("cuenta que ya la completó con r102 (clave de vista puesta): no la vuelve a ver", () => {
  const ls = makeLS(), uid = "u-r102";
  ls.setItem(DONE(uid), "1"); // r102 ponía esta clave al mostrarla; r105 la trata como «completada»
  assert.equal(shouldShow(ls, uid, false), false);
  assert.equal(shouldShow(ls, uid, true), false, "ni siquiera si la marca de usuario nuevo se activara");
});

test("dos cuentas en el mismo teléfono: banderas independientes", () => {
  const ls = makeLS(), a = "u-a", b = "u-b";
  onProfileCreated(ls, a); // A se registra en el teléfono compartido
  assert.equal(shouldShow(ls, b, false), false, "B (antigua) no ve la bienvenida de A");
  assert.equal(shouldShow(ls, a, true), true, "A la ve");
  onStartClick(ls, a);
  assert.equal(shouldShow(ls, a, false), false, "A no la vuelve a ver");
  onProfileCreated(ls, b); // B se registra después en el mismo teléfono
  assert.equal(shouldShow(ls, b, true), true, "B ve la suya");
  assert.equal(ls.getItem(DONE(a)), "1", "el estado de A no se toca");
  assert.equal(ls.getItem(PEND(a)), null, "la bandera de A sigue retirada");
});

test("si el módulo no carga en el primer arranque, la bandera sobrevive al siguiente", () => {
  const ls = makeLS(), uid = "u-sin-modulo";
  onProfileCreated(ls, uid);
  // El import() falla (sin conexión): no hay clic posible y nada se marca.
  assert.equal(ls.getItem(PEND(uid)), "1", "la bandera sigue puesta");
  assert.equal(ls.getItem(DONE(uid)), null, "no se marca completada");
  assert.equal(shouldShow(ls, uid, false), true, "al siguiente arranque se intenta de nuevo");
});

// ---------- 2. Texto del módulo corregido ----------

test("los destacados solo anuncian funciones verificadas (Reels, Mensajes, Historias, Tu color)", () => {
  const titles = welcomeHighlights().map((h) => h.title);
  assert.deepEqual(titles, ["Reels", "Mensajes", "Historias", "Tu color"]);
});

test("ningún texto de la bienvenida anuncia llamadas ni funciones no verificadas", () => {
  const all = JSON.stringify([welcomeSteps(), welcomeHighlights(), welcomeHTML({ displayName: "María" })]);
  assert.ok(!/llamad/i.test(all), "sin «llamadas»");
  assert.ok(!/llama por/i.test(all), "sin «llama por»");
  assert.ok(!/voz o vídeo/i.test(all), "sin «voz o vídeo»");
  assert.ok(!/notificaciones/i.test(all), "sin prometer notificaciones push");
  assert.ok(!/academia/i.test(all), "sin prometer la academia");
});

test("la bienvenida sigue saludando, con los 4 pasos y el botón, y escapa el HTML", () => {
  const html = welcomeHTML({ displayName: "María" });
  assert.ok(html.includes("¡Bienvenido a GYSTE, María!"), html);
  assert.equal(welcomeSteps().length, 4);
  for (const s of welcomeSteps()) assert.ok(html.includes(s.title), s.title);
  assert.ok(html.includes("data-welcome-start"), "botón para empezar");
  const evil = welcomeHTML({ displayName: "<script>alert(1)</script>" });
  assert.ok(!evil.includes("<script>"), evil);
  assert.ok(evil.includes("&lt;script&gt;"), evil);
});

// ---------- 3. Marcadores estáticos del parche ----------

test("el parche pone la bandera al crear el perfil y la lee en la decisión de mostrado", () => {
  const pendLines = added.filter((l) => l.includes("gyste-welcome-pending-v1:"));
  assert.equal(pendLines.length, 3, "setItem al crear, getItem al decidir, removeItem al completar");
  assert.ok(pendLines.some((l) => l.includes('setItem("gyste-welcome-pending-v1:"+user.id,"1")') && l.includes("gysteNewUser102=true")), "la bandera nace al crear el perfil");
  assert.ok(pendLines.some((l) => l.includes('getItem("gyste-welcome-pending-v1:"+user.id)')), "la decisión lee la bandera");
  assert.ok(pendLines.some((l) => l.includes('removeItem("gyste-welcome-pending-v1:"+user.id)') && l.includes("onclick")), "solo el clic la retira");
});

test("la clave de completada solo se escribe dentro del onclick, nunca al mostrar", () => {
  const doneWrites = added.filter((l) => l.includes('setItem("gyste-welcome-v1:"+user.id,"1")'));
  assert.equal(doneWrites.length, 1, "una sola escritura de la clave de completada");
  assert.ok(doneWrites[0].includes("onclick"), "esa escritura vive en el onclick del botón");
  const oldWrite = removed.filter((l) => l.includes('setItem("gyste-welcome-v1:"+user.id,"1")'));
  assert.equal(oldWrite.length, 1, "el parche elimina la escritura al mostrar de r102");
});

test("el parche retira la condición que ataba la bienvenida a la sesión de registro", () => {
  assert.ok(removed.some((l) => l.includes('if(gysteNewUser102&&tab==="feed"&&!sharedPostId)')), "condición antigua eliminada");
  assert.ok(added.some((l) => l.includes('if(tab==="feed"&&!sharedPostId)')), "condición nueva: feed + bandera");
});

test("el parche actualiza la meta a r105 y no toca encuestas, temas ni Reels", () => {
  assert.ok(added.some((l) => l.includes('content="2026-12-09-welcome-r105"')), "meta r105");
  const body = added.join("\n");
  assert.ok(!body.includes("gysteLoadStoryPolls102"), "sin tocar encuestas");
  assert.ok(!body.includes("gysteThemeApply102"), "sin tocar temas");
  assert.ok(!body.includes("reel-back10"), "sin tocar Reels");
});
