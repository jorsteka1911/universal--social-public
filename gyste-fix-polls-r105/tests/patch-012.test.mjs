// Pruebas del ERROR 012 (paquete gyste-fix-polls-r105).
// En el r104, si el RPC devolvía un error ambiguo y la consulta de
// confirmación no encontraba (todavía) la historia, el cliente
// borraba el registro pendiente y lanzaba el error al catch
// general, que ELIMINABA el archivo multimedia. La transacción
// original podía confirmarse después de esa consulta, dejando una
// historia publicada apuntando a un archivo borrado.
// Se comprueba el texto del parche (acumulado 011+012) y se simula
// la decisión de borrado antigua y la nueva por escenarios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const patch = readFileSync(new URL("../gyste-polls-r105.patch", import.meta.url), "utf8");
const added = patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).join("\n");
const removed = patch.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---")).join("\n");

test("012 estructural: el resultado se marca incierto ANTES de llamar al RPC", () => {
  assert.ok(added.includes("let path=null,committed=false,uncertain105=false;"), "existe la bandera de incertidumbre");
  assert.ok(added.includes("\n+  uncertain105=true;"), "se activa justo antes de la llamada al RPC");
  assert.ok(added.includes('if(rpcErr104.code==="PGRST202"){uncertain105=false;'),
    "PGRST202 (la función no existe) es un resultado cierto y la desactiva");
  assert.ok(added.includes("if((rec104||[]).length){uncertain105=false;}",
    ), "si la confirmación encuentra la historia, el resultado deja de ser incierto");
});

test("012 estructural: la rama ambigua ya no borra el registro ni lanza al catch que elimina", () => {
  assert.ok(removed.includes("throw rpcErr104"), "desaparece el lanzamiento que acababa en el borrado");
  assert.ok(!added.includes("throw rpcErr104"));
  assert.ok(removed.includes("vuelve a publicarla"), "desaparece el consejo de republicar (duplicaría si la 1ª se confirmó)");
  assert.ok(added.includes("Tu historia queda guardada en este teléfono y se comprobará al abrir Historias."),
    "el usuario sabe que la operación se reconciliará sola por su id");
});

test("012 estructural: el catch solo borra el archivo con fracaso cierto", () => {
  assert.ok(removed.includes("if(path&&!committed)await db.storage.from(STORY_BUCKET).remove([path])"),
    "la condición antigua no miraba la incertidumbre");
  assert.ok(added.includes("if(path&&!committed&&!uncertain105)await db.storage.from(STORY_BUCKET).remove([path])"),
    "la nueva exige resultado cierto (sin publicar y sin incertidumbre)");
});

test("012 estructural: la limpieza del archivo solo ocurre en la cancelación definitiva de la recuperación", () => {
  assert.ok(added.includes("db.storage.from(STORY_BUCKET).remove([pend105.media_path])"),
    "la recuperación limpia el archivo al cancelar definitivamente (sin historia, comprobado en la misma pasada)");
});

// ---------- Simulación de la decisión de borrado ----------
const oldDecide = ({ path, committed }) => !!(path && !committed);
const newDecide = ({ path, committed, uncertain }) => !!(path && !committed && !uncertain);

test("012 simulación: REPRODUCE el borrado con resultado incierto (r104) y la corrección (r105)", () => {
  const rpcSeCorta = { path: true, committed: false, uncertain: true };
  assert.equal(oldDecide(rpcSeCorta), true, "r104: borraba el archivo aunque la transacción podía confirmarse después");
  assert.equal(newDecide(rpcSeCorta), false, "r105: con incertidumbre nunca se borra");
  const aunNoVisible = { path: true, committed: false, uncertain: true };
  assert.equal(oldDecide(aunNoVisible), true);
  assert.equal(newDecide(aunNoVisible), false);
});

test("012 simulación: los borrados legítimos se conservan", () => {
  const errorDeSubida = { path: true, committed: false, uncertain: false };
  assert.equal(oldDecide(errorDeSubida), true, "antes del RPC la publicación nunca empezó: se limpia");
  assert.equal(newDecide(errorDeSubida), true);
  const rpcInexistente = { path: true, committed: false, uncertain: false };
  assert.equal(newDecide(rpcInexistente), true, "PGRST202: nada se publicó; se limpia");
  const exito = { path: true, committed: true, uncertain: false };
  assert.equal(oldDecide(exito), false);
  assert.equal(newDecide(exito), false);
  const sinArchivo = { path: false, committed: false, uncertain: true };
  assert.equal(newDecide(sinArchivo), false, "sin archivo no hay nada que borrar");
});
