// Pruebas del sistema de SUSTITUCIÓN REVERSIBLE (módulo v02) —
// node --test. Reglas de Jorge verificadas aquí:
//   · 1 real activo incorporado  -> 1 personaje personal desactivado.
//   · Si los reales activos bajan -> se REINCORPORA un personaje
//     previamente desactivado (operación simétrica, nunca un borrado).
//   · El personaje, sus publicaciones y sus fotos NUNCA se eliminan
//     por este mecanismo: el plan solo contiene cambios de estado.
//   · Las 12 cuentas temáticas oficiales permanecen siempre activas.
//   · Estadísticas reales y virtuales siempre separadas.
//   · La salvaguarda de la v01 sigue mandando: una sola fila no demo
//     en la entrada y todo el cálculo aborta.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  planSustitucion,
  aplicarPlan,
  planSustitucionDesdeCuentas,
  contarRealesActivos,
  esUsuarioRealActivo,
  verificarInvariantesPlan,
  CODIGO_SALVAGUARDA,
} from '../modulos/gyste-semilla-sustitucion-v02.mjs';
import { estadisticasSeparadas } from '../modulos/gyste-semilla-panel-v01.mjs';

// ------------------------------------------------------------- fixtures

const AHORA = '2026-12-09T20:00:00Z';

// 100 perfiles demo: 12 oficiales + 88 personales. La actividad crece
// con el índice: el personal 0 es el menos activo y el 87 el más vivo.
function fixturesDemo() {
  const perfiles = [];
  for (let i = 0; i < 12; i++) {
    perfiles.push({
      id: `oficial-${i}`, is_demo: true, tipo: 'oficial', activo: true,
      actividad: 1000 + i, ultima_actividad: '2026-12-09T10:00:00Z',
    });
  }
  for (let i = 0; i < 88; i++) {
    perfiles.push({
      id: `personal-${i}`, is_demo: true, tipo: 'personal', activo: true,
      actividad: i, ultima_actividad: '2026-12-08T10:00:00Z',
    });
  }
  return perfiles;
}

const personalesActivos = (perfiles) =>
  perfiles.filter((p) => p.tipo === 'personal' && p.activo).length;
const oficialesActivos = (perfiles) =>
  perfiles.filter((p) => p.tipo === 'oficial' && p.activo).length;

// ------------------------------------------------- definición de activo

test('contarRealesActivos: solo cuentan reales con actividad en 30 días', () => {
  const cuentas = [
    { id: 'r1', is_demo: false, ultima_actividad: '2026-12-09T10:00:00Z' }, // activo hoy
    { id: 'r2', is_demo: false, ultima_actividad: '2026-11-20T10:00:00Z' }, // hace 19 días
    { id: 'r3', is_demo: false, ultima_actividad: '2026-10-01T10:00:00Z' }, // hace 69 días: NO
    { id: 'r4', is_demo: false, creado_en: '2026-12-09T09:00:00Z' },        // recién registrado: SÍ
    { id: 'r5', is_demo: false },                                            // sin marcas: NO
    { id: 'd1', is_demo: true, ultima_actividad: '2026-12-09T10:00:00Z' },  // demo: NUNCA
    { id: 'd2', is_demo: true, creado_en: '2026-12-09T09:00:00Z' },         // demo: NUNCA
  ];
  assert.equal(contarRealesActivos(cuentas, AHORA), 3);
  assert.equal(esUsuarioRealActivo(cuentas[0], AHORA), true);
  assert.equal(esUsuarioRealActivo(cuentas[5], AHORA), false);
});

// ------------------------------------------------------------ la subida

