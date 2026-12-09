// Pruebas del ERROR 014 (paquete gyste-fix-polls-r105).
// El cargador del r104 expandía los recuentos agregados en un
// objeto por voto (flatMap + Array.from) para que pollHTML pudiera
// usar tallyVotes: una encuesta con 100.000 votos creaba 100.000
// objetos en el teléfono. La corrección: pollHTML del módulo v03
// calcula desde los conteos (tallyCounts) y el cargador pasa las
// filas de la vista tal cual.
// Estas pruebas importan el módulo REAL (es código propio) y
// comprueban el texto del parche acumulado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validatePoll, tallyCounts, pollHTML } from "../gyste-story-polls-v03.mjs";

const patch = readFileSync(new URL("../gyste-polls-r105.patch", import.meta.url), "utf8");
const added = patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).join("\n");
const removed = patch.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---")).join("\n");

test("014 estructural: el parche elimina la expansión y pasa los conteos directos", () => {
  assert.ok(removed.includes("flatMap(c102=>Array.from({length:Number(c102.votes)||0}"),
    "desaparece la línea que expandía los conteos en objetos por voto");
  assert.ok(added.includes("counts:countRows102||[]"), "el cargador pasa las filas de la vista tal cual");
  assert.ok(!added.includes("votes:votes102"), "ya no se construye la lista expandida");
});

test("014 estructural: el cliente importa el módulo v03 en los dos sitios", () => {
  assert.equal((added.match(/import\("\/gyste-story-polls-v03\.mjs"\)/g) || []).length, 2);
  assert.ok(removed.includes('import("/gyste-story-polls-v02.mjs")'));
});

test("014 reproducción del coste antiguo: expandir 100.000 votos crea 100.000 objetos", () => {
  const countRows = [{ option_index: 0, votes: 99999 }, { option_index: 1, votes: 1 }];
  const expanded = countRows.flatMap((c) => Array.from({ length: Number(c.votes) || 0 }, () => ({ option_index: c.option_index })));
  assert.equal(expanded.length, 100000, "el camino antiguo materializaba un objeto por voto");
  assert.equal(countRows.length, 2, "el camino nuevo trabaja con las 2 filas agregadas");
});

test("014 módulo real: pollHTML calcula porcentajes desde los conteos, sin expandir", () => {
  const html = pollHTML(
    { id: "p1", question: "¿A o B?", options: ["A", "B"], counts: [{ option_index: 0, votes: 99999 }, { option_index: 1, votes: 1 }] },
    null
  );
  assert.ok(html.includes("100% (99999)"), "porcentaje y votos de la opción mayoritaria");
  assert.ok(html.includes("0% (1)"));
  assert.ok(html.includes("100000 votos"), "el total sale de los agregados");
});

test("014 módulo real: el camino de conteos y el de votos sueltos dan el mismo resultado", () => {
  const viaCounts = pollHTML({ id: "p1", question: "¿A o B?", options: ["A", "B"], counts: [{ option_index: 0, votes: 3 }, { option_index: 1, votes: 1 }] }, 1);
  const viaVotes = pollHTML({ id: "p1", question: "¿A o B?", options: ["A", "B"], votes: [{ option_index: 0 }, { option_index: 0 }, { option_index: 0 }, { option_index: 1 }] }, 1);
  assert.equal(viaCounts, viaVotes, "mismo HTML por ambas vías (sin regresión visual)");
  assert.ok(viaCounts.includes("75% (3)") && viaCounts.includes("25% (1)"));
  assert.ok(viaCounts.includes("gyste-poll-option voted"), "el voto propio se sigue marcando");
});

test("014 módulo real: tallyCounts y validatePoll no cambian respecto a la v02", () => {
  const r = tallyCounts(["A", "B", "C"], [{ option_index: 0, votes: 3 }, { option_index: 1, votes: 1 }, { option_index: 7, votes: 10 }]);
  assert.equal(r.total, 4);
  assert.deepEqual(r.options.map((o) => o.pct), [75, 25, 0]);
  assert.equal(validatePoll({ question: "¿Sí o no?", options: ["Sí", "No"] }), null);
  const src = readFileSync(new URL("../gyste-story-polls-v03.mjs", import.meta.url), "utf8");
  assert.ok(!src.includes("Array.from({length"), "el módulo v03 no contiene expansión por voto");
});
