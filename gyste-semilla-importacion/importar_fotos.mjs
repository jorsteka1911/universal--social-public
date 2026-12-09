#!/usr/bin/env node
// importar_fotos.mjs — Importación idempotente de las fotografías de la
// Semilla Social de GYSTE a Supabase Storage (bucket `gyste-profile-images`)
// y enlace de cada fotografía a su perfil en `gyste_profiles.avatar_url`.
//
// Seguridad (no negociable):
//   - Lee SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY SOLO de variables de
//     entorno. Sin ellas se niega a ejecutarse. La clave NUNCA se imprime,
//     se registra ni se incluye en mensajes de error.
//   - Modo --simulacro por DEFECTO: no escribe nada en el servidor.
//     Solo escribe con --ejecutar explícito.
//   - Solo toca perfiles con is_demo = true y con avatar_url vacío/nulo.
//     Jamás sobrescribe un avatar existente ni toca perfiles reales.
//   - Subidas SIN sobrescritura (x-upsert: false) y con comprobación
//     previa de existencia: reejecutarlo no crea duplicados.
//
// Uso:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//     node importar_fotos.mjs [--simulacro|--ejecutar] \
//       [--base-fotos <carpeta>] [--manifiesto <ruta>] [--url <url-del-zip>]
//
//   --base-fotos  Carpeta local con la semilla YA EXTRAÍDA (contiene
//                 datos/semilla.json, avatares/ o fotos/, avatars-graficos/).
//                 Por defecto: ~/workspace/gyste-semilla-social
//   --url         Opcional e informativo: URL del ZIP de origen. El script
//                 trabaja siempre sobre archivos locales ya extraídos
//                 (la extracción del ZIP la hace quien ejecuta, con sus
//                 herramientas); este parámetro solo queda anotado en el
//                 resumen y en el manifiesto.
//
// Salida: resumen por consola y, en modo --ejecutar, el fichero
// manifiesto_importacion.json con lo subido y lo actualizado (base del
// rollback documentado en PROCEDIMIENTO_CHATGPT.md).

import { readFile, writeFile, access } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const BUCKET = 'gyste-profile-images';
const PREFIJO_DESTINO = 'semilla';
const MAX_INTENTOS = 3;
const ESPERA_BASE_MS = Number(process.env.IMPORT_RETRY_BASE_MS || 1000);

// ---------------------------------------------------------------- utilidades

