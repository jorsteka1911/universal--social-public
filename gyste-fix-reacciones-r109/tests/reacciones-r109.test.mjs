// Pruebas del paquete r109 «Quiénes reaccionaron».
//
// ALCANCE HONESTO: estas pruebas se ejecutan con `node --test` sobre el
// MÓDULO PURO de este paquete y sobre el TEXTO de los parches (marcadores).
// No ejecutan código del repositorio GYSTE ni prueban el servidor: el
// comportamiento en vivo (RLS, conteos reales, dos cuentas) lo verifica
// ChatGPT con PROTOCOLO_EN_VIVO.md. Etiqueta: ESTÁTICAS / SIMULADAS.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  countReactionsByPost,
  reactorsButtonLabel,
  buildReactorRows,
} from "../gyste-reactores-v01.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..");

// Copia exacta de REACTION_TYPES en producción r99 (index.html línea 612).
const REACTION_TYPES = [
  ["like", "👍", "Me gusta"],
  ["love", "❤️", "Me encanta"],
  ["laugh", "😂", "Me divierte"],
  ["sad", "😢", "Me entristece"],
  ["wow", "😮", "Me sorprende"],
  ["dislike", "👎", "No me gusta"],
  ["fire", "🔥", "Genial"],
  ["star", "⭐", "Estrella"],
];
// Copia exacta de PHOTO_REACTION_TYPES en producción r99 (línea 2527).
const PHOTO_REACTION_TYPES = [
  ["like", "👍", "Me gusta"],
  ["love", "❤️", "Me encanta"],
  ["haha", "😂", "Me divierte"],
  ["sad", "😢", "Me entristece"],
  ["wow", "😮", "Me sorprende"],
  ["dislike", "👎", "No me gusta"],
  ["care", "🤗", "Me importa"],
  ["angry", "😠", "Me enfada"],
];

const PROFILES = [
  { user_id: "u-ana", display_name: "Ana", avatar_url: "https://x/ana.png" },
  { user_id: "u-brais", display_name: "Brais", avatar_url: null },
  { user_id: "u-cora", display_name: "Cora", avatar_url: "https://x/cora.png" },
];

// ---------------------------------------------------------------- conteos
test("countReactionsByPost: cuenta por publicación y rellena ceros", () => {
  const rows = [
    { post_id: "p1" }, { post_id: "p1" }, { post_id: "p2" },
  ];
  const counts = countReactionsByPost(rows, ["p1", "p2", "p3"]);
  assert.equal(counts.get("p1"), 2);
  assert.equal(counts.get("p2"), 1);
  assert.equal(counts.get("p3"), 0);
});

test("countReactionsByPost: sin lista de ids cuenta todo lo válido", () => {
  const counts = countReactionsByPost([
    { post_id: "p9" }, { post_id: "p9" }, { post_id: 7 }, {}, null,
  ]);
  assert.equal(counts.get("p9"), 2);
  assert.equal(counts.size, 1);
});

test("countReactionsByPost: con lista, ignora posts ajenos a la página", () => {
  const counts = countReactionsByPost(
    [{ post_id: "fuera" }, { post_id: "dentro" }],
    ["dentro"]
  );
  assert.equal(counts.has("fuera"), false);
  assert.equal(counts.get("dentro"), 1);
});

test("countReactionsByPost: entrada vacía o nula no rompe", () => {
  assert.equal(countReactionsByPost([], ["p1"]).get("p1"), 0);
  assert.equal(countReactionsByPost(null).size, 0);
});

// ---------------------------------------------------------------- etiqueta
test("reactorsButtonLabel: con total válido muestra corazón y número", () => {
  assert.equal(reactorsButtonLabel(0), "❤️ Ver reacciones · 0");
  assert.equal(reactorsButtonLabel(7), "❤️ Ver reacciones · 7");
});

