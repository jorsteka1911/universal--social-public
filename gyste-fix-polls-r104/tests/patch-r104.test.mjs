// Pruebas estáticas del parche gyste-polls-r104.patch (sobre el
// resultado de aplicar r102). Comprueban el TEXTO del parche: que el
// cliente deja de leer los votos de todos, que publica con el RPC
// atómico, que trae la recuperación y que no queda la vía antigua de
// "historia publicada pero encuesta perdida". La cadena de aplicación
// (r98 -> r99 -> r102 -> r104, git apply --check y byte a byte) se
// verificó aparte y se cita en INSTRUCCIONES_CHATGPT.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const patch = readFileSync(new URL("../gyste-polls-r104.patch", import.meta.url), "utf8");
const added = patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).join("\n");
const removed = patch.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---")).join("\n");

test("el parche tiene 4 hunks y cambia la meta a r104", () => {
  assert.equal((patch.match(/^@@ /gm) || []).length, 4);
  assert.ok(added.includes('content="2026-12-09-polls-r104"'));
  assert.ok(removed.includes('content="2026-12-09-features-r102"'));
});

test("el cliente deja de leer los votos de todo el mundo", () => {
  assert.ok(removed.includes('select("option_index,user_id")'), "debe desaparecer la lectura con user_id");
  assert.ok(added.includes('db.from("gyste_story_poll_counts")'), "los conteos salen de la vista agregada");
  assert.ok(added.includes('db.from("gyste_story_poll_votes").select("option_index")'), "solo se lee el voto propio");
});

test("la publicación con encuesta usa el RPC atómico (ya no createPoll tras el insert)", () => {
  assert.ok(added.includes('db.rpc("gyste_publish_story_with_poll"'));
  assert.ok(!added.includes("createPoll(db"), "el onsubmit ya no crea la encuesta por separado");
  assert.ok(removed.includes("La encuesta no se pudo crear."), "desaparece el flujo que perdía la encuesta");
});

test("recuperación tras un corte: registro pendiente + reintento con el mismo id", () => {
  assert.ok(added.includes("gysteRecoverPendingPoll104"));
  assert.ok(added.includes("gyste-pending-story104:"));
  assert.ok(added.includes("PGRST202"), "si el RPC no existe, aviso de encuestas no disponibles (bloqueo aprobado)");
  assert.ok(added.includes("No se pudo confirmar la publicación."));
});

test("el módulo importado pasa a la v02 en los dos sitios de import", () => {
  assert.equal((added.match(/import\("\/gyste-story-polls-v02\.mjs"\)/g) || []).length, 2);
  assert.ok(!added.includes('import("/gyste-story-polls-v01.mjs")'));
});

test("sin encuesta, el insert de historia de siempre queda intacto en la rama else", () => {
  assert.ok(added.includes("+ }else{"));
  assert.ok(added.includes('const {error}=await db.from("gyste_stories").insert({id,user_id:uid,content,audience,media_path:path,media_type:file?.type||null});if(error)throw error;committed=true;'));
});
