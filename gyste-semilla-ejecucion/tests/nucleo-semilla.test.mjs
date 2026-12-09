// Pruebas del núcleo puro de la función `gyste-semilla-importar`.
// Se ejecutan con: node --test tests/
// Los fixtures imitan la forma real de la semilla (datos/semilla.json):
// 100 perfiles (12 oficiales + 88 personales), 278 publicaciones y
// 24 historias, con UUID deterministas y rutas de avatar reales
// (avatares/<slug>.jpg y avatars-graficos/gyste_<tema>.png).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  correoDe,
  destinoFoto,
  entradasZipPara,
  validarPeticion,
  planificar,
  construirInforme,
} from '../funcion/nucleo-semilla.mjs';

// ------------------------------------------------------------- fixtures

const uuid = (n) => `00000000-0000-5000-8000-${String(n).padStart(12, '0')}`;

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

// Estado completo «ya importado» para probar la segunda ejecución.
function estadoImportado(perfiles, publicaciones, historias) {
  const authPorCorreo = {};
  const mapa = {};
  const perfilesDestino = {};
  perfiles.forEach((p, i) => {
    const authId = uuid(5000 + i);
    authPorCorreo[correoDe(p.username)] = authId;
    mapa[p.seed_id] = authId;
    perfilesDestino[authId] = {
      user_id: authId, is_demo: true,
      avatar_url: `https://fmmsfyenevlordrupzdw.supabase.co/storage/v1/object/public/gyste-profile-images/${destinoFoto(p.avatar)}`,
    };
  });
  const authDe = (seedId) => mapa[seedId];
  const postsDestino = {};
  for (const pub of publicaciones) postsDestino[pub.seed_id] = authDe(pub.author_seed_id);
  const historiasDestino = {};
  for (const h of historias) historiasDestino[h.seed_id] = authDe(h.author_seed_id);
  const objetosStorage = perfiles.map((p) => destinoFoto(p.avatar));
  return { authPorCorreo, mapa, perfilesDestino, postsDestino, historiasDestino, objetosStorage };
}

const SECRETO = 'secreto-de-prueba';

// ------------------------------------------------------------- petición

test('petición sin cabecera secreta: rechazo 401', () => {
  const r = validarPeticion({ cabeceras: {}, cuerpo: {}, secretoEsperado: SECRETO });
  assert.equal(r.ok, false);
  assert.equal(r.estado, 401);
});

test('petición con secreto incorrecto: rechazo 401', () => {
  const r = validarPeticion({ cabeceras: { 'x-semilla-secret': 'otro' }, cuerpo: {}, secretoEsperado: SECRETO });
  assert.equal(r.ok, false);
  assert.equal(r.estado, 401);
});

test('sin SEMILLA_IMPORT_SECRET configurado: rechazo 500 y nada se ejecuta', () => {
  const r = validarPeticion({ cabeceras: { 'x-semilla-secret': 'x' }, cuerpo: {}, secretoEsperado: '' });
  assert.equal(r.ok, false);
  assert.equal(r.estado, 500);
});

test('petición válida sin ejecutar: simulacro por defecto', () => {
  const r = validarPeticion({ cabeceras: { 'x-semilla-secret': SECRETO }, cuerpo: {}, secretoEsperado: SECRETO });
  assert.equal(r.ok, true);
  assert.equal(r.ejecutar, false);
  assert.equal(r.fase, 'todo');
});

test('ejecutar con fotos y sin zip_url: error de validación', () => {
  const r = validarPeticion({ cabeceras: { 'x-semilla-secret': SECRETO }, cuerpo: { ejecutar: true }, secretoEsperado: SECRETO });
  assert.equal(r.ok, false);
  assert.equal(r.estado, 400);
});

test('ejecutar con zip_url https: válido', () => {
  const r = validarPeticion({
    cabeceras: { 'x-semilla-secret': SECRETO },
    cuerpo: { ejecutar: true, zip_url: 'https://ejemplo.invalid/semilla.zip' },
    secretoEsperado: SECRETO,
  });
  assert.equal(r.ok, true);
  assert.equal(r.ejecutar, true);
});

// ------------------------------------------------------------- utilidades

test('correo determinista en el dominio reservado', () => {
  assert.equal(correoDe('Laura.Duany'), 'laura.duany@demo.gyste.local');
  assert.equal(correoDe('gyste.poesia'), 'gyste.poesia@demo.gyste.local');
});

test('destino de foto y candidatos del ZIP (avatares/ y fotos/)', () => {
  assert.equal(destinoFoto('avatares/laura_duany.jpg'), 'semilla/laura_duany.jpg');
  assert.equal(destinoFoto('avatars-graficos/gyste_poesia.png'), 'semilla/gyste_poesia.png');
  assert.deepEqual(entradasZipPara('avatares/laura_duany.jpg'), ['avatares/laura_duany.jpg', 'fotos/laura_duany.jpg']);
  assert.deepEqual(entradasZipPara('avatars-graficos/gyste_poesia.png'), ['avatars-graficos/gyste_poesia.png']);
});

// ------------------------------------------------------------- planes