test('subida 0→1→25→100: desactivaciones exactas, oficiales intactos', () => {
  let perfiles = fixturesDemo();
  // 0 reales: nadie se mueve.
  let plan = planSustitucion({ realesActivos: 0, perfiles });
  assert.equal(plan.desactivar.length, 0);
  assert.equal(plan.personalesActivosDespues, 88);
  // 1 real: se desactiva exactamente el personal menos activo.
  plan = planSustitucion({ realesActivos: 1, perfiles });
  assert.deepEqual(plan.desactivar, ['personal-0']);
  perfiles = aplicarPlan(perfiles, plan);
  assert.equal(personalesActivos(perfiles), 87);
  // 25 reales: 24 más (los siguientes menos activos).
  plan = planSustitucion({ realesActivos: 25, perfiles });
  assert.equal(plan.desactivar.length, 24);
  assert.equal(plan.desactivar[0], 'personal-1');
  assert.equal(plan.desactivar.at(-1), 'personal-24');
  perfiles = aplicarPlan(perfiles, plan);
  assert.equal(personalesActivos(perfiles), 63);
  // 100 reales: se desactivan los 63 que quedaban; personales a 0.
  plan = planSustitucion({ realesActivos: 100, perfiles });
  assert.equal(plan.desactivar.length, 63);
  perfiles = aplicarPlan(perfiles, plan);
  assert.equal(personalesActivos(perfiles), 0);
  // Las 12 oficiales, activas en todo el recorrido.
  assert.equal(oficialesActivos(perfiles), 12);
  assert.equal(perfiles.length, 100);
});

// ------------------------------------------------------------ la bajada

test('bajada 100→40: se reincorporan los mismos que salieron, en el orden documentado', () => {
  let perfiles = fixturesDemo();
  // Subida completa en un solo plan: salen los 88, de menos a más activo.
  const planSubida = planSustitucion({ realesActivos: 100, perfiles });
  assert.equal(planSubida.desactivar.length, 88);
  assert.equal(planSubida.desactivar[0], 'personal-0');
  assert.equal(planSubida.desactivar.at(-1), 'personal-87');
  perfiles = aplicarPlan(perfiles, planSubida);
  const idsQueSalieron = new Set(planSubida.desactivar);
  // Bajada a 40 reales: objetivo 48 activos -> vuelven 48.
  const planBajada = planSustitucion({ realesActivos: 40, perfiles });
  assert.equal(planBajada.reactivar.length, 48);
  assert.equal(planBajada.desactivar.length, 0);
  // Orden de reincorporación documentado: los MÁS activos primero
  // (inverso al de salida): vuelve primero personal-87.
  assert.equal(planBajada.reactivar[0], 'personal-87');
  assert.equal(planBajada.reactivar.at(-1), 'personal-40');
  // Y son exactamente un subconjunto de los que salieron: nadie nuevo,
  // nadie inventado.
  assert.ok(planBajada.reactivar.every((id) => idsQueSalieron.has(id)));
  perfiles = aplicarPlan(perfiles, planBajada);
  assert.equal(personalesActivos(perfiles), 48);
  assert.equal(oficialesActivos(perfiles), 12);
  // Bajada total a 0 reales: vuelven todos; el estado final es el inicial.
  const planCero = planSustitucion({ realesActivos: 0, perfiles });
  assert.equal(planCero.reactivar.length, 40);
  perfiles = aplicarPlan(perfiles, planCero);
  assert.equal(personalesActivos(perfiles), 88);
  assert.deepEqual(
    perfiles.map((p) => [p.id, p.activo]),
    fixturesDemo().map((p) => [p.id, p.activo]),
  );
});

// ---------------------------------------------- nunca borrado, nunca más

test('el plan solo contiene cambios de estado de perfiles personales demo', () => {
  const perfiles = fixturesDemo();
  const plan = planSustitucion({ realesActivos: 30, perfiles });
  // Las únicas claves operativas del plan son desactivar/reactivar.
  assert.deepEqual(
    Object.keys(plan).filter((k) => Array.isArray(plan[k])),
    ['desactivar', 'reactivar'],
  );
  const v = verificarInvariantesPlan(plan, perfiles);
  assert.equal(v.ok, true, v.motivos.join('; '));
  // Tras aplicar: mismos 100 perfiles, mismos campos; solo cambió `activo`.
  const despues = aplicarPlan(perfiles, plan);
  assert.equal(despues.length, 100);
  for (let i = 0; i < 100; i++) {
    const { activo: _a, ...restoAntes } = perfiles[i];
    const { activo: _b, ...restoDespues } = despues[i];
    assert.deepEqual(restoDespues, restoAntes);
  }
  // Un plan manipulado (oficial dentro, o clave de borrado) no pasa.
  const malo = { desactivar: ['oficial-3'], reactivar: [] };
  assert.equal(verificarInvariantesPlan(malo, perfiles).ok, false);
  const peor = { desactivar: [], reactivar: [], borrar: ['personal-1'] };
  assert.equal(verificarInvariantesPlan(peor, perfiles).ok, false);
});

