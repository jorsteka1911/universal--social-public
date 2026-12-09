// nucleo-semilla.mjs — Núcleo puro de decisión de la función Edge
// `gyste-semilla-importar` (Semilla Social de GYSTE).
//
// Este módulo NO hace ninguna operación de red ni de base de datos.
// Recibe el estado ya leído (staging, mapa, Auth, perfiles, contenidos,
// objetos de Storage) y devuelve el PLAN de acciones con su decisión
// para cada elemento. La función de servidor (index.ts) es el pegamento
// que lee el estado, aplica este plan y anota los resultados.
//
// Reglas que este núcleo garantiza y que las pruebas verifican:
//   - Sin cabecera secreta válida no hay plan: hay rechazo.
//   - En modo simulacro (ejecutar = false) ninguna acción escribe.
//   - Idempotencia total: una segunda ejecución sobre el estado ya
//     importado decide reutilizar/saltar en todo, crear/publicar/subir/
//     enlazar en nada.
//   - Un perfil con is_demo distinto de true JAMÁS recibe acciones de
//     escritura: su decisión es «prohibido» y queda anotado.
//   - Ningún contenido se publica si su autor no tiene identidad
//     resuelta en el mapa: no se publican huérfanos.
//   - Ninguna contraseña ni secreto aparece en acciones ni informes:
//     las contraseñas se generan en el pegamento y nunca llegan aquí.
//
// Formas de datos (normalizadas por el pegamento desde el staging real):
//   perfilStaging:    { seed_id, username, display_name, tipo, avatar }
//                     avatar = ruta de la semilla, p. ej.
//                     'avatares/laura_duany.jpg' o
//                     'avatars-graficos/gyste_poesia.png'
//   publicacionStaging: { seed_id, author_seed_id, content, created_at }
//   historiaStaging:    { seed_id, author_seed_id, texto, encuesta,
//                         creada_hace_horas, duracion_horas }

export const DOMINIO_CORREO = 'demo.gyste.local';
export const BUCKET_AVATARES = 'gyste-profile-images';
export const PREFIJO_DESTINO = 'semilla';
export const FASES_VALIDAS = ['todo', 'identidades', 'contenidos', 'fotos'];

// ------------------------------------------------------------------ correo

// Correo determinista de un personaje. Ningún correo de terceros: el
// dominio demo.gyste.local es propio y reservado para esto.
export function correoDe(username) {
  return `${String(username).trim().toLowerCase()}@${DOMINIO_CORREO}`;
}

// ------------------------------------------------------- rutas de la foto

// Destino en el bucket: misma regla que el importador corregido por
// ChatGPT (commit 5aef074): semilla/<nombre-de-archivo>.
export function destinoFoto(avatarRuta) {
  const nombre = String(avatarRuta).split('/').pop();
  return `${PREFIJO_DESTINO}/${nombre}`;
}

