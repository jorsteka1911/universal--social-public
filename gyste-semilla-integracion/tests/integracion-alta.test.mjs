// Pruebas de INTEGRACIÓN del alta segura (núcleo v02) — node --test.
// Integran la corrección de ChatGPT (commit 970b982: disparador
// fail-closed por app_metadata + staging gyste_private.seed_import_stage)
// con la función de ejecución de Muse (76660de).
//
// «Integración» aquí significa: el plan completo del núcleo sobre
// fixtures que imitan la semilla (100 perfiles: 12 oficiales + 88
// personales; 278 publicaciones; 24 historias) y sobre estados destino
// que imitan lo que el disparador de ChatGPT deja en gyste_profiles.
// La función Deno y el SQL siguen SIN ejecutarse en producción: eso es
// de ChatGPT. Lo que aquí se prueba es la lógica de decisión completa,
// extremo a extremo, en sus estados reales: vacío, a mitad, completo,
// y con perfiles que el preflight debe rechazar.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  correoDe,
  metadatosAlta,
  verificarPerfilAlta,
  validarPeticion,
  planificar,
  construirInforme,
} from '../funcion/nucleo-semilla-v02.mjs';

// ------------------------------------------------------------- fixtures

const uuid = (n) => `00000000-0000-5000-8000-${String(n).padStart(12, '0')}`;
const authUuid = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;

const TEMAS = ['poesia', 'psicologia', 'espiritualidad', 'misterios', 'ciencia',
  'deportes', 'humor', 'musica', 'naturaleza', 'cultura', 'ia', 'curiosidades'];
const NOMBRES = ['laura', 'nelson', 'julia', 'tomas', 'andres', 'lucas', 'sandra',
  'simon', 'dayana', 'mariana', 'lidia', 'bruno', 'zulema', 'amalia'];
const APELLIDOS = ['duany', 'hernandez', 'ferrer', 'heredia', 'aguilar', 'hidalgo',
  'carmona', 'esparza', 'gongora', 'fonseca', 'cordero', 'cuesta', 'gutierrez', 'gonzalez'];

function fixturesPerfiles() {
  const perfiles = [];
  TEMAS.forEach((tema, i) => {
    perfiles.push({
      seed_id: uuid(i + 1),
      username: `gyste.${tema}`,
      display_name: `GYSTE ${tema}`,
      tipo: 'oficial',
      avatar: `avatars-graficos/gyste_${tema}.png`,
    });
  });
  for (let i = 0; i < 88; i++) {
    const slug = `${NOMBRES[i % NOMBRES.length]}_${APELLIDOS[(i * 5 + 3) % APELLIDOS.length]}${i >= 14 ? `_${i}` : ''}`;
    perfiles.push({
      seed_id: uuid(100 + i),
      username: slug.replaceAll('_', '.'),
      display_name: slug,
      tipo: 'personal',
      avatar: `avatares/${slug}.jpg`,
    });
  }
  return perfiles;
}

function fixturesContenidos(perfiles) {
  const publicaciones = [];
  for (let i = 0; i < 278; i++) {
    publicaciones.push({
      seed_id: uuid(1000 + i),
      author_seed_id: perfiles[i % perfiles.length].seed_id,
      content: `Publicación de prueba ${i}`,
      created_at: '2026-12-03T18:22:00+00:00',
    });
  }
  const historias = [];
  for (let i = 0; i < 24; i++) {
    historias.push({
      seed_id: uuid(2000 + i),
      author_seed_id: perfiles[(i * 7) % perfiles.length].seed_id,
      texto: `Pregunta del día ${i}`,
      encuesta: { pregunta: `¿Pregunta ${i}?`, opciones: ['A', 'B'] },
      creada_hace_horas: (i % 20) + 1,
      duracion_horas: 24,
    });
  }
  return { publicaciones, historias };
}