// ------------------------------------------------------- salvaguardas

test('salvaguarda: una fila no demo en la entrada aborta todo el cálculo', () => {
  const perfiles = fixturesDemo();
  perfiles.push({ id: 'real-1', is_demo: false, tipo: 'personal', activo: true });
  assert.throws(
    () => planSustitucion({ realesActivos: 10, perfiles }),
    (e) => e.code === CODIGO_SALVAGUARDA,
  );
  // Y aplicarPlan se niega a tocar una cuenta oficial aunque el plan lo pida.
  const demo = fixturesDemo();
  assert.throws(
    () => aplicarPlan(demo, { desactivar: ['oficial-0'], reactivar: [] }),
    (e) => e.code === CODIGO_SALVAGUARDA,
  );
});

// -------------------------------------------------------- idempotencia

test('idempotencia: aplicar dos veces el mismo conteo, la segunda no cambia nada', () => {
  let perfiles = fixturesDemo();
  const plan1 = planSustitucionDesdeCuentas({
    cuentasReales: [
      { id: 'r1', is_demo: false, ultima_actividad: '2026-12-09T08:00:00Z' },
      { id: 'r2', is_demo: false, ultima_actividad: '2026-12-05T08:00:00Z' },
      { id: 'r3', is_demo: false, ultima_actividad: '2026-09-01T08:00:00Z' }, // inactivo: no cuenta
    ],
    perfilesDemo: perfiles,
    ahora: AHORA,
  });
  assert.equal(plan1.realesActivos, 2);
  assert.equal(plan1.plan.desactivar.length, 2);
  perfiles = aplicarPlan(perfiles, plan1.plan);
  const plan2 = planSustitucion({ realesActivos: 2, perfiles });
  assert.equal(plan2.desactivar.length, 0);
  assert.equal(plan2.reactivar.length, 0);
});

// ------------------------------------------------- estadísticas separadas

test('estadísticas reales y virtuales separadas antes y después de sustituir', () => {
  let perfiles = fixturesDemo().map((p) => ({
    id: p.id, is_demo: true, tipo: p.tipo, activo: p.activo,
  }));
  // Tres usuarios reales conviviendo con la semilla.
  perfiles.push(
    { id: 'real-1', is_demo: false, activo: true },
    { id: 'real-2', is_demo: false, activo: true },
    { id: 'real-3', is_demo: false, activo: true },
  );
  const publicaciones = [
    { id: 'pub-d1', author_id: 'personal-1', is_demo: true },
    { id: 'pub-d2', author_id: 'oficial-2', is_demo: true },
    { id: 'pub-r1', author_id: 'real-1', is_demo: false },
  ];
  let stats = estadisticasSeparadas({ perfiles, publicaciones });
  assert.equal(stats.reales.usuarios, 3);
  assert.equal(stats.demo.usuarios, 100);
  assert.equal(stats.demo.usuariosActivos, 100);
  assert.equal(stats.reales.publicaciones, 1);
  assert.equal(stats.demo.publicaciones, 2);
  // Sustitución con 25 reales activos: 63 personales activos.
  const soloDemo = perfiles.filter((p) => p.is_demo);
  const plan = planSustitucion({ realesActivos: 25, perfiles: soloDemo });
  const demoDespues = aplicarPlan(soloDemo, plan);
  const mezclados = [...demoDespues, ...perfiles.filter((p) => !p.is_demo)];
  stats = estadisticasSeparadas({ perfiles: mezclados, publicaciones });
  // Las cifras reales NO se mueven; las demo reflejan el nuevo estado.
  assert.equal(stats.reales.usuarios, 3);
  assert.equal(stats.reales.publicaciones, 1);
  assert.equal(stats.demo.usuarios, 100);
  assert.equal(stats.demo.usuariosActivos, 63 + 12);
  // Las publicaciones de los personajes desactivados SIGUEN contando:
  // la sustitución no borra contenido.
  assert.equal(stats.demo.publicaciones, 2);
});
