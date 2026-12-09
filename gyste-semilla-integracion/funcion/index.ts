// gyste-semilla-importar — Función Edge de Supabase (Deno) que resuelve
// el bloqueo administrativo de la Semilla Social de GYSTE.
// VERSIÓN v02 — integrada con la corrección del alta segura de
// ChatGPT (commit 970b982, rama qa/gyste-semilla-alta-segura-20261209).
// Detalle de la integración y de cada incompatibilidad resuelta:
// INTEGRACION_ALTA.md de este paquete.
//
// EL PROBLEMA QUE RESUELVE: el importador de la semilla ya existe (CLI
// corregido por ChatGPT, commit 5aef074), pero nadie puede ejecutarlo:
// el entorno de ChatGPT no tiene las credenciales de Auth/Storage y
// falla por DNS contra Supabase, y el entorno de Muse tampoco tiene
// credenciales. Las claves maestras no viajan por chats ni se teclean.
//
// LA SOLUCIÓN: esta función se ejecuta DENTRO de la infraestructura de
// Supabase, cuyo runtime inyecta automáticamente SUPABASE_URL y
// SUPABASE_SERVICE_ROLE_KEY del propio proyecto. Las credenciales ya
// viven aquí; nadie las ve, nadie las teclea, no hay DNS que falle.
//
// QUÉ HACE (en una invocación, con simulacro por defecto):
//   1. Exige la cabecera x-semilla-secret (secreto de función
//      SEMILLA_IMPORT_SECRET, fijado en el panel de Supabase; nunca en
//      el código ni en la incidencia). Sin ella: 401 y cero acciones.
//   2. Lee las 100 identidades y sus contenidos de la tabla de staging
//      real de ChatGPT: gyste_private.seed_import_stage
//      (kind / seed_id / payload JSONB).
//   3. Crea las identidades Auth con la API administrativa: correo
//      determinista <username>@demo.gyste.local (ningún correo de
//      terceros), contraseña aleatoria generada en el servidor que
//      NUNCA se guarda, se registra ni se devuelve, y —clave de la
//      integración— app_metadata { gyste_seed: 'true',
//      gyste_seed_id: '<seed_id>' }. La atribución viaja SOLO en
//      app_metadata (la escribe la API admin; un usuario no puede
//      tocarla). En user_metadata no va NINGUNA marca de atribución:
//      el propio usuario puede escribirla y jamás es prueba de nada
//      (regla literal del borrador de ChatGPT).
//   4. El perfil en gyste_profiles NO lo crea esta función: lo crea
//      atómicamente el disparador public.gyste_create_profile() del
//      borrador de ChatGPT cuando nace la identidad, si y solo si la
//      app_metadata coincide con un registro exacto del staging y el
//      correo es el esperado; si la atribución no verifica, el
//      disparador lanza excepción y el alta entera se revierte
//      (fail-closed). Esta función VERIFICA cada perfil tras el alta
//      (existe, is_demo = true, username coincidente — el preflight
//      del importador de ChatGPT) y registra el mapa
//      staging -> Auth en gyste_seed_id_map. Sin perfil verificado,
//      ese autor no publica contenidos ni enlaza foto.
//      NOTA SOBRE EL BORRADOR: tal como ChatGPT lo escribió, el
//      disparador añadiría « · Virtual» al display_name de los
//      personales y un prefijo «Personaje virtual de GYSTE. » a las
//      bios: eso es identificación VISIBLE y contradice la decisión
//      expresa y final de Jorge. La integración adopta el mecanismo
//      entero EXCEPTO esa mutación de nombre/bio, que deben quedar
//      exactamente como vienen en el staging (ver INTEGRACION_ALTA.md,
//      incompatibilidad INC-6). El borrador sigue marcado por su autor
//      como DRAFT, NOT DEPLOYED: la corrección es suya antes de
//      desplegarlo.
//   5. Publica publicaciones e historias del staging con la autoría
//      reasignada vía el mapa, con el id determinista de la semilla
//      (anti-duplicados: si el id ya existe, se salta). En posts solo
//      se escriben columnas confirmadas (is_virtual_author, creada
//      por la migración de ChatGPT); la v01 escribía además
//      posts.is_demo, columna NO confirmada: retirada.
//   6. Descarga el ZIP de fotos (URL recibida en la petición; la
//      conexión servidor -> ZIP ya está comprobada), sube cada foto al
//      bucket gyste-profile-images como semilla/<archivo> sin
//      sobrescribir, y enlaza avatar_url solo en perfiles is_demo
//      verificados con el campo vacío (las reglas del importador
//      corregido por ChatGPT).
//   7. Devuelve un informe JSON con conteos y errores por elemento.
//      Sin secretos y sin contraseñas.
//
// MODO DE USO:
//   Simulacro (no escribe nada):  { "ejecutar": false, "zip_url": "..." }
//   Ejecución real:               { "ejecutar": true,  "zip_url": "..." }
//   Por fases:                    { "ejecutar": true, "fase": "fotos", "zip_url": "..." }
//   Fases: todo | identidades | contenidos | fotos.
//   Si la plataforma corta una invocación larga, vuelve a invocar:
//   todo es idempotente y la operación se reanuda donde quedó.
//
// ESTADO DE ESTE ARCHIVO: escrito y revisado, NO ejecutado en este
// entorno (no hay runtime Deno ni credenciales de Supabase en él, por
// diseño). La lógica de decisión vive en nucleo-semilla-v02.mjs,
// probada con node --test (ver INTEGRACION_ALTA.md). El despliegue y
// la primera invocación en simulacro los hace ChatGPT (Vía A) o Jorge
// desde su teléfono (Vía B), según el PROCEDIMIENTO_EJECUCION.md del
// paquete gyste-semilla-ejecucion.
//
// Dependencias externas (las únicas):
//   - @supabase/supabase-js (esm.sh): cliente oficial.
//   - fflate (esm.sh): descompresión del ZIP en memoria. Riesgo: es la
//     única pieza no oficial; si esm.sh no responde, la fase de fotos
//     falla con error anotado y el resto de fases no se ve afectado.