function errorFatal(mensaje) {
  console.error(`ERROR: ${mensaje}`);
  process.exit(2);
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// Reintentos acotados con espera creciente. Nunca incluye cabeceras ni la
// clave en los mensajes.
async function conReintentos(descripcion, fn) {
  let ultimoError = null;
  for (let intento = 1; intento <= MAX_INTENTOS; intento++) {
    try {
      return await fn();
    } catch (err) {
      ultimoError = err;
      if (intento < MAX_INTENTOS) await dormir(ESPERA_BASE_MS * intento);
    }
  }
  throw new Error(`${descripcion}: falló tras ${MAX_INTENTOS} intentos (${ultimoError.message})`);
}

async function existeArchivo(ruta) {
  try {
    await access(ruta, fsConstants.R_OK);
    return true;
  } catch {
    return false;
  }
}

// El ZIP distribuido guarda las caras en `fotos/` mientras que el paquete
// local las guarda en `avatares/`. Se aceptan ambas disposiciones.
async function resolverArchivo(base, rutaRelativa) {
  const directa = path.join(base, rutaRelativa);
  if (await existeArchivo(directa)) return directa;
  if (rutaRelativa.startsWith('avatares/')) {
    const alternativa = path.join(base, rutaRelativa.replace(/^avatares\//, 'fotos/'));
    if (await existeArchivo(alternativa)) return alternativa;
  }
  return null;
}

// ---------------------------------------------------------------- argumentos

function parseArgs(argv) {
  const args = {
    ejecutar: false,
    baseFotos: path.join(os.homedir(), 'workspace', 'gyste-semilla-social'),
    manifiesto: path.join(process.cwd(), 'manifiesto_importacion.json'),
    urlOrigen: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--ejecutar') args.ejecutar = true;
    else if (a === '--simulacro') args.ejecutar = false;
    else if (a === '--base-fotos') args.baseFotos = argv[++i];
    else if (a === '--manifiesto') args.manifiesto = argv[++i];
    else if (a === '--url') args.urlOrigen = argv[++i];
    else if (a === '--ayuda' || a === '-h') {
      console.log('Uso: node importar_fotos.mjs [--simulacro|--ejecutar] [--base-fotos <carpeta>] [--manifiesto <ruta>] [--url <url-del-zip>]');
      process.exit(0);
    } else {
      errorFatal(`Argumento no reconocido: ${a}`);
    }
  }
  return args;
}

// ---------------------------------------------------------------- mapeo

// Construye el plan de importación desde los datos locales de la semilla.
// Fuente de verdad: datos/semilla.json (100 perfiles con id, username,
// tipo y campo `avatar` con la ruta local de su imagen). Se cruza con
// datos/perfiles_foto.json (88 personales) como verificación.
async function construirPlan(base) {
  const rutaSemilla = path.join(base, 'datos', 'semilla.json');
  let semilla;
  try {
    semilla = JSON.parse(await readFile(rutaSemilla, 'utf8'));
  } catch {
    errorFatal(`No se pudo leer ${rutaSemilla}. ¿Es --base-fotos la carpeta de la semilla extraída?`);
  }
  const perfiles = semilla.perfiles || [];
  if (perfiles.length !== 100) {
    errorFatal(`La semilla debería tener 100 perfiles y tiene ${perfiles.length}. Se aborta por seguridad.`);
  }

  let fotoPorUsuario = new Map();
  try {
    const pf = JSON.parse(await readFile(path.join(base, 'datos', 'perfiles_foto.json'), 'utf8'));
    fotoPorUsuario = new Map(pf.map((p) => [p.username, p.archivo]));
  } catch {
    // perfiles_foto.json es una verificación cruzada, no la fuente primaria.
  }

  const plan = [];
  for (const perfil of perfiles) {
    if (perfil.is_demo !== true) {
      errorFatal(`El perfil ${perfil.username} de la semilla no está marcado is_demo. Se aborta por seguridad.`);
    }
    const rutaRelativa = perfil.avatar;
    if (!rutaRelativa) errorFatal(`El perfil ${perfil.username} no tiene campo avatar en la semilla.`);
    if (perfil.tipo === 'personal' && fotoPorUsuario.size > 0) {
      const cruzado = fotoPorUsuario.get(perfil.username);
      if (cruzado && cruzado !== rutaRelativa) {
        errorFatal(`Cruce de datos incoherente para ${perfil.username}: semilla=${rutaRelativa} perfiles_foto=${cruzado}. Se aborta.`);
      }
    }
    const nombre = path.basename(rutaRelativa); // p. ej. laura_duany.jpg
    const destino = `${PREFIJO_DESTINO}/${nombre}`; // semilla/laura_duany.jpg
    const archivoLocal = await resolverArchivo(base, rutaRelativa);
    plan.push({
      perfil_id: perfil.id,
      username: perfil.username,
      tipo: perfil.tipo,
      ruta_relativa: rutaRelativa,
      archivo_local: archivoLocal,
      destino,
      content_type: nombre.endsWith('.png') ? 'image/png' : 'image/jpeg',
    });
  }
  return plan;
}

// ---------------------------------------------------------------- cliente

function crearCliente(supabaseUrl, serviceKey) {
  const base = supabaseUrl.replace(/\/+$/, '');
  const cabecerasRest = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };
  return {
    urlPublica(destino) {
      return `${base}/storage/v1/object/public/${BUCKET}/${destino}`;
    },
    // ¿Existe ya el objeto en el bucket? HEAD sobre el objeto (con la
    // clave de servicio). 200 = existe; 404 = no existe.
    async objetoExiste(destino) {
      const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${destino}`, {
        method: 'HEAD',
        headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
      });
      if (res.status === 200) return true;
      if (res.status === 404) return false;
      throw new Error(`HEAD objeto respondió ${res.status}`);
    },
    // Subida sin sobrescritura: si el objeto ya existe, Storage responde
    // error y no se toca el existente.
    async subirObjeto(destino, datos, contentType) {
      const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${destino}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'Content-Type': contentType,
          'x-upsert': 'false',
          'cache-control': '3600',
        },
        body: datos,
      });
      if (res.ok) return true;
      const texto = await res.text().catch(() => '');
      // Carrera benigna: otro proceso lo subió entre el HEAD y el POST.
      if (/already exists|Duplicate/i.test(texto)) return false;
      throw new Error(`Subida respondió ${res.status}`);
    },
    async leerPerfil(perfilId) {
      const q = `select=user_id,username,is_demo,avatar_url&user_id=eq.${encodeURIComponent(perfilId)}`;
      const res = await fetch(`${base}/rest/v1/gyste_profiles?${q}`, { headers: cabecerasRest });
      if (!res.ok) throw new Error(`Lectura de perfil respondió ${res.status}`);
      const filas = await res.json();
      return filas[0] || null;
    },
    // PATCH con doble barrera: el filtro is_demo=eq.true va también en la
    // propia petición, además de la comprobación previa en el cliente.
    async enlazarAvatar(perfilId, urlPublica) {
      const q = `user_id=eq.${encodeURIComponent(perfilId)}&is_demo=eq.true&or=(avatar_url.is.null,avatar_url.eq.)`;
      const res = await fetch(`${base}/rest/v1/gyste_profiles?${q}`, {
        method: 'PATCH',
        headers: { ...cabecerasRest, Prefer: 'return=representation' },
        body: JSON.stringify({ avatar_url: urlPublica }),
      });
      if (!res.ok) throw new Error(`PATCH de perfil respondió ${res.status}`);
      const filas = await res.json();
      return Array.isArray(filas) ? filas.length : 0;
    },
  };
}

// ---------------------------------------------------------------- principal

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    errorFatal(
      'Faltan variables de entorno. Este script necesita SUPABASE_URL y ' +
      'SUPABASE_SERVICE_ROLE_KEY definidas en el entorno de quien lo ejecuta. ' +
      'Sin ellas no se ejecuta: la clave de servicio jamás debe escribirse en ' +
      'código, en el repositorio ni en una incidencia.'
    );
  }

  const modo = args.ejecutar ? 'EJECUTAR' : 'SIMULACRO (no se escribe nada)';
  console.log(`Importación de fotos de la Semilla Social GYSTE — modo: ${modo}`);
  console.log(`Base de fotos local: ${args.baseFotos}`);
  if (args.urlOrigen) console.log(`URL de origen anotada: ${args.urlOrigen}`);

  const plan = await construirPlan(args.baseFotos);
  const cliente = crearCliente(supabaseUrl, serviceKey);
  // Fail closed: verify identities and files before the first upload.
  if (new Set(plan.map(p => p.perfil_id)).size !== 100 || new Set(plan.map(p => p.destino)).size !== 100) errorFatal('IDs o destinos duplicados');
  for (const p of plan) {
    if (!p.archivo_local) errorFatal('Archivo ausente: ' + p.ruta_relativa);
    const perfil = await conReintentos('Preflight ' + p.username, () => cliente.leerPerfil(p.perfil_id));
    if (!perfil || perfil.is_demo !== true || perfil.user_id !== p.perfil_id || perfil.username !== p.username) errorFatal('Identidad demo no verificada: ' + p.username);
  }

  const resultado = {
    generada_en: new Date().toISOString(),
    modo: args.ejecutar ? 'ejecutar' : 'simulacro',
    bucket: BUCKET,
    subidas: [],
    objetos_ya_existentes: [],
    perfiles_actualizados: [],
    perfiles_saltados: [],
    errores: [],
  };

  for (const item of plan) {
    const etiqueta = `${item.username} -> ${item.destino}`;
    try {
      if (!item.archivo_local) {
        resultado.errores.push({ username: item.username, error: `Archivo local no encontrado: ${item.ruta_relativa}` });
        console.log(`  ERROR  ${etiqueta}: archivo local no encontrado (${item.ruta_relativa})`);
        continue;
      }

      // 1) Objeto en Storage (idempotencia: si ya existe, no se resube).
      const yaExiste = await conReintentos(`HEAD ${item.destino}`, () => cliente.objetoExiste(item.destino));
      if (yaExiste) {
        resultado.objetos_ya_existentes.push({ perfil_id: item.perfil_id, username: item.username, destino: item.destino });
        console.log(`  EXISTE ${etiqueta} (no se resube)`);
      } else if (!args.ejecutar) {
        console.log(`  SUBIRÍA ${etiqueta}`);
        resultado.subidas.push({ perfil_id: item.perfil_id, username: item.username, destino: item.destino, simulacro: true });
      } else {
        const datos = await readFile(item.archivo_local);
        const subido = await conReintentos(`Subida ${item.destino}`, () =>
          cliente.subirObjeto(item.destino, datos, item.content_type)
        );
        if (subido) {
          resultado.subidas.push({
            perfil_id: item.perfil_id, username: item.username, destino: item.destino,
            url_publica: cliente.urlPublica(item.destino), bytes: datos.length,
          });
          console.log(`  SUBIDA ${etiqueta} (${datos.length} bytes)`);
        } else {
          resultado.objetos_ya_existentes.push({ perfil_id: item.perfil_id, username: item.username, destino: item.destino });
          console.log(`  EXISTE ${etiqueta} (apareció durante la subida; no se sobrescribe)`);
        }
      }

      // 2) Enlace en el perfil: SOLO demo y SOLO si avatar_url está vacío.
      const perfil = await conReintentos(`Lectura perfil ${item.username}`, () => cliente.leerPerfil(item.perfil_id));
      if (!perfil) {
        resultado.perfiles_saltados.push({ username: item.username, motivo: 'perfil no encontrado en gyste_profiles (a verificar por ChatGPT)' });
        console.log(`  SALTA  ${item.username}: perfil no encontrado en la base de datos`);
        continue;
      }
      if (perfil.is_demo !== true) {
        resultado.perfiles_saltados.push({ username: item.username, motivo: 'el perfil en base de datos NO es is_demo; no se toca' });
        console.log(`  SALTA  ${item.username}: no es is_demo en la base de datos; no se toca`);
        continue;
      }
      if (perfil.user_id !== item.perfil_id || perfil.username !== item.username) throw new Error('Identidad de perfil incoherente');
      if (perfil.avatar_url !== null && perfil.avatar_url !== undefined && String(perfil.avatar_url) !== '') {
        resultado.perfiles_saltados.push({ username: item.username, motivo: 'ya tiene avatar_url; no se sobrescribe' });
        console.log(`  SALTA  ${item.username}: ya tiene avatar_url; no se sobrescribe`);
        continue;
      }
      const urlPublica = cliente.urlPublica(item.destino);
      if (!args.ejecutar) {
        console.log(`  ENLAZARÍA ${item.username}: avatar_url = ${urlPublica}`);
        resultado.perfiles_actualizados.push({ perfil_id: item.perfil_id, username: item.username, avatar_url: urlPublica, simulacro: true });
      } else {
        const filas = await conReintentos(`PATCH perfil ${item.username}`, () => cliente.enlazarAvatar(item.perfil_id, urlPublica));
        if (filas === 1) {
          resultado.perfiles_actualizados.push({ perfil_id: item.perfil_id, username: item.username, avatar_url: urlPublica });
          console.log(`  ENLAZADO ${item.username}`);
        } else {
          resultado.perfiles_saltados.push({ username: item.username, motivo: `PATCH devolvió ${filas} filas; no se da por enlazado` });
          console.log(`  SALTA  ${item.username}: PATCH devolvió ${filas} filas`);
        }
      }
    } catch (err) {
      resultado.errores.push({ username: item.username, error: err.message });
      console.log(`  ERROR  ${etiqueta}: ${err.message}`);
    }
  }

  console.log('');
  console.log('RESUMEN');
  console.log(`  Fotografías subidas:        ${resultado.subidas.length}`);
  console.log(`  Objetos que ya existían:    ${resultado.objetos_ya_existentes.length}`);
  console.log(`  Perfiles enlazados:         ${resultado.perfiles_actualizados.length}`);
  console.log(`  Perfiles saltados:          ${resultado.perfiles_saltados.length}`);
  console.log(`  Errores:                    ${resultado.errores.length}`);

  if (args.ejecutar) {
    await writeFile(args.manifiesto, JSON.stringify(resultado, null, 2) + '\n', 'utf8');
    console.log(`  Manifiesto escrito en:      ${args.manifiesto}`);
  } else {
    console.log('  (Simulacro: no se ha escrito nada en el servidor ni manifiesto local.)');
  }

  process.exit(resultado.errores.length > 0 ? 1 : 0);
}

main().catch((err) => errorFatal(err.message));