test('simulacro sobre estado vacío: plan completo y CERO escrituras decididas', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  const { acciones } = planificar({ perfiles, publicaciones, historias, ejecutar: false });
  const informe = construirInforme({ acciones, ejecutar: false });
  assert.equal(informe.escrituras_decididas, 0);
  assert.ok(acciones.every((a) => a.escribe === false));
  // El plan sigue siendo completo: el simulacro informa de todo lo que haría.
  assert.equal(informe.identidades.creadas, 100);
  assert.equal(informe.publicaciones.publicadas, 278);
  assert.equal(informe.historias.publicadas, 24);
  assert.equal(informe.fotos.subidas, 100);
});

test('primera ejecución: todo a crear, publicar, subir y enlazar', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  const { acciones } = planificar({ perfiles, publicaciones, historias, ejecutar: true });
  const informe = construirInforme({ acciones, ejecutar: true });
  assert.equal(informe.identidades.creadas, 100);
  assert.equal(informe.identidades.reutilizadas, 0);
  assert.equal(informe.perfiles.creados, 100);
  assert.equal(informe.publicaciones.publicadas, 278);
  assert.equal(informe.historias.publicadas, 24);
  assert.equal(informe.fotos.subidas, 100);
  assert.equal(informe.fotos.enlazadas, 100);
  assert.ok(informe.escrituras_decididas > 0);
});

test('segunda ejecución: todo reutilizar/saltar, nada que crear', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  const estado = estadoImportado(perfiles, publicaciones, historias);
  const { acciones } = planificar({ perfiles, publicaciones, historias, ejecutar: true, ...estado });
  const informe = construirInforme({ acciones, ejecutar: true });
  assert.equal(informe.identidades.creadas, 0);
  assert.equal(informe.identidades.reutilizadas, 100);
  assert.equal(informe.perfiles.creados, 0);
  assert.equal(informe.perfiles.actualizados, 100);
  assert.equal(informe.publicaciones.publicadas, 0);
  assert.equal(informe.publicaciones.saltadas, 278);
  assert.equal(informe.historias.publicadas, 0);
  assert.equal(informe.historias.saltadas, 24);
  assert.equal(informe.fotos.subidas, 0);
  assert.equal(informe.fotos.saltadas, 100);
  assert.equal(informe.fotos.enlazadas, 0);
  assert.equal(informe.fotos.enlaces_saltados, 100);
});

test('un perfil real (is_demo falso) jamás recibe acciones de escritura', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  const estado = estadoImportado(perfiles, publicaciones, historias);
  // El primer personaje «pasó» a manos de una persona real: su fila ya
  // no es is_demo. El núcleo debe prohibir tocarla.
  const authIdReal = estado.mapa[perfiles[0].seed_id];
  estado.perfilesDestino[authIdReal] = { user_id: authIdReal, is_demo: false, avatar_url: '' };
  // Y un perfil real ajeno a la semilla, presente en el destino:
  estado.perfilesDestino[uuid(9999)] = { user_id: uuid(9999), is_demo: false, avatar_url: '' };

  const { acciones } = planificar({ perfiles, publicaciones, historias, ejecutar: true, ...estado });
  const delReal = acciones.filter((a) => a.auth_user_id === authIdReal);
  assert.ok(delReal.length > 0);
  assert.ok(delReal.every((a) => a.escribe === false));
  assert.ok(delReal.some((a) => a.decision === 'prohibido'));
  // El perfil ajeno no aparece en ninguna acción.
  assert.ok(acciones.every((a) => a.auth_user_id !== uuid(9999)));
});

test('publicación con autor fuera de la semilla: error, nunca se publica', () => {
  const perfiles = fixturesPerfiles();
  const publicaciones = [{
    seed_id: uuid(3000), author_seed_id: uuid(4242),
    content: 'huérfana', created_at: '2026-12-03T18:22:00+00:00',
  }];
  const { acciones } = planificar({ perfiles, publicaciones, historias: [], ejecutar: true });
  const accion = acciones.find((a) => a.tipo === 'publicacion');
  assert.equal(accion.decision, 'error');
  assert.equal(accion.escribe, false);
});

test('foto ya en Storage con avatar vacío: salta la subida pero enlaza', () => {
  const perfiles = fixturesPerfiles().slice(0, 1);
  const { acciones } = planificar({
    perfiles, publicaciones: [], historias: [], ejecutar: true,
    objetosStorage: [destinoFoto(perfiles[0].avatar)],
  });
  const subida = acciones.find((a) => a.tipo === 'foto_subida');
  const enlace = acciones.find((a) => a.tipo === 'foto_enlace');
  assert.equal(subida.decision, 'saltar');
  assert.equal(enlace.decision, 'enlazar');
});

test('fase identidades: el plan no incluye contenidos ni fotos', () => {
  const perfiles = fixturesPerfiles();
  const { publicaciones, historias } = fixturesContenidos(perfiles);
  const { acciones } = planificar({ perfiles, publicaciones, historias, ejecutar: true, fase: 'identidades' });
  assert.ok(acciones.every((a) => a.tipo === 'identidad' || a.tipo === 'perfil'));
});