// deno-lint-ignore-file no-explicit-any
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { unzipSync } from 'https://esm.sh/fflate@0.8.2';
import {
  BUCKET_AVATARES,
  correoDe,
  construirInforme,
  metadatosAlta,
  planificar,
  validarPeticion,
  verificarPerfilAlta,
} from './nucleo-semilla-v02.mjs';

// ======================================================================
// CONFIGURACIÓN DEL STAGING — ESQUEMA REAL (confirmado por ChatGPT)
// ----------------------------------------------------------------------
// El borrador de ChatGPT (commit 970b982) revela el esquema real de su
// migración gyste_seed_staging_and_attribution: la tabla es
// gyste_private.seed_import_stage, con columnas kind / seed_id /
// payload (JSONB que refleja datos/semilla.json: username,
// display_name, tipo, biografia, avatar, is_demo). Su disparador busca
// kind = 'profile' (en inglés) y seed_id comparado como texto.
// Quedan A CONFIRMAR solo los valores de kind para publicaciones e
// historias (su borrador solo muestra 'profile'): si difieren, se
// ajustan aquí y en leerStaging(); el núcleo no cambia (pregunta Q4).
// OJO: leer una tabla del esquema gyste_private vía PostgREST exige
// que ese esquema esté expuesto a la API para el rol de servicio; si
// no lo está, ChatGPT debe exponerlo o dar una RPC SECURITY DEFINER
// de lectura (pregunta Q7 de INTEGRACION_ALTA.md).
// ======================================================================
const CONFIG_STAGING = {
  esquema: 'gyste_private',
  tabla: 'seed_import_stage',
  colTipo: 'kind', // 'profile' confirmado; contenidos a confirmar
  colSeedId: 'seed_id',
  colPayload: 'payload', // JSONB con la forma de la semilla
  valoresTipo: { perfil: 'profile', publicacion: 'publicacion', historia: 'historia' },
};

// Tablas y columnas de destino. user_id como PK de gyste_profiles está
// confirmado por ChatGPT en Supabase vivo. posts.is_virtual_author lo
// creó su migración. El nombre de la tabla de historias y sus columnas
// de texto/encuesta quedan a confirmar (pregunta Q4 del procedimiento).
const CONFIG_DESTINO = {
  tablaPerfiles: 'gyste_profiles',
  tablaPosts: 'posts',
  tablaHistorias: 'gyste_stories', // a confirmar
};