// Estado destino tal como lo deja el disparador de ChatGPT tras un
// alta correcta de los primeros `n` perfiles: identidad Auth existente
// (UUID propio de Auth, distinto del de la semilla) y perfil creado
// con is_demo=true y el username del staging.
function estadoTrasAlta(perfiles, n) {
  const authPorCorreo = new Map();
  const perfilesDestino = new Map();
  perfiles.slice(0, n).forEach((p, i) => {
    const authId = authUuid(i + 1);
    authPorCorreo.set(correoDe(p.username), authId);
    perfilesDestino.set(authId, {
      user_id: authId, is_demo: true, avatar_url: null, username: p.username,
    });
  });
  return { authPorCorreo, perfilesDestino };
}

const contar = (acciones, tipo, decision) =>
  acciones.filter((a) => a.tipo === tipo && a.decision === decision).length;

// ---------------------------------------------------- la regla del alta

test('correo y app_metadata cumplen la regla exacta del disparador de ChatGPT', () => {
  const p = { seed_id: uuid(100), username: 'Laura.Duany' };
  // El disparador exige lower(email) = lower(username) || '@demo.gyste.local'
  assert.equal(correoDe(p.username), 'laura.duany@demo.gyste.local');
  // Y la atribución: app_metadata con gyste_seed como texto y el
  // seed_id como texto (el disparador compara seed_id::text contra él).
  assert.deepEqual(metadatosAlta(p), {
    app_metadata: { gyste_seed: 'true', gyste_seed_id: String(p.seed_id) },
  });
});

test('verificarPerfilAlta: el preflight de ChatGPT, caso a caso', () => {
  const bueno = { user_id: authUuid(1), is_demo: true, avatar_url: null, username: 'laura.duany' };
  assert.deepEqual(verificarPerfilAlta({ destino: bueno, usernameEsperado: 'laura.duany' }), { ok: true });
  assert.equal(verificarPerfilAlta({ destino: null, usernameEsperado: 'laura.duany' }).ok, false);
  assert.equal(verificarPerfilAlta({ destino: { ...bueno, is_demo: false }, usernameEsperado: 'laura.duany' }).ok, false);
  assert.equal(verificarPerfilAlta({ destino: { ...bueno, username: 'otro.nombre' }, usernameEsperado: 'laura.duany' }).ok, false);
});

// ------------------------------------------------- simulacro completo

test('simulacro del alta completa: cero escrituras y plan íntegro con app_metadata', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  const { acciones, avisos } = planificar({
    perfiles, publicaciones, historias, ejecutar: false, fase: 'todo',
  });
  const informe = construirInforme({ acciones, avisos, ejecutar: false, fase: 'todo' });
  assert.equal(informe.escrituras_decididas, 0);
  assert.equal(contar(acciones, 'identidad', 'crear'), 100);
  assert.equal(contar(acciones, 'perfil', 'pendiente_disparador'), 100);
  // Cada creación lleva la app_metadata exacta del disparador.
  for (const a of acciones.filter((x) => x.tipo === 'identidad')) {
    assert.equal(a.app_metadata.gyste_seed, 'true');
    assert.equal(a.app_metadata.gyste_seed_id, String(a.seed_id));
    assert.equal(a.correo, correoDe(a.username));
  }
  // En simulacro, los contenidos quedan decididos pero sin escribir.
  assert.equal(contar(acciones, 'publicacion', 'publicar'), 278);
  assert.equal(contar(acciones, 'historia', 'publicar'), 24);
  assert.ok(acciones.filter((a) => a.decision === 'publicar').every((a) => a.escribe === false));
});

// ------------------------------------------- alta ejecutada (post-trigger)

