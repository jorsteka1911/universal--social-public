// nucleo-semilla-v02.mjs — Núcleo puro de decisión de la función Edge
// `gyste-semilla-importar` (Semilla Social de GYSTE), versión v02
// INTEGRADA con la corrección del alta segura de ChatGPT (commit
// 970b982, rama qa/gyste-semilla-alta-segura-20261209).
//
// Qué cambia respecto a la v01 (detalle en INTEGRACION_ALTA.md):
//   - La atribución demo ya NO viaja en user_metadata (escribible por
//     el propio usuario: jamás es prueba de nada). Viaja en
//     app_metadata administrativa — { gyste_seed: 'true',
//     gyste_seed_id: '<seed_id>' } — que es lo que el disparador
//     public.gyste_create_profile() de ChatGPT comprueba, junto con el
//     registro exacto en gyste_private.seed_import_stage y el correo
//     username@demo.gyste.local.
//   - La función ya NO crea ni actualiza perfiles en gyste_profiles:
//     el perfil nace atómicamente del disparador al crear la identidad.
//     El núcleo decide «verificaciones» (verificarPerfilAlta) y el
//     pegamento las ejecuta tras el alta; sin perfil verificado no se
//     publican contenidos ni se enlazan fotos de ese autor
//     (fail-closed, como el preflight del importador de ChatGPT).
//   - El esquema real del staging ya es conocido (Q1/Q2 resueltas):
//     gyste_private.seed_import_stage(kind, seed_id, payload JSONB).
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
//     importado decide reutilizar/verificar/saltar en todo,
//     crear/publicar/subir/enlazar en nada.
//   - Un perfil con is_demo distinto de true JAMÁS recibe acciones de
//     escritura: su decisión es «prohibido» y queda anotado.
//   - Ningún contenido se publica si su autor no tiene identidad
//     resuelta y perfil verificado (o pendiente del disparador con
//     verificación obligada en el pegamento): no se publican huérfanos
//     ni contenidos de autores no verificados.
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
//   perfilDestino:    { user_id, is_demo, avatar_url, username }

export const DOMINIO_CORREO = 'demo.gyste.local';
export const BUCKET_AVATARES = 'gyste-profile-images';
export const PREFIJO_DESTINO = 'semilla';
export const FASES_VALIDAS = ['todo', 'identidades', 'contenidos', 'fotos'];

// ------------------------------------------------------------------ correo

// Correo determinista de un personaje. Ningún correo de terceros: el
// dominio demo.gyste.local es propio y reservado para esto.
// El disparador de ChatGPT exige exactamente esta forma:
//   lower(email) = lower(payload.username) || '@demo.gyste.local'
export function correoDe(username) {
  return `${String(username).trim().toLowerCase()}@${DOMINIO_CORREO}`;
}

// Metadatos ADMINISTRATIVOS del alta (app_metadata de la API admin de
// Auth). Es la única vía de atribución que acepta el disparador
// public.gyste_create_profile() de ChatGPT (commit 970b982): la marca
// en user_metadata NO se usa jamás como prueba, porque el propio
// usuario puede escribirla. gyste_seed va como texto 'true' porque el
// disparador compara raw_app_meta_data->>'gyste_seed' = 'true', y
// gyste_seed_id como texto porque compara seed_id::text contra él.
export function metadatosAlta(perfil) {
  return {
    app_metadata: {
      gyste_seed: 'true',
      gyste_seed_id: String(perfil.seed_id),
    },
  };
}