const INTENTOS_ZIP = 3;

// ======================================================================
// Utilidades
// ======================================================================

function respuestaJson(datos: unknown, estado = 200): Response {
  return new Response(JSON.stringify(datos, null, 2), {
    status: estado,
    headers: { 'Content-Type': 'application/json' },
  });
}

function generarContrasena(): string {
  // Aleatoria, de un solo uso interno: NUNCA se guarda ni se devuelve.
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', 'x').replaceAll('/', 'y').replaceAll('=', 'z') + 'A1!';
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

function enLotes<T>(lista: T[], tamano: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) lotes.push(lista.slice(i, i + tamano));
  return lotes;
}

// ======================================================================
// Lectura del staging (única pieza que depende del esquema real)
// ======================================================================

async function leerStaging(supabase: any) {
  const { data, error } = await supabase
    .schema(CONFIG_STAGING.esquema)
    .from(CONFIG_STAGING.tabla)
    .select('*')
    .limit(1000);
  if (error) {
    throw new Error(
      `No se pudo leer la tabla de staging «${CONFIG_STAGING.esquema}.${CONFIG_STAGING.tabla}»: ${error.message}. ` +
      'Si el error es de esquema no expuesto, hace falta exponer gyste_private a la API para el rol de servicio o una RPC de lectura (pregunta Q7).',
    );
  }
  const perfiles: any[] = [];
  const publicaciones: any[] = [];
  const historias: any[] = [];
  for (const fila of data ?? []) {
    const payload = fila[CONFIG_STAGING.colPayload] ?? fila;
    const seedId = String(fila[CONFIG_STAGING.colSeedId] ?? payload.id);
    const tipo = fila[CONFIG_STAGING.colTipo];
    if (tipo === CONFIG_STAGING.valoresTipo.perfil) {
      perfiles.push({
        seed_id: seedId,
        username: payload.username,
        display_name: payload.display_name,
        tipo: payload.tipo,
        avatar: payload.avatar,
      });
    } else if (tipo === CONFIG_STAGING.valoresTipo.publicacion) {
      publicaciones.push({
        seed_id: seedId,
        author_seed_id: payload.author_id,
        content: payload.content,
        created_at: payload.created_at,
      });
    } else if (tipo === CONFIG_STAGING.valoresTipo.historia) {
      historias.push({
        seed_id: seedId,
        author_seed_id: payload.author_id,
        texto: payload.texto,
        encuesta: payload.encuesta,
        creada_hace_horas: payload.creada_hace_horas,
        duracion_horas: payload.duracion_horas,
      });
    }
  }
  return { perfiles, publicaciones, historias };
}

// ======================================================================
// Lectura del estado actual (para que el núcleo decida con idempotencia)
// ======================================================================

async function leerAuthPorCorreo(supabase: any): Promise<Map<string, string>> {
  const porCorreo = new Map<string, string>();
  let pagina = 1;
  for (;;) {
    const { data, error } = await supabase.auth.admin.listUsers({ page: pagina, perPage: 1000 });
    if (error) throw new Error(`listUsers falló: ${error.message}`);
    for (const u of data.users) {
      if (u.email) porCorreo.set(u.email.toLowerCase(), u.id);
    }
    if (data.users.length < 1000) break;
    pagina++;
  }
  return porCorreo;
}

async function leerMapa(supabase: any): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from('gyste_seed_id_map')
    .select('seed_kind, seed_id, auth_user_id')
    .eq('seed_kind', 'perfil');
  if (error) {
    throw new Error(
      `No se pudo leer gyste_seed_id_map: ${error.message}. ` +
      'Aplica primero el SQL sql/gyste-seed-id-map-v01.sql de este paquete.',
    );
  }
  const mapa = new Map<string, string>();
  for (const fila of data ?? []) {
    if (fila.auth_user_id) mapa.set(fila.seed_id, fila.auth_user_id);
  }
  return mapa;
}