test('alta ejecutada sobre el estado que deja el disparador: orden identidades→perfiles→contenidos→fotos', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  const { authPorCorreo, perfilesDestino } = estadoTrasAlta(perfiles, 100);
  const { acciones } = planificar({
    perfiles, publicaciones, historias,
    authPorCorreo, perfilesDestino, ejecutar: true, fase: 'todo',
  });
  // Identidades: nada que crear; perfiles: los 100 verificados.
  assert.equal(contar(acciones, 'identidad', 'crear'), 0);
  assert.equal(contar(acciones, 'identidad', 'reutilizar'), 100);
  assert.equal(contar(acciones, 'perfil', 'verificado'), 100);
  // Contenidos y fotos: todo por hacer, todo escribiendo.
  assert.equal(contar(acciones, 'publicacion', 'publicar'), 278);
  assert.equal(contar(acciones, 'historia', 'publicar'), 24);
  assert.equal(contar(acciones, 'foto_subida', 'subir'), 100);
  assert.equal(contar(acciones, 'foto_enlace', 'enlazar'), 100);
  const informe = construirInforme({ acciones, ejecutar: true, fase: 'todo' });
  assert.equal(informe.escrituras_decididas, 278 + 24 + 100 + 100);
});

// ------------------------------------------- fallo a mitad y reanudación

test('fallo a mitad del alta: la reanudación no duplica ni deja huérfanos', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  // 40 identidades creadas con su perfil; de los contenidos, los 100
  // primeros posts ya están; 40 fotos subidas y 40 avatares enlazados.
  const { authPorCorreo, perfilesDestino } = estadoTrasAlta(perfiles, 40);
  perfiles.slice(0, 40).forEach((p, i) => {
    perfilesDestino.get(authUuid(i + 1)).avatar_url =
      'https://fmmsfyenevlordrupzdw.supabase.co/storage/v1/object/public/gyste-profile-images/semilla/x.jpg';
  });
  const postsDestino = new Map();
  publicaciones.slice(0, 100).forEach((pub) => {
    const idx = perfiles.findIndex((p) => p.seed_id === pub.author_seed_id);
    postsDestino.set(pub.seed_id, authUuid(idx + 1));
  });
  const objetosStorage = new Set(perfiles.slice(0, 40).map((p) => `semilla/${p.avatar.split('/').pop()}`));

  const { acciones } = planificar({
    perfiles, publicaciones, historias,
    authPorCorreo, perfilesDestino, postsDestino, objetosStorage,
    ejecutar: true, fase: 'todo',
  });
  assert.equal(contar(acciones, 'identidad', 'crear'), 60);
  assert.equal(contar(acciones, 'identidad', 'reutilizar'), 40);
  assert.equal(contar(acciones, 'perfil', 'verificado'), 40);
  assert.equal(contar(acciones, 'perfil', 'pendiente_disparador'), 60);
  // Solo se publican los que faltan: ni un duplicado de los 100 ya puestos.
  assert.equal(contar(acciones, 'publicacion', 'publicar'), 178);
  assert.equal(contar(acciones, 'publicacion', 'saltar'), 100);
  assert.equal(contar(acciones, 'historia', 'publicar'), 24);
  assert.equal(contar(acciones, 'foto_subida', 'subir'), 60);
  assert.equal(contar(acciones, 'foto_subida', 'saltar'), 40);
  assert.equal(contar(acciones, 'foto_enlace', 'enlazar'), 60);
  assert.equal(contar(acciones, 'foto_enlace', 'saltar'), 40);
  // Ningún contenido en error: todos los autores están verificados o
  // pendientes del disparador con verificación obligada.
  assert.equal(contar(acciones, 'publicacion', 'error'), 0);
  assert.equal(contar(acciones, 'historia', 'error'), 0);
  const porPublicar = acciones.filter((a) => a.decision === 'publicar');
  assert.ok(porPublicar.every((a) => !postsDestino.has(a.seed_id)));
});

// ------------------------------------------------- preflight fail-closed

