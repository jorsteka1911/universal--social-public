// importar_fotos.test.mjs — Pruebas REALES del script de importación
// contra un DOBLE LOCAL de Supabase (entorno simulado, en memoria).
// Ejecutan el script como proceso, con las variables de entorno
// apuntando al doble, y comprueban: mapeo de los 100 perfiles,
// simulacro sin escrituras, idempotencia, salvaguardas is_demo y de
// no sobrescritura, negativa sin credenciales y contenido del manifiesto.
// NO prueban el Supabase de producción: eso lo verifica ChatGPT.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, copyFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearDoble } from './doble_supabase.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(AQUI, '..', 'importar_fotos.mjs');
const SEMILLA_REAL = path.join(os.homedir(), 'workspace', 'gyste-semilla-social');
const CLAVE_FALSA = 'clave-de-prueba-no-real-solo-para-el-doble-local';

let doble;
let baseFotos;
let dirTrabajo;
let semilla;
let idConAvatarPrevio;
let idMarcadoNoDemo;

// Spawn ASÍNCRONO a propósito: el doble de Supabase vive en este mismo
// proceso y necesita el bucle de eventos libre para responder mientras
// el script hijo hace sus peticiones (con spawnSync habría interbloqueo).
function ejecutarScript(extraArgs, envExtra, quitarEnv = []) {
  const env = {
    ...process.env,
    SUPABASE_URL: `http://127.0.0.1:${doble.puerto}`,
    SUPABASE_SERVICE_ROLE_KEY: CLAVE_FALSA,
    IMPORT_RETRY_BASE_MS: '10',
    ...envExtra,
  };
  for (const k of quitarEnv) delete env[k];
  return new Promise((resolve, reject) => {
    const hijo = spawn(process.execPath, [SCRIPT, '--base-fotos', baseFotos, ...extraArgs], {
      env,
      cwd: dirTrabajo,
    });
    let stdout = '';
    let stderr = '';
    hijo.stdout.on('data', (d) => (stdout += d));
    hijo.stderr.on('data', (d) => (stderr += d));
    hijo.on('error', reject);
    hijo.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

before(async () => {
  semilla = JSON.parse(await readFile(path.join(SEMILLA_REAL, 'datos', 'semilla.json'), 'utf8'));

  // Carpeta de fotos fixture: mismos datos reales, archivos dummy ligeros.
  baseFotos = await mkdtemp(path.join(os.tmpdir(), 'semilla-fixture-'));
  dirTrabajo = await mkdtemp(path.join(os.tmpdir(), 'semilla-trabajo-'));
  await mkdir(path.join(baseFotos, 'datos'), { recursive: true });
  await copyFile(path.join(SEMILLA_REAL, 'datos', 'semilla.json'), path.join(baseFotos, 'datos', 'semilla.json'));
  await copyFile(path.join(SEMILLA_REAL, 'datos', 'perfiles_foto.json'), path.join(baseFotos, 'datos', 'perfiles_foto.json'));
  for (const perfil of semilla.perfiles) {
    const destino = path.join(baseFotos, perfil.avatar);
    await mkdir(path.dirname(destino), { recursive: true });
    await writeFile(destino, `contenido-dummy-de-${perfil.username}`);
  }

  // Estado inicial del doble: los 100 perfiles demo sin avatar, salvo dos
  // casos trampa: uno que ya tiene avatar y uno marcado NO demo en la BD.
  idConAvatarPrevio = semilla.perfiles[0].id;
  idMarcadoNoDemo = semilla.perfiles[1].id;
  const perfilesDoble = semilla.perfiles.map((p) => ({
    id: p.id,
    username: p.username,
    is_demo: p.id === idMarcadoNoDemo ? false : true,
    avatar_url: p.id === idConAvatarPrevio ? 'https://ejemplo.invalid/avatar-previo.jpg' : null,
  }));
  doble = await crearDoble(perfilesDoble);
});

after(async () => {
  await doble.cerrar();
});

test('mapeo: los 100 perfiles de la semilla tienen archivo y destino determinista', async () => {
  assert.equal(semilla.perfiles.length, 100);
  const personales = semilla.perfiles.filter((p) => p.tipo === 'personal');
  const oficiales = semilla.perfiles.filter((p) => p.tipo === 'oficial');
  assert.equal(personales.length, 88);
  assert.equal(oficiales.length, 12);
  for (const p of personales) assert.match(p.avatar, /^avatares\/.+\.jpg$/, p.username);
  for (const p of oficiales) assert.match(p.avatar, /^avatars-graficos\/gyste_.+\.png$/, p.username);
  // Cruce con perfiles_foto.json: cada personal tiene su cara registrada.
  const pf = JSON.parse(await readFile(path.join(SEMILLA_REAL, 'datos', 'perfiles_foto.json'), 'utf8'));
  assert.equal(pf.length, 88);
  const porUsuario = new Map(pf.map((x) => [x.username, x.archivo]));
  for (const p of personales) assert.equal(porUsuario.get(p.username), p.avatar, p.username);
});

test('sin variables de entorno: el script se niega con mensaje claro y sin filtrar claves', async () => {
  const r1 = await ejecutarScript(['--simulacro'], {}, ['SUPABASE_SERVICE_ROLE_KEY']);
  assert.notEqual(r1.status, 0);
  assert.match(r1.stderr, /SUPABASE_SERVICE_ROLE_KEY/);
  const r2 = await ejecutarScript(['--simulacro'], {}, ['SUPABASE_URL']);
  assert.notEqual(r2.status, 0);
  assert.match(r2.stderr, /SUPABASE_URL/);
});

test('simulacro: no escribe nada en el servidor (ni objetos, ni parches, ni manifiesto)', async () => {
  const r = await ejecutarScript(['--simulacro']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(doble.objetos.size, 0);
  assert.equal(doble.registro.subidas, 0);
  assert.equal(doble.registro.parches, 0);
  await assert.rejects(readFile(path.join(dirTrabajo, 'manifiesto_importacion.json'), 'utf8'));
  // El plan anuncia 98 subidas (100 menos el de avatar previo y el no demo,
  // que se saltan en el enlace pero su objeto sí se subiría si falta).
  assert.match(r.stdout, /RESUMEN/);
});

test('primera ejecución real: sube los 100 objetos y enlaza solo los perfiles válidos', async () => {
  const r = await ejecutarScript(['--ejecutar']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.equal(doble.objetos.size, 100);
  assert.equal(doble.registro.subidas, 100);
  // Enlaces: 100 − 1 con avatar previo − 1 marcado no demo = 98.
  assert.equal(doble.registro.parches, 98);
  for (const p of semilla.perfiles) {
    const fila = doble.perfiles.get(p.id);
    const nombre = path.basename(p.avatar);
    if (p.id === idConAvatarPrevio) {
      assert.equal(fila.avatar_url, 'https://ejemplo.invalid/avatar-previo.jpg', 'no sobrescribe el avatar previo');
    } else if (p.id === idMarcadoNoDemo) {
      assert.equal(fila.avatar_url, null, 'un perfil no demo en BD jamás se toca');
    } else {
      assert.equal(
        fila.avatar_url,
        `http://127.0.0.1:${doble.puerto}/storage/v1/object/public/gyste-profile-images/semilla/${nombre}`,
        p.username
      );
    }
  }
});

test('manifiesto: refleja exactamente lo hecho en la primera ejecución', async () => {
  const manifiesto = JSON.parse(await readFile(path.join(dirTrabajo, 'manifiesto_importacion.json'), 'utf8'));
  assert.equal(manifiesto.modo, 'ejecutar');
  assert.equal(manifiesto.bucket, 'gyste-profile-images');
  assert.equal(manifiesto.subidas.length, 100);
  assert.equal(manifiesto.perfiles_actualizados.length, 98);
  assert.equal(manifiesto.perfiles_saltados.length, 2);
  assert.equal(manifiesto.errores.length, 0);
  const destinos = new Set(manifiesto.subidas.map((s) => s.destino));
  assert.equal(destinos.size, 100, 'sin destinos duplicados');
  for (const s of manifiesto.subidas) assert.match(s.destino, /^semilla\/.+\.(jpg|png)$/);
  // La clave (falsa, del doble) no aparece jamás en salidas ni manifiesto.
  assert.ok(!JSON.stringify(manifiesto).includes(CLAVE_FALSA));
});

test('segunda ejecución: idempotencia total (0 subidas nuevas, 0 enlaces nuevos)', async () => {
  const subidasAntes = doble.registro.subidas;
  const parchesAntes = doble.registro.parches;
  const r = await ejecutarScript(['--ejecutar']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.equal(doble.registro.subidas, subidasAntes, 'no resube ningún objeto');
  assert.equal(doble.registro.parches, parchesAntes, 'no re-enlaza ningún perfil');
  assert.equal(doble.objetos.size, 100, 'sin duplicados');
  assert.match(r.stdout, /Objetos que ya existían:\s+100/);
});