// Candidatos de entrada dentro del ZIP: la semilla local guarda las
// caras en avatares/ y el ZIP distribuido las guarda en fotos/.
// Se prueban en orden; gana el primero que exista.
export function entradasZipPara(avatarRuta) {
  const ruta = String(avatarRuta);
  const candidatos = [ruta];
  if (ruta.startsWith('avatares/')) {
    candidatos.push(ruta.replace(/^avatares\//, 'fotos/'));
  }
  return candidatos;
}

// ------------------------------------------------------------ la petición

function comparacionSegura(a, b) {
  const sa = String(a ?? '');
  const sb = String(b ?? '');
  if (sa.length !== sb.length) return false;
  let diferencia = 0;
  for (let i = 0; i < sa.length; i++) {
    diferencia |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diferencia === 0;
}

// Valida la invocación: cabecera secreta + cuerpo.
// Devuelve { ok: true, ejecutar, zipUrl, fase } o
// { ok: false, estado, motivo }.
export function validarPeticion({ cabeceras = {}, cuerpo = {}, secretoEsperado = '' } = {}) {
  if (!secretoEsperado) {
    return {
      ok: false,
      estado: 500,
      motivo: 'SEMILLA_IMPORT_SECRET no está configurado en la función; no se ejecuta nada.',
    };
  }
  const recibido = cabeceras['x-semilla-secret'] ?? cabeceras['X-Semilla-Secret'] ?? '';
  if (!comparacionSegura(recibido, secretoEsperado)) {
    return { ok: false, estado: 401, motivo: 'Cabecera secreta ausente o incorrecta; no se ejecuta nada.' };
  }
  if (cuerpo === null || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
    return { ok: false, estado: 400, motivo: 'El cuerpo debe ser un objeto JSON.' };
  }
  const ejecutar = cuerpo.ejecutar === true;
  const fase = cuerpo.fase === undefined ? 'todo' : String(cuerpo.fase);
  if (!FASES_VALIDAS.includes(fase)) {
    return { ok: false, estado: 400, motivo: `Fase no válida: ${fase}. Válidas: ${FASES_VALIDAS.join(', ')}.` };
  }
  const zipUrl = cuerpo.zip_url === undefined ? null : String(cuerpo.zip_url);
  const faseIncluyeFotos = fase === 'todo' || fase === 'fotos';
  if (ejecutar && faseIncluyeFotos) {
    if (!zipUrl) {
      return { ok: false, estado: 400, motivo: 'Con ejecutar=true y fase con fotos, zip_url es obligatoria.' };
    }
    if (!zipUrl.startsWith('https://')) {
      return { ok: false, estado: 400, motivo: 'zip_url debe ser una URL https.' };
    }
  }
  return { ok: true, ejecutar, zipUrl, fase };
}

// ------------------------------------------------------------- el plan

// Construye el plan completo de acciones.
// Entradas (todas opcionales salvo perfiles):
//   perfiles, publicaciones, historias — filas del staging normalizadas
//   mapa — Map u objeto: seed_id de perfil -> auth_user_id ya registrado
//   authPorCorreo — Map u objeto: correo -> auth_user_id existente
//   perfilesDestino — Map u objeto: auth_user_id -> { user_id, is_demo, avatar_url }
//   postsDestino — Map u objeto: id de post -> user_id de su autor actual
//   historiasDestino — Map u objeto: id de historia -> user_id actual
//   objetosStorage — Set o lista de rutas ya presentes en el bucket
//   fase, ejecutar — de la petición validada
export function planificar(entrada = {}) {
  const {
    perfiles = [],
    publicaciones = [],
    historias = [],
    fase = 'todo',
    ejecutar = false,
  } = entrada;
  const mapa = aMapa(entrada.mapa);
  const authPorCorreo = aMapa(entrada.authPorCorreo);
  const perfilesDestino = aMapa(entrada.perfilesDestino);
  const postsDestino = aMapa(entrada.postsDestino);
  const historiasDestino = aMapa(entrada.historiasDestino);
  const objetosStorage = new Set(entrada.objetosStorage ?? []);

  const acciones = [];
  const avisos = [];
  // seed_id de perfil -> auth_user_id resuelto (o null si se creará en
  // esta misma ejecución; el pegamento lo rellena al ejecutar).
  const authResuelto = new Map();

  const incluirIdentidades = fase === 'todo' || fase === 'identidades';
  const incluirContenidos = fase === 'todo' || fase === 'contenidos';
  const incluirFotos = fase === 'todo' || fase === 'fotos';

  // --- Identidades Auth -------------------------------------------------
  for (const p of perfiles) {
    const correo = correoDe(p.username);
    const enAuth = authPorCorreo.get(correo) ?? null;
    const enMapa = mapa.get(p.seed_id) ?? null;
    if (enAuth) {
      authResuelto.set(p.seed_id, enAuth);
      if (incluirIdentidades) {
        acciones.push({
          tipo: 'identidad', seed_id: p.seed_id, username: p.username, correo,
          decision: 'reutilizar', auth_user_id: enAuth,
          registrar_mapa: enMapa !== enAuth, escribe: false,
        });
      }
    } else {
      // Si el mapa lo conoce pero Auth no lo encuentra por correo, se
      // crea de nuevo y el mapa se corrige con el UUID que devuelva.
      authResuelto.set(p.seed_id, null);
      if (incluirIdentidades) {
        acciones.push({
          tipo: 'identidad', seed_id: p.seed_id, username: p.username, correo,
          decision: 'crear', auth_user_id: null,
          registrar_mapa: true, escribe: ejecutar,
        });
      }
      if (enMapa) {
        avisos.push(`El mapa conocía ${p.username} (${enMapa}) pero Auth no lo encuentra por ${correo}; se creará de nuevo y el mapa se corregirá.`);
      }
    }
  }

  // --- Perfiles en gyste_profiles --------------------------------------
  for (const p of perfiles) {
    const authUserId = authResuelto.get(p.seed_id) ?? null;
    const destino = authUserId ? perfilesDestino.get(authUserId) ?? null : null;
    let decision;
    if (destino && destino.is_demo !== true) {
      decision = 'prohibido';
      avisos.push(`El perfil destino de ${p.username} (${authUserId}) NO es is_demo: no se toca.`);
    } else if (destino) {
      decision = 'actualizar';
    } else {
      decision = 'crear';
    }
    acciones.push({
      tipo: 'perfil', seed_id: p.seed_id, username: p.username,
      auth_user_id: authUserId, decision,
      escribe: ejecutar && decision !== 'prohibido',
    });
  }

  // --- Publicaciones e historias ---------------------------------------
  if (incluirContenidos) {
    for (const pub of publicaciones) {
      acciones.push(decidirContenido('publicacion', pub, authResuelto, perfiles, postsDestino, ejecutar));
    }
    for (const h of historias) {
      acciones.push(decidirContenido('historia', h, authResuelto, perfiles, historiasDestino, ejecutar));
    }
  }

  // --- Fotos: subida y enlace ------------------------------------------
  if (incluirFotos) {
    for (const p of perfiles) {
      const destino = destinoFoto(p.avatar);
      const authUserId = authResuelto.get(p.seed_id) ?? null;
      const perfilDestino = authUserId ? perfilesDestino.get(authUserId) ?? null : null;
      acciones.push({
        tipo: 'foto_subida', seed_id: p.seed_id, username: p.username,
        destino, entradas_zip: entradasZipPara(p.avatar),
        decision: objetosStorage.has(destino) ? 'saltar' : 'subir',
        escribe: ejecutar && !objetosStorage.has(destino),
      });
      let decisionEnlace;
      if (perfilDestino && perfilDestino.is_demo !== true) {
        decisionEnlace = 'prohibido';
        avisos.push(`No se enlaza avatar a ${p.username}: su perfil destino no es is_demo.`);
      } else if (perfilDestino && perfilDestino.avatar_url !== null && perfilDestino.avatar_url !== undefined && String(perfilDestino.avatar_url) !== '') {
        decisionEnlace = 'saltar';
      } else {
        decisionEnlace = 'enlazar';
      }
      acciones.push({
        tipo: 'foto_enlace', seed_id: p.seed_id, username: p.username,
        auth_user_id: authUserId, destino,
        decision: decisionEnlace,
        escribe: ejecutar && decisionEnlace === 'enlazar',
      });
    }
  }

  return { acciones, avisos };
}

function decidirContenido(tipo, item, authResuelto, perfiles, destinoPorId, ejecutar) {
  const autorConocido = perfiles.some((p) => p.seed_id === item.author_seed_id);
  const existente = destinoPorId.get(item.seed_id) ?? null;
  if (!autorConocido) {
    return {
      tipo, seed_id: item.seed_id, author_seed_id: item.author_seed_id,
      decision: 'error', escribe: false,
      motivo: 'El autor no está entre los perfiles de la semilla; no se publica contenido huérfano.',
    };
  }
  if (existente !== null) {
    const autorResuelto = authResuelto.get(item.author_seed_id) ?? null;
    if (autorResuelto && existente !== autorResuelto) {
      return {
        tipo, seed_id: item.seed_id, author_seed_id: item.author_seed_id,
        decision: 'error', escribe: false,
        motivo: 'Ya existe un contenido con este id atribuido a otro autor; no se toca.',
      };
    }
    return {
      tipo, seed_id: item.seed_id, author_seed_id: item.author_seed_id,
      decision: 'saltar', escribe: false,
    };
  }
  return {
    tipo, seed_id: item.seed_id, author_seed_id: item.author_seed_id,
    auth_user_id: authResuelto.get(item.author_seed_id) ?? null,
    decision: 'publicar', escribe: ejecutar,
  };
}

// ------------------------------------------------------------- el informe

// Agrega las acciones en el informe de conteos que devuelve la función.
// Sin secretos: este objeto es lo que se devuelve y se puede publicar.
export function construirInforme({ acciones = [], avisos = [], errores = [], ejecutar = false, fase = 'todo' } = {}) {
  const contar = (tipo, decision) =>
    acciones.filter((a) => a.tipo === tipo && a.decision === decision).length;
  return {
    modo: ejecutar ? 'ejecutar' : 'simulacro',
    fase,
    escrituras_decididas: acciones.filter((a) => a.escribe).length,
    identidades: {
      creadas: contar('identidad', 'crear'),
      reutilizadas: contar('identidad', 'reutilizar'),
    },
    perfiles: {
      creados: contar('perfil', 'crear'),
      actualizados: contar('perfil', 'actualizar'),
      prohibidos: contar('perfil', 'prohibido'),
    },
    publicaciones: {
      publicadas: contar('publicacion', 'publicar'),
      saltadas: contar('publicacion', 'saltar'),
      con_error: contar('publicacion', 'error'),
    },
    historias: {
      publicadas: contar('historia', 'publicar'),
      saltadas: contar('historia', 'saltar'),
      con_error: contar('historia', 'error'),
    },
    fotos: {
      subidas: contar('foto_subida', 'subir'),
      saltadas: contar('foto_subida', 'saltar'),
      enlazadas: contar('foto_enlace', 'enlazar'),
      enlaces_saltados: contar('foto_enlace', 'saltar'),
      enlaces_prohibidos: contar('foto_enlace', 'prohibido'),
    },
    avisos,
    errores,
  };
}

// -------------------------------------------------------------- utilidades

function aMapa(valor) {
  if (!valor) return new Map();
  if (valor instanceof Map) return valor;
  return new Map(Object.entries(valor));
}