test("reactorsButtonLabel: total desconocido -> sin número (como hoy con null)", () => {
  assert.equal(reactorsButtonLabel(null), "❤️ Ver reacciones");
  assert.equal(reactorsButtonLabel(undefined), "❤️ Ver reacciones");
  assert.equal(reactorsButtonLabel(NaN), "❤️ Ver reacciones");
  assert.equal(reactorsButtonLabel(-1), "❤️ Ver reacciones");
  assert.equal(reactorsButtonLabel(1.5), "❤️ Ver reacciones");
});

// ---------------------------------------------------------------- filas
test("buildReactorRows: mapea tipo a emoji y etiqueta, con avatar y nombre", () => {
  const view = buildReactorRows(
    [{ user_id: "u-ana", reaction_type: "love" }],
    PROFILES,
    { myId: "u-yo", reactionTypes: REACTION_TYPES }
  );
  assert.deepEqual(view, [
    { user_id: "u-ana", name: "Ana", avatar_url: "https://x/ana.png",
      type: "love", emoji: "❤️", label: "Me encanta", mine: false },
  ]);
});

test("buildReactorRows: mi reacción va primera y marcada como mía", () => {
  const view = buildReactorRows(
    [
      { user_id: "u-ana", reaction_type: "like" },
      { user_id: "u-yo", reaction_type: "fire" },
      { user_id: "u-brais", reaction_type: "wow" },
    ],
    [...PROFILES, { user_id: "u-yo", display_name: "Yo", avatar_url: null }],
    { myId: "u-yo", reactionTypes: REACTION_TYPES }
  );
  assert.equal(view[0].user_id, "u-yo");
  assert.equal(view[0].mine, true);
  assert.deepEqual(view.slice(1).map((v) => v.name), ["Ana", "Brais"]);
});

test("buildReactorRows: filtra a quien yo bloqueé, pero nunca a mí", () => {
  const view = buildReactorRows(
    [
      { user_id: "u-cora", reaction_type: "like" },
      { user_id: "u-yo", reaction_type: "like" },
    ],
    PROFILES,
    { myId: "u-yo", blockedIds: new Set(["u-cora", "u-yo"]), reactionTypes: REACTION_TYPES }
  );
  assert.deepEqual(view.map((v) => v.user_id), ["u-yo"]);
});

test("buildReactorRows: acepta blockedIds como array", () => {
  const view = buildReactorRows(
    [{ user_id: "u-cora", reaction_type: "like" }],
    PROFILES,
    { myId: "u-yo", blockedIds: ["u-cora"], reactionTypes: REACTION_TYPES }
  );
  assert.equal(view.length, 0);
});

test("buildReactorRows: deduplica por usuario (gana la primera fila)", () => {
  const view = buildReactorRows(
    [
      { user_id: "u-ana", reaction_type: "sad" },
      { user_id: "u-ana", reaction_type: "love" },
    ],
    PROFILES,
    { myId: "u-yo", reactionTypes: REACTION_TYPES }
  );
  assert.equal(view.length, 1);
  assert.equal(view[0].type, "sad");
});

test("buildReactorRows: tipo desconocido cae al primer tipo (criterio actual)", () => {
  const view = buildReactorRows(
    [{ user_id: "u-ana", reaction_type: "inventado" }],
    PROFILES,
    { myId: "u-yo", reactionTypes: REACTION_TYPES }
  );
  assert.equal(view[0].type, "like");
  assert.equal(view[0].label, "Me gusta");
});

test("buildReactorRows: sin perfil -> nombre y avatar null (la vista pinta «Miembro de Gyste»)", () => {
  const view = buildReactorRows(
    [{ user_id: "u-fantasma", reaction_type: "wow" }],
    PROFILES,
    { myId: "u-yo", reactionTypes: REACTION_TYPES }
  );
  assert.equal(view[0].name, null);
  assert.equal(view[0].avatar_url, null);
});

test("buildReactorRows: funciona con los tipos de foto (haha/care/angry)", () => {
  const view = buildReactorRows(
    [{ user_id: "u-brais", reaction_type: "care" }],
    PROFILES,
    { myId: "u-yo", reactionTypes: PHOTO_REACTION_TYPES }
  );
  assert.equal(view[0].emoji, "🤗");
  assert.equal(view[0].label, "Me importa");
});