test('preflight: un perfil no demo o con username distinto bloquea a su autor entero', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  const { authPorCorreo, perfilesDestino } = estadoTrasAlta(perfiles, 100);
  // El perfil nº 50 «ha dejado de ser demo» y el nº 60 tiene otro username.
  const auth50 = authUuid(50);
  perfilesDestino.get(auth50).is_demo = false;
  const auth60 = authUuid(60);
  perfilesDestino.get(auth60).username = 'nombre.distinto';

  const { acciones } = planificar({
    perfiles, publicaciones, historias,
    authPorCorreo, perfilesDestino, ejecutar: true, fase: 'todo',
  });
  assert.equal(contar(acciones, 'perfil', 'prohibido'), 1);
  assert.equal(contar(acciones, 'perfil', 'no_verificado'), 1);
  assert.equal(contar(acciones, 'perfil', 'verificado'), 98);
  const bloqueados = new Set([perfiles[49].seed_id, perfiles[59].seed_id]);
  // Sus contenidos: todos a error, ninguno a publicar.
  for (const a of acciones.filter((x) => x.tipo === 'publicacion' || x.tipo === 'historia')) {
    if (bloqueados.has(a.author_seed_id)) assert.equal(a.decision, 'error');
    else assert.equal(a.decision, 'publicar');
  }
  // Sus fotos no se enlazan; el perfil no demo no recibe ni una escritura.
  for (const a of acciones.filter((x) => x.tipo === 'foto_enlace' && bloqueados.has(x.seed_id))) {
    assert.equal(a.decision, 'prohibido');
    assert.equal(a.escribe, false);
  }
});

// ------------------------------------------------ segunda pasada total

test('segunda pasada completa: idempotencia total, cero escrituras', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  const { authPorCorreo, perfilesDestino } = estadoTrasAlta(perfiles, 100);
  perfiles.forEach((p, i) => {
    perfilesDestino.get(authUuid(i + 1)).avatar_url =
      'https://fmmsfyenevlordrupzdw.supabase.co/storage/v1/object/public/gyste-profile-images/semilla/x.jpg';
  });
  const postsDestino = new Map(publicaciones.map((pub) => {
    const idx = perfiles.findIndex((p) => p.seed_id === pub.author_seed_id);
    return [pub.seed_id, authUuid(idx + 1)];
  }));
  const historiasDestino = new Map(historias.map((h) => {
    const idx = perfiles.findIndex((p) => p.seed_id === h.author_seed_id);
    return [h.seed_id, authUuid(idx + 1)];
  }));
  const objetosStorage = new Set(perfiles.map((p) => `semilla/${p.avatar.split('/').pop()}`));
  const mapa = new Map(perfiles.map((p, i) => [p.seed_id, authUuid(i + 1)]));

  const { acciones } = planificar({
    perfiles, publicaciones, historias, mapa,
    authPorCorreo, perfilesDestino, postsDestino, historiasDestino,
    objetosStorage, ejecutar: true, fase: 'todo',
  });
  const informe = construirInforme({ acciones, ejecutar: true, fase: 'todo' });
  assert.equal(informe.escrituras_decididas, 0);
  assert.equal(contar(acciones, 'identidad', 'reutilizar'), 100);
  assert.equal(contar(acciones, 'perfil', 'verificado'), 100);
  assert.equal(contar(acciones, 'publicacion', 'saltar'), 278);
  assert.equal(contar(acciones, 'historia', 'saltar'), 24);
  assert.equal(contar(acciones, 'foto_subida', 'saltar'), 100);
  assert.equal(contar(acciones, 'foto_enlace', 'saltar'), 100);
});

// ------------------------------------------------------- puerta secreta

test('la puerta de la función sigue intacta tras la integración', () => {
  assert.equal(validarPeticion({ cabeceras: {}, cuerpo: {}, secretoEsperado: 's3creto' }).ok, false);
  assert.equal(validarPeticion({ cabeceras: { 'x-semilla-secret': 's3creto' }, cuerpo: {}, secretoEsperado: 's3creto' }).ok, true);
  assert.equal(validarPeticion({ cabeceras: { 'x-semilla-secret': 's3creto' }, cuerpo: { ejecutar: true, fase: 'fotos' }, secretoEsperado: 's3creto' }).ok, false);
});