async function leerPerfilesDestino(supabase: any, authIds: string[]) {
  const perfiles = new Map<string, any>();
  for (const lote of enLotes(authIds, 100)) {
    if (lote.length === 0) continue;
    const { data, error } = await supabase
      .from(CONFIG_DESTINO.tablaPerfiles)
      .select('user_id, is_demo, avatar_url, username')
      .in('user_id', lote);
    if (error) throw new Error(`Lectura de perfiles falló: ${error.message}`);
    for (const fila of data ?? []) perfiles.set(fila.user_id, fila);
  }
  return perfiles;
}

async function leerContenidosDestino(supabase: any, tabla: string, ids: string[]) {
  const porId = new Map<string, string>();
  for (const lote of enLotes(ids, 100)) {
    if (lote.length === 0) continue;
    const { data, error } = await supabase.from(tabla).select('id, user_id').in('id', lote);
    if (error) throw new Error(`Lectura de ${tabla} falló: ${error.message}`);
    for (const fila of data ?? []) porId.set(fila.id, fila.user_id);
  }
  return porId;
}

async function leerObjetosStorage(supabase: any): Promise<Set<string>> {
  const { data, error } = await supabase.storage
    .from(BUCKET_AVATARES)
    .list('semilla', { limit: 1000 });
  if (error) throw new Error(`Listado del bucket falló: ${error.message}`);
  return new Set((data ?? []).map((o: any) => `semilla/${o.name}`));
}

// ======================================================================
// Creación de identidades Auth (API administrativa)
// ----------------------------------------------------------------------
// La atribución viaja en app_metadata (metadatosAlta del núcleo): es
// lo que el disparador de ChatGPT comprueba contra el staging y el
// correo. En user_metadata no va ninguna marca: el usuario puede
// escribirla y «jamás es prueba» (su regla literal).
// Se intenta crear con el UUID determinista de la semilla como id
// (POST /auth/v1/admin/users acepta el campo id en GoTrue): si la
// instancia lo acepta, los UUID de Auth coinciden con los de la semilla
// y el importador CLI corregido por ChatGPT (que clavea por user_id =
// id de la semilla) también queda operativo sin cambios. Si lo rechaza,
// degradación automática: se crea sin id y el mapa gyste_seed_id_map
// hace de puente. En ambos casos manda el UUID real que devuelve la
// API, y el disparador crea el perfil con ese UUID (new.id), así que
// la integración NO depende de que el id determinista sea aceptado
// (pregunta Q6: resuelta por el diseño de ChatGPT).
// Si la atribución no verifica (sin registro exacto en el staging o
// correo distinto), el disparador lanza excepción dentro de la
// creación y esta llamada devuelve error: no nace ni la identidad ni
// el perfil. Fail-closed de extremo a extremo.
// ======================================================================

async function crearIdentidad(supabaseUrl: string, serviceKey: string, perfil: any): Promise<string> {
  const correo = correoDe(perfil.username);
  const cuerpoBase = {
    email: correo,
    password: generarContrasena(),
    email_confirm: true,
    app_metadata: metadatosAlta(perfil).app_metadata,
  };
  const cabeceras = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };
  const intentar = async (cuerpo: Record<string, unknown>) => {
    const res = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
      method: 'POST',
      headers: cabeceras,
      body: JSON.stringify(cuerpo),
    });
    const datos = await res.json().catch(() => ({}));
    return { ok: res.ok, datos };
  };
  let r = await intentar({ id: perfil.seed_id, ...cuerpoBase });
  if (!r.ok) r = await intentar(cuerpoBase);
  if (!r.ok || !r.datos?.id) {
    throw new Error(`Auth no creó ${correo}: ${r.datos?.msg ?? r.datos?.message ?? 'respuesta inesperada'}`);
  }
  return r.datos.id as string;
}

// ======================================================================
// Descarga y descompresión del ZIP (fase de fotos)
// ======================================================================

