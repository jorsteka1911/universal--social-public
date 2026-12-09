// Prueba estática del parche r102 (encuestas en historias, 12 temas y
// bienvenida), sobre la base r98. No ejecuta el código de GYSTE: solo
// lee el texto del parche y de los archivos del paquete y comprueba que
// contienen exactamente los cambios esperados, que no duplican el
// ranking «Para ti» ni el desplegable de reacciones (ya existen en
// producción con implementación propia) y que no tocan Reels ni
// llamadas (r99/r100).
// Uso: node --test tests/features-r102.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = dirname(fileURLToPath(import.meta.url));
const pkg = join(dir, "..");
const patch = readFileSync(join(pkg, "gyste-features-r102.patch"), "utf8");
const added = patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).join("\n");

test("el parche actualiza la meta a r102 desde r98", () => {
  assert.ok(patch.includes("+<meta name=\"gyste-build\" content=\"2026-12-09-features-r102\">"));
  assert.ok(patch.includes("-<meta name=\"gyste-build\" content=\"2026-12-09-reel-seek-r98\">"));
});

test("encuestas: el formulario de historia gana los campos de encuesta", () => {
  assert.ok(added.includes('id="story-poll-question"'));
  for (const i of [0, 1, 2, 3]) assert.ok(added.includes(`id="story-poll-opt-${i}"`), `falta la opción ${i}`);
});

test("encuestas: cada tarjeta de historia gana el hueco data-poll-slot con su id", () => {
  assert.ok(added.includes('<div data-poll-slot="${esc(s.id)}"></div>'));
});

test("encuestas: el cargador consulta las tablas reales del SQL y el módulo", () => {
  assert.ok(added.includes('db.from("gyste_story_polls")'));
  assert.ok(added.includes('db.from("gyste_story_poll_votes")'));
  assert.ok(added.includes('import("/gyste-story-polls-v01.mjs")'));
  assert.ok(added.includes("polls102.pollHTML("));
  assert.ok(added.includes("polls102.votePoll(db,{pollId:poll102.id"));
});

test("encuestas: se valida con el módulo antes de crear y se crea con el id de la historia", () => {
  assert.ok(added.includes("pollMod102.validatePoll({question:pollQ102,options:pollOpts102})"));
  assert.ok(added.includes("pollMod102.createPoll(db,{storyId:id,"));
  assert.ok(
    patch.indexOf("validatePoll") < patch.indexOf("createPoll"),
    "la validación debe aparecer antes que la creación en el flujo del parche"
  );
});

test("encuestas: si la creación falla, la historia queda publicada y se avisa", () => {
  assert.ok(added.includes("La encuesta no se pudo crear."));
});

test("temas: el puente traduce el tema a las variables reales de la app", () => {
  assert.ok(added.includes('root.setProperty("--bg",theme.bg)'));
  assert.ok(added.includes('root.setProperty("--panel",theme.surface)'));
  assert.ok(added.includes('root.setProperty("--txt",theme.text)'));
  assert.ok(added.includes('root.setProperty("--muted",theme.muted)'));
  assert.ok(added.includes('root.setProperty("--mint",theme.accent)'));
  // Fondo por el mismo canal que applyWallpaper:
  assert.ok(added.includes('document.body.style.setProperty("--gyste-wallpaper",theme.gradient)'));
});

test("temas: convivencia con los fondos — guardar un fondo olvida el tema", () => {
  assert.ok(added.includes("applyWallpaper(current);gysteThemeClear102();draw();"));
  assert.ok(added.includes('localStorage.removeItem("gyste-theme")'));
});

test("temas: al arrancar solo se aplica si hay un tema guardado", () => {
  assert.ok(added.includes('if(!localStorage.getItem("gyste-theme"))return;'));
  assert.ok(added.includes("await gysteThemeBoot102();"));
  assert.ok(added.includes('import("/gyste-themes-v02.mjs")'));
});

test("temas: el selector se dibuja con themePickerHTML del módulo en «Personaliza tu Gyste»", () => {
  assert.ok(added.includes('id="gyste-theme-slot"'));
  assert.ok(added.includes("tm102.themePickerHTML(tm102.savedThemeId())"));
  assert.ok(added.includes("tm102.applyTheme(t102);gysteThemeApply102(t102);"));
});

test("bienvenida: solo se marca usuario nuevo cuando boot crea el perfil", () => {
  assert.ok(added.includes("p=created;gysteNewUser102=true;"));
  assert.ok(added.includes("let gysteNewUser102=false;"));
});

test("bienvenida: solo se muestra en el feed, sin post compartido, y una sola vez", () => {
  assert.ok(added.includes('if(gysteNewUser102&&tab==="feed"&&!sharedPostId){'));
  assert.ok(added.includes('"gyste-welcome-v1:"+user.id'));
  assert.ok(added.includes('import("/gyste-welcome-v01.mjs")'));
  assert.ok(added.includes('wm102.welcomeHTML({displayName:me.display_name||""})'));
  assert.ok(added.includes("[data-welcome-start]"));
});

test("el parche NO duplica el ranking «Para ti» ni el desplegable de reacciones", () => {
  assert.ok(!patch.includes("gyste-feed-ranking"));
  assert.ok(!patch.includes("gyste-reaction-picker"));
  assert.ok(!added.includes("rankFeed("));
});

test("el parche NO toca Reels (r99) ni llamadas (r100)", () => {
  assert.ok(!patch.includes("gyste-calls"));
  assert.ok(!added.includes("reel-back10"));
  assert.ok(!added.includes("mountGysteGroupCalls"));
});

test("el parche incluye el CSS de los tres módulos con las variables de la app", () => {
  assert.ok(added.includes(".gyste-poll-option.voted{border-color:var(--mint)"));
  assert.ok(added.includes(".gyste-theme-card.active{border-color:var(--txt)"));
  assert.ok(added.includes(".gyste-welcome{"));
});

test("el SQL del paquete crea las dos tablas con RLS y un voto por usuario", () => {
  const sql = readFileSync(join(pkg, "gyste-story-polls-v01.sql"), "utf8");
  assert.ok(sql.includes("create table if not exists public.gyste_story_polls"));
  assert.ok(sql.includes("create table if not exists public.gyste_story_poll_votes"));
  assert.ok(sql.includes("primary key (poll_id, user_id)"));
  assert.ok(sql.includes("alter table public.gyste_story_polls enable row level security"));
  assert.ok(sql.includes("alter table public.gyste_story_poll_votes enable row level security"));
});

test("el módulo de temas del paquete trae los 12 temas", () => {
  const themes = readFileSync(join(pkg, "gyste-themes-v02.mjs"), "utf8");
  const ids = themes.match(/\{ id: "[a-z-]+", name:/g) || [];
  assert.equal(ids.length, 12);
});

test("el parche es un diff unificado contra index.html", () => {
  assert.ok(patch.startsWith("--- a/index.html"));
  assert.ok(patch.includes("+++ b/index.html"));
  const hunks = patch.split("\n").filter((l) => l.startsWith("@@")).length;
  assert.equal(hunks, 12);
});