test("buildReactorRows: filas malformadas se ignoran", () => {
  const view = buildReactorRows(
    [null, {}, { reaction_type: "like" }, { user_id: "u-ana", reaction_type: "like" }],
    PROFILES,
    { myId: "u-yo", reactionTypes: REACTION_TYPES }
  );
  assert.deepEqual(view.map((v) => v.user_id), ["u-ana"]);
});

// ------------------------------------------- recorrido simulado (SIMULADO)
// Modelo del recorrido del protocolo en vivo, solo con la lógica pura:
// A publica; B reacciona «love»; C reacciona «laugh»; A ha bloqueado a C.
test("SIMULADO: recorrido A/B/C con bloqueo — el panel de A muestra a B y se excluye a C", () => {
  const rows = [
    { post_id: "post-1", user_id: "u-brais", reaction_type: "love" },
    { post_id: "post-1", user_id: "u-cora", reaction_type: "laugh" },
  ];
  // El contador cuenta filas de la tabla (incluye la de C): diferencia
  // documentada entre contador y panel cuando hay bloqueos.
  assert.equal(countReactionsByPost(rows, ["post-1"]).get("post-1"), 2);
  const view = buildReactorRows(rows, PROFILES, {
    myId: "u-ana",
    blockedIds: new Set(["u-cora"]),
    reactionTypes: REACTION_TYPES,
  });
  assert.deepEqual(view.map((v) => v.user_id), ["u-brais"]);
  assert.equal(view[0].label, "Me encanta");
  // B retira su reacción: la tabla queda con la fila de C; el panel de A
  // queda vacío -> la vista pinta «Todavía no hay reacciones visibles.»
  const after = buildReactorRows(rows.slice(1), PROFILES, {
    myId: "u-ana",
    blockedIds: new Set(["u-cora"]),
    reactionTypes: REACTION_TYPES,
  });
  assert.equal(after.length, 0);
});

// ---------------------------------------------------------------- parches
const patchMain = readFileSync(join(pkg, "gyste-reacciones-r109.patch"), "utf8");
const patchFotos = readFileSync(join(pkg, "gyste-reacciones-fotos-r109.patch"), "utf8");
const addedLines = (patch) =>
  patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));

test("parche principal: parte de la base r99 (blob 812ad64) y sube la meta a r109", () => {
  assert.match(patchMain, /index 812ad64\.\./);
  assert.ok(patchMain.includes('content="2026-12-09-reacciones-r109"'));
});

test("parche principal: introduce módulo, totales reales y filas sin created_at", () => {
  for (const marker of [
    'import("/gyste-reactores-v01.mjs")',
    "loadReactionTotals",
    "loadReactionRows",
    "reactorsButtonLabel",
    "buildReactorRows",
    "reactor-row",
  ]) assert.ok(patchMain.includes(marker), "falta marcador: " + marker);
  // Ninguna línea AÑADIDA puede depender de reactions.created_at.
  for (const line of addedLines(patchMain))
    assert.ok(!line.includes('order("created_at"'), "línea añadida con created_at: " + line);
});

test("parche principal: no toca la escritura de reacciones (react/quitar intactos)", () => {
  for (const line of addedLines(patchMain)) {
    assert.ok(!line.includes('from("reactions").insert'), "insert tocado");
    assert.ok(!line.includes('from("reactions").update'), "update tocado");
    assert.ok(!line.includes('from("reactions").delete'), "delete tocado");
  }
});

test("parche de fotos: reutiliza el módulo y da clase reactors-list a los nombres", () => {
  assert.match(patchFotos, /index 812ad64\.\./);
  assert.ok(patchFotos.includes('data-photo-names class="reactors-list"'));
  assert.ok(patchFotos.includes("buildReactorRows"));
  assert.ok(patchFotos.includes("PHOTO_REACTION_TYPES"));
  // Sin hunk de meta: la meta la pone el parche principal (orden de apilado).
  assert.ok(!patchFotos.includes("gyste-build"));
});