async function descargarZip(zipUrl: string): Promise<Record<string, Uint8Array>> {
  let ultimoError: unknown = null;
  for (let intento = 1; intento <= INTENTOS_ZIP; intento++) {
    try {
      const res = await fetch(zipUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      const archivos = unzipSync(bytes);
      const normalizados: Record<string, Uint8Array> = {};
      for (const [ruta, datos] of Object.entries(archivos)) {
        normalizados[ruta.replace(/^\.\//, '')] = datos;
      }
      return normalizados;
    } catch (err) {
      ultimoError = err;
      if (intento < INTENTOS_ZIP) await dormir(1000 * intento);
    }
  }
  throw new Error(`Descarga del ZIP falló tras ${INTENTOS_ZIP} intentos: ${(ultimoError as Error).message}`);
}

function tipoContenido(nombre: string): string {
  return nombre.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
}

function urlPublica(supabaseUrl: string, destino: string): string {
  return `${supabaseUrl}/storage/v1/object/public/${BUCKET_AVATARES}/${destino}`;
}

// ======================================================================
// La función
// ======================================================================

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return respuestaJson({ error: 'Usa POST con el cuerpo JSON documentado.' }, 405);
  }
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const secreto = Deno.env.get('SEMILLA_IMPORT_SECRET') ?? '';

  let cuerpo: any = {};
  try {
    cuerpo = await req.json();
  } catch {
    return respuestaJson({ error: 'El cuerpo no es JSON válido.' }, 400);
  }

  const cabeceras: Record<string, string> = {};
  req.headers.forEach((valor, clave) => { cabeceras[clave.toLowerCase()] = valor; });
  const validacion = validarPeticion({ cabeceras, cuerpo, secretoEsperado: secreto });
  if (!validacion.ok) {
    return respuestaJson({ error: validacion.motivo }, validacion.estado);
  }
  const { ejecutar, zipUrl, fase } = validacion;

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    // ---- Leer estado -------------------------------------------------
    const staging = await leerStaging(supabase);
    if (staging.perfiles.length !== 100) {
      return respuestaJson({
        error: `El staging debería tener 100 perfiles y se leyeron ${staging.perfiles.length}. ` +
          'No se ejecuta nada: revisa CONFIG_STAGING (kinds de contenidos sin confirmar, pregunta Q4).',
      }, 422);
    }
    const authPorCorreo = await leerAuthPorCorreo(supabase);
    const mapa = await leerMapa(supabase);
    const authConocidos = [...new Set([...authPorCorreo.values(), ...mapa.values()])];
    const perfilesDestino = await leerPerfilesDestino(supabase, authConocidos);
    const postsDestino = await leerContenidosDestino(
      supabase, CONFIG_DESTINO.tablaPosts, staging.publicaciones.map((p: any) => p.seed_id));
    const historiasDestino = await leerContenidosDestino(
      supabase, CONFIG_DESTINO.tablaHistorias, staging.historias.map((h: any) => h.seed_id));
    const objetosStorage = await leerObjetosStorage(supabase);

    // ---- Planificar (núcleo puro) ------------------------------------
    const { acciones, avisos } = planificar({
      perfiles: staging.perfiles,
      publicaciones: staging.publicaciones,
      historias: staging.historias,
      mapa, authPorCorreo, perfilesDestino, postsDestino, historiasDestino,
      objetosStorage, fase, ejecutar,
    });

    const errores: Array<{ elemento: string; error: string }> = [];
    const anotar = (elemento: string, err: unknown) =>
      errores.push({ elemento, error: err instanceof Error ? err.message : String(err) });

    if (!ejecutar) {
      // Simulacro: solo lecturas. El informe dice todo lo que se haría.
      return respuestaJson(construirInforme({ acciones, avisos, errores, ejecutar, fase }));
    }

    // ---- Ejecutar -----------------------------------------------------
    // UUID real de Auth por seed_id de perfil (se rellena al crear).
    const authFinal = new Map<string, string>();
    for (const a of acciones) {
      if (a.tipo === 'identidad' && a.decision === 'reutilizar') {
        authFinal.set(a.seed_id, a.auth_user_id);
      }
    }
    const perfilPorSeed = new Map(staging.perfiles.map((p: any) => [p.seed_id, p]));

    // 1) Identidades + mapa
    for (const a of acciones.filter((x: any) => x.tipo === 'identidad')) {
      try {
        let authId = a.auth_user_id as string | null;
        if (a.decision === 'crear') {
          authId = await crearIdentidad(supabaseUrl, serviceKey, perfilPorSeed.get(a.seed_id));
        }
        if (!authId) throw new Error('Sin UUID de Auth tras la creación.');
        authFinal.set(a.seed_id, authId);
        if (a.registrar_mapa || a.decision === 'crear') {
          const { error } = await supabase.from('gyste_seed_id_map').upsert({
            seed_kind: 'perfil', seed_id: a.seed_id, auth_user_id: authId,
            dest_id: authId, updated_at: new Date().toISOString(),
          }, { onConflict: 'seed_kind,seed_id' });
          if (error) throw new Error(`Mapa: ${error.message}`);
        }
      } catch (err) {
        anotar(`identidad ${a.username}`, err);
      }
    }

    // 2) Perfiles: SOLO verificación (v02). Los perfiles los crea el
    //    disparador de ChatGPT al nacer cada identidad; esta función no
    //    inserta ni actualiza gyste_profiles. Se construye el conjunto
    //    de autores verificados: sin estar en él, un autor no publica
    //    contenidos ni enlaza foto (fail-closed, preflight de ChatGPT).
    const autoresVerificados = new Set<string>();
    for (const a of acciones.filter((x: any) => x.tipo === 'perfil' && x.decision === 'verificado')) {
      autoresVerificados.add(a.seed_id);
    }
    for (const a of acciones.filter((x: any) => x.tipo === 'perfil' && x.decision === 'pendiente_disparador')) {
      const authId = authFinal.get(a.seed_id) ?? a.auth_user_id;
      if (!authId) { anotar(`perfil ${a.username}`, new Error('Sin identidad Auth resuelta.')); continue; }
      try {
        const destino = await leerPerfilesDestino(supabase, [authId]);
        const fila = destino.get(authId) ?? null;
        const v = verificarPerfilAlta({ destino: fila, usernameEsperado: a.username });
        if (!v.ok) throw new Error(v.motivo);
        autoresVerificados.add(a.seed_id);
      } catch (err) {
        anotar(`perfil ${a.username}`, err);
      }
    }
    const autorVerificado = (seedId: string) => autoresVerificados.has(seedId);

    // 3) Contenidos (id determinista de la semilla: anti-duplicados)
    const pubPorSeed = new Map(staging.publicaciones.map((p: any) => [p.seed_id, p]));
    for (const a of acciones.filter((x: any) => x.tipo === 'publicacion' && x.decision === 'publicar')) {
      if (!autorVerificado(a.author_seed_id)) { anotar(`publicación ${a.seed_id}`, new Error('Autor no verificado tras el alta; no se publica.')); continue; }
      const authId = authFinal.get(a.author_seed_id) ?? a.auth_user_id;
      if (!authId) { anotar(`publicación ${a.seed_id}`, new Error('Autor sin identidad resuelta.')); continue; }
      const pub = pubPorSeed.get(a.seed_id);
      try {
        const { error } = await supabase.from(CONFIG_DESTINO.tablaPosts).insert({
          id: a.seed_id,
          user_id: authId,
          content: pub.content,
          created_at: pub.created_at,
          // Solo columnas confirmadas: is_virtual_author la creó la
          // migración de ChatGPT. posts.is_demo NO está confirmada
          // (la v01 la escribía: retirada, ver INC-5).
          is_virtual_author: true,
        });
        if (error && !/duplicate|already exists/i.test(error.message)) throw new Error(error.message);
        await supabase.from('gyste_seed_id_map').upsert({
          seed_kind: 'publicacion', seed_id: a.seed_id, auth_user_id: authId,
          dest_id: a.seed_id, updated_at: new Date().toISOString(),
        }, { onConflict: 'seed_kind,seed_id' });
      } catch (err) {
        anotar(`publicación ${a.seed_id}`, err);
      }
    }
    const hisPorSeed = new Map(staging.historias.map((h: any) => [h.seed_id, h]));
    for (const a of acciones.filter((x: any) => x.tipo === 'historia' && x.decision === 'publicar')) {
      if (!autorVerificado(a.author_seed_id)) { anotar(`historia ${a.seed_id}`, new Error('Autor no verificado tras el alta; no se publica.')); continue; }
      const authId = authFinal.get(a.author_seed_id) ?? a.auth_user_id;
      if (!authId) { anotar(`historia ${a.seed_id}`, new Error('Autor sin identidad resuelta.')); continue; }
      const h = hisPorSeed.get(a.seed_id);
      try {
        // Las marcas de fecha son relativas: la historia nace fresca en
        // el momento de publicarla (corrección ya aplicada a la semilla).
        const ahora = Date.now();
        const creada = new Date(ahora - (h.creada_hace_horas ?? 1) * 3600_000);
        const expira = new Date(creada.getTime() + (h.duracion_horas ?? 24) * 3600_000);
        const { error } = await supabase.from(CONFIG_DESTINO.tablaHistorias).insert({
          id: a.seed_id,
          user_id: authId,
          texto: h.texto,
          encuesta: h.encuesta,
          created_at: creada.toISOString(),
          expires_at: expira.toISOString(),
          is_demo: true,
        });
        if (error && !/duplicate|already exists/i.test(error.message)) throw new Error(error.message);
        await supabase.from('gyste_seed_id_map').upsert({
          seed_kind: 'historia', seed_id: a.seed_id, auth_user_id: authId,
          dest_id: a.seed_id, updated_at: new Date().toISOString(),
        }, { onConflict: 'seed_kind,seed_id' });
      } catch (err) {
        anotar(`historia ${a.seed_id}`, err);
      }
    }

    // 4) Fotos: descarga del ZIP, subida sin sobrescritura y enlace
    const subidas = acciones.filter((x: any) => x.tipo === 'foto_subida');
    const hayQueSubir = subidas.some((x: any) => x.decision === 'subir');
    let archivosZip: Record<string, Uint8Array> | null = null;
    if (hayQueSubir && zipUrl) {
      try {
        archivosZip = await descargarZip(zipUrl);
      } catch (err) {
        anotar('descarga del ZIP', err);
      }
    }
    for (const a of subidas) {
      if (a.decision !== 'subir') continue;
      if (!archivosZip) { anotar(`foto ${a.username}`, new Error('ZIP no disponible; subida omitida.')); continue; }
      try {
        let bytes: Uint8Array | undefined;
        for (const candidata of a.entradas_zip) {
          if (archivosZip[candidata]) { bytes = archivosZip[candidata]; break; }
        }
        if (!bytes) throw new Error(`Ninguna entrada del ZIP coincide con ${a.entradas_zip.join(' | ')}`);
        const { error } = await supabase.storage
          .from(BUCKET_AVATARES)
          .upload(a.destino, bytes, { upsert: false, contentType: tipoContenido(a.destino) });
        if (error && !/already exists|duplicate/i.test(error.message)) throw new Error(error.message);
      } catch (err) {
        anotar(`foto ${a.username}`, err);
      }
    }
    for (const a of acciones.filter((x: any) => x.tipo === 'foto_enlace' && x.decision === 'enlazar')) {
      if (!autorVerificado(a.seed_id)) { anotar(`enlace ${a.username}`, new Error('Autor no verificado tras el alta; no se enlaza.')); continue; }
      const authId = authFinal.get(a.seed_id) ?? a.auth_user_id;
      if (!authId) { anotar(`enlace ${a.username}`, new Error('Sin identidad Auth resuelta.')); continue; }
      try {
        // Doble barrera, igual que el importador corregido por ChatGPT:
        // solo is_demo y solo si avatar_url está vacío.
        const { data, error } = await supabase.from(CONFIG_DESTINO.tablaPerfiles)
          .update({ avatar_url: urlPublica(supabaseUrl, a.destino) })
          .eq('user_id', authId)
          .eq('is_demo', true)
          .or('avatar_url.is.null,avatar_url.eq.')
          .select('user_id');
        if (error) throw new Error(error.message);
        if (!data || data.length !== 1) {
          anotar(`enlace ${a.username}`, new Error(`El enlace devolvió ${data?.length ?? 0} filas; no se da por enlazado.`));
        }
      } catch (err) {
        anotar(`enlace ${a.username}`, err);
      }
    }

    const informe = construirInforme({ acciones, avisos, errores, ejecutar, fase });
    return respuestaJson(informe, errores.length > 0 ? 207 : 200);
  } catch (err) {
    // Error global (lectura de estado, etc.): no se ha escrito nada que
    // no sea idempotente; se puede volver a invocar tras corregirlo.
    return respuestaJson({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