// Preflight del alta (la misma regla que el importador corregido por
// ChatGPT, commit 5aef074): tras crear/reutilizar una identidad, su
// perfil en gyste_profiles —creado por el disparador— debe EXISTIR,
// ser is_demo = true y tener el username esperado. Cualquier otra cosa
// es fail-closed: ese autor no publica contenidos ni enlaza foto.
//   destino: fila de gyste_profiles o null si no existe.
// Devuelve { ok: true } o { ok: false, motivo }.
export function verificarPerfilAlta({ destino = null, usernameEsperado = '' } = {}) {
  if (!destino) {
    return { ok: false, motivo: 'El perfil no existe en gyste_profiles tras el alta; el disparador no lo creó.' };
  }
  if (destino.is_demo !== true) {
    return { ok: false, motivo: 'El perfil destino NO es is_demo; no se toca.' };
  }
  const esperado = String(usernameEsperado).trim().toLowerCase();
  const real = String(destino.username ?? '').trim().toLowerCase();
  if (!real || real !== esperado) {
    return { ok: false, motivo: `El username destino («${destino.username ?? ''}») no coincide con el esperado («${usernameEsperado}»).` };
  }
  return { ok: true };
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
  // seed_id de perfil -> estado de su perfil destino:
  //   'verificado'           existe, is_demo y username correcto
  //   'pendiente_disparador' la identidad se crea en esta ejecución; el
  //                          disparador creará el perfil y el pegamento
  //                          DEBE verificarlo antes de publicar/enlazar
  //   'prohibido'            existe pero NO es is_demo: no se toca
  //   'no_verificado'        existe, es is_demo, pero el username no
  //                          coincide (fail-closed)
  //   'ausente'              la identidad existe pero no hay perfil
  //                          (el disparador no lo creó: fail-closed)
  const estadoPerfil = new Map();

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
          app_metadata: metadatosAlta(p).app_metadata,
          registrar_mapa: true, escribe: ejecutar,
        });
      }
      if (enMapa) {
        avisos.push(`El mapa conocía ${p.username} (${enMapa}) pero Auth no lo encuentra por ${correo}; se creará de nuevo y el mapa se corregirá.`);
      }
    }
  }

  // --- Perfiles en gyste_profiles: SOLO verificación -------------------
  // Desde la integración con el disparador de ChatGPT, la función no
  // crea ni actualiza perfiles: el disparador los crea al nacer la
  // identidad. Aquí se decide el estado de verificación de cada uno.
  for (const p of perfiles) {
    const authUserId = authResuelto.get(p.seed_id) ?? null;
    const destino = authUserId ? perfilesDestino.get(authUserId) ?? null : null;
    let decision;
    if (!authUserId) {
      decision = 'pendiente_disparador';
    } else if (!destino) {
      decision = 'ausente';
      avisos.push(`La identidad de ${p.username} existe (${authUserId}) pero no tiene perfil en gyste_profiles; el disparador no lo creó. Fail-closed: no publica ni enlaza.`);
    } else if (destino.is_demo !== true) {
      decision = 'prohibido';
      avisos.push(`El perfil destino de ${p.username} (${authUserId}) NO es is_demo: no se toca.`);
    } else {
      const v = verificarPerfilAlta({ destino, usernameEsperado: p.username });
      decision = v.ok ? 'verificado' : 'no_verificado';
      if (!v.ok) avisos.push(`Perfil de ${p.username} no verificado: ${v.motivo} Fail-closed: no publica ni enlaza.`);
    }
    estadoPerfil.set(p.seed_id, decision);
    acciones.push({
      tipo: 'perfil', seed_id: p.seed_id, username: p.username,
      auth_user_id: authUserId, decision,
      // Verificar es una lectura: nunca escribe en gyste_profiles.
      escribe: false,
    });
  }

  const autorHabilitado = (seedId) => {
    const e = estadoPerfil.get(seedId);
    return e === 'verificado' || e === 'pendiente_disparador';
  };
  const autorPendiente = (seedId) => estadoPerfil.get(seedId) === 'pendiente_disparador';

  // --- Publicaciones e historias ---------------------------------------
  if (incluirContenidos) {
    for (const pub of publicaciones) {
      acciones.push(decidirContenido('publicacion', pub, authResuelto, perfiles, postsDestino, ejecutar, autorHabilitado, autorPendiente));
    }
    for (const h of historias) {
      acciones.push(decidirContenido('historia', h, authResuelto, perfiles, historiasDestino, ejecutar, autorHabilitado, autorPendiente));
    }
  }

  // --- Fotos: subida y enlace ------------------------------------------
  if (incluirFotos) {
    for (const p of perfiles) {
      if (!p.avatar) {
        avisos.push(`${p.username} no trae ruta de avatar en el staging; fase de fotos omitida para este perfil.`);
        continue;
      }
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
      if (!autorHabilitado(p.seed_id)) {
        decisionEnlace = 'prohibido';
        avisos.push(`No se enlaza avatar a ${p.username}: su perfil no está verificado (estado ${estadoPerfil.get(p.seed_id)}).`);
      } else if (perfilDestino && perfilDestino.avatar_url !== null && perfilDestino.avatar_url !== undefined && String(perfilDestino.avatar_url) !== '') {
        decisionEnlace = 'saltar';
      } else {
        decisionEnlace = 'enlazar';
      }
      acciones.push({
        tipo: 'foto_enlace', seed_id: p.seed_id, username: p.username,
        auth_user_id: authUserId, destino,
        decision: decisionEnlace,
        requiere_verificacion: decisionEnlace === 'enlazar' && autorPendiente(p.seed_id),
        escribe: ejecutar && decisionEnlace === 'enlazar',
      });
    }
  }

  return { acciones, avisos };
}

function decidirContenido(tipo, item, authResuelto, perfiles, destinoPorId, ejecutar, autorHabilitado, autorPendiente) {
  const autorConocido = perfiles.some((p) => p.seed_id === item.author_seed_id);
  const existente = destinoPorId.get(item.seed_id) ?? null;
  if (!autorConocido) {
    return {
      tipo, seed_id: item.seed_id, author_seed_id: item.author_seed_id,
      decision: 'error', escribe: false,
      motivo: 'El autor no está entre los perfiles de la semilla; no se publica contenido huérfano.',
    };
  }
  if (!autorHabilitado(item.author_seed_id)) {
    return {
      tipo, seed_id: item.seed_id, author_seed_id: item.author_seed_id,
      decision: 'error', escribe: false,
      motivo: 'El perfil del autor no está verificado (prohibido, ausente o username no coincidente); fail-closed: no se publica.',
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
    requiere_verificacion: autorPendiente(item.author_seed_id),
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
      // Desde la v02 los perfiles los crea el disparador de ChatGPT;
      // la función solo los verifica (ninguna acción de perfil escribe).
      verificados: contar('perfil', 'verificado'),
      pendientes_disparador: contar('perfil', 'pendiente_disparador'),
      ausentes: contar('perfil', 'ausente'),
      no_verificados: contar('perfil', 'no_verificado'),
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
