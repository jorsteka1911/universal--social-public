// MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Función de
// servidor (esqueleto, estilo Supabase Edge Function / Deno).
//
// ⚠️ NO EJECUTADO desde el entorno de Muse. Es un esqueleto de
// conexión para que ChatGPT lo revise, lo adapte a las rutas reales
// del despliegue y lo despliegue con service role. La lógica de
// decisión vive en los módulos .mjs del paquete (probados con
// node --test); esta función solo conecta: cola → núcleo → salidas.
//
// Flujo por invocación (pensado para un disparador periódico, p. ej.
// pg_cron o un cron externo que llame a la función):
//   1. Lee gyste_virtual_config (interruptor + límites).
//   2. Reclama trabajos listos de gyste_virtual_jobs (idempotentes).
//   3. Ejecuta el núcleo (procesarEvento) con el adaptador JORDAYKAT
//      configurado por entorno; si falla, el núcleo usa el fallback.
//   4. Escribe la salida en GYSTE (comentario / mensaje / post con
//      is_demo=true y, en posts, is_virtual_author=true) SOLO según
//      la decisión del núcleo.
//   5. Registra en gyste_virtual_log y marca el trabajo hecho o
//      fallido (reintentos acotados; a «muerto» al agotarlos).
//
// Secretos: NINGUNO en el código. Todo por variables de entorno del
// servidor: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// JORDAYKAT_BASE_URL, JORDAYKAT_TOKEN (estas dos últimas pueden no
// existir todavía: sin ellas el motor funciona con el fallback
// determinista, declarado limitado y NO generativo).

// @ts-nocheck — esqueleto sin tipos del proyecto; ChatGPT lo integra.
// deno-lint-ignore-file

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const JORDAYKAT_BASE_URL = Deno.env.get("JORDAYKAT_BASE_URL") ?? "";
const JORDAYKAT_TOKEN = Deno.env.get("JORDAYKAT_TOKEN") ?? "";

// Los módulos del paquete se importan desde su ubicación en el repo
// cuando ChatGPT monte la función junto a ellos (ruta a ajustar en
// el despliegue). Aquí se referencia el contrato, no una ruta viva:
//   import { procesarEvento } from "../../modulos/gyste-motor-nucleo-v01.mjs";
//   import { crearAdaptadorJordaykat, generadorDesdeAdaptador }
//     from "../../modulos/gyste-motor-jordaykat-v01.mjs";

async function supabaseRest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_ROLE,
      Authorization: `Bearer ${SERVICE_ROLE}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`Supabase REST ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

Deno.serve(async (req: Request) => {
  // Solo invocación interna (cron/servidor): exigir una cabecera
  // compartida definida por entorno; nunca exponer a clientes.
  const claveInterna = Deno.env.get("VIRTUAL_ENGINE_CRON_SECRET") ?? "";
  if (!claveInterna || req.headers.get("x-virtual-engine-key") !== claveInterna) {
    return new Response("no autorizado", { status: 401 });
  }

  // 1) Configuración e interruptor general.
  const [config] = await supabaseRest("gyste_virtual_config?id=eq.1&select=*");
  if (!config?.motor_activo) {
    return Response.json({ ok: true, nota: "motor apagado por interruptor general" });
  }

  // 2) Trabajos listos (la reclamación atómica fina —FOR UPDATE SKIP
  //    LOCKED vía RPC— la define ChatGPT contra el esquema vivo; este
  //    esqueleto lee pendientes vencidos y marca en_curso por clave).
  const listos = await supabaseRest(
    "gyste_virtual_jobs?estado=eq.pendiente&proximo_intento_en=lte.now()" +
    "&select=*&order=creado_en.asc&limit=20",
  );

  // 3) Para cada trabajo: construir el evento desde el payload,
  //    cargar personalidad (gyste_virtual_personality), bloqueos
  //    (gyste_blocks) y consentimientos/memoria, ejecutar el núcleo
  //    y aplicar la decisión:
  //      decision.accion === 'responder'  → insertar comentario o
  //        mensaje como el personaje (is_demo = true), solo en el
  //        hilo que el usuario abrió.
  //      decision.accion === 'publicar'   → insertar en posts con
  //        is_demo = true, is_virtual_author = true.
  //      decision.accion === 'bienvenida' → insertar el mensaje de
  //        bienvenida (solo existía opt-in; lo garantiza el núcleo).
  //      decision.accion === 'ninguna'    → no escribir nada.
  //    Después: gyste_virtual_log (fila de la decisión) y el trabajo
  //    a 'hecho'; ante excepción, a reintento con espera creciente
  //    (marcarFallo de gyste-motor-cola-v01.mjs) y a 'muerto' al
  //    agotar los 3 reintentos.
  //
  // El adaptador, cuando haya URL pública de JORDAYKAT:
  //   const adaptador = crearAdaptadorJordaykat({
  //     baseUrl: JORDAYKAT_BASE_URL, token: JORDAYKAT_TOKEN });
  //   const generar = generadorDesdeAdaptador(adaptador);
  // y se inyecta en procesarEvento(estado, evento, { personalidades,
  // generar }). Sin URL/token, generar devuelve no_configurado y el
  // núcleo responde con el fallback determinista.

  return Response.json({ ok: true, trabajosVistos: listos.length });
});
