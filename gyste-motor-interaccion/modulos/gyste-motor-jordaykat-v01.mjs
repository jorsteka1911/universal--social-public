// MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Adaptador
// a JORDAYKAT AI.
//
// Contrato REAL leído de ~/workspace/jordaykat/api/server.py y
// ~/workspace/jordaykat/api_core.py (no se inventa ningún endpoint):
//   - La API FastAPI expone rutas POST de un segmento: /{route}.
//   - POST /ask    cuerpo JSON { question: string, authorized?: bool }
//                  cabecera  Authorization: Bearer <token>
//                  → el motor devuelve un objeto con `answer` (texto).
//   - POST /greet  mismo esquema de autenticación → { ok, answer, ... }.
//   - GET  /health → { ok: true, version } (sin token).
//   - Sin token válido, la API responde { ok:false, reason }.
//
// Estado real a 2026-12-09: JORDAYKAT aún NO tiene URL pública (el
// redespliegue en Vercel con la configuración corregida está
// pendiente de ChatGPT). Por eso este adaptador se configura por
// variables de entorno (JORDAYKAT_BASE_URL, JORDAYKAT_TOKEN) y,
// mientras no haya configuración o la llamada falle, devuelve un
// FALLO TIPADO y el núcleo responde con el fallback determinista.
// Ningún secreto vive en el cliente ni en este repositorio: el token
// solo existe en el entorno del servidor que ejecute el motor.
//
// Este módulo NO sustituye ni modifica el motor de JORDAYKAT: es un
// cliente HTTP de su API pública, igual que cualquier otro cliente.

export const ORIGEN_JORDAYKAT = "jordaykat";

/**
 * Crea el adaptador.
 * @param {{baseUrl?:string, token?:string, timeoutMs?:number,
 *   fetchImpl?:Function}} opciones fetchImpl inyectable para pruebas.
 */
export function crearAdaptadorJordaykat(opciones = {}) {
  const baseUrl = String(opciones.baseUrl || "").replace(/\/+$/, "");
  const token = opciones.token || "";
  const timeoutMs = opciones.timeoutMs ?? 8000;
  const fetchImpl = opciones.fetchImpl || globalThis.fetch;

  const configurado = Boolean(baseUrl && token && fetchImpl);

  async function llamarRuta(ruta, cuerpo) {
    if (!configurado) {
      return { ok: false, tipo: "no_configurado" };
    }
    const ctrl = new AbortController();
    const temporizador = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(baseUrl + ruta, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(cuerpo || {}),
        signal: ctrl.signal,
      });
      if (!res.ok) return { ok: false, tipo: "http", estado: res.status };
      const datos = await res.json().catch(() => null);
      if (!datos || typeof datos.answer !== "string" || !datos.answer.trim()) {
        return {
          ok: false,
          tipo: "respuesta_invalida",
          detalle: datos?.reason || null,
        };
      }
      return { ok: true, texto: datos.answer, origen: ORIGEN_JORDAYKAT };
    } catch (e) {
      if (e && (e.name === "AbortError" || e.code === "ABORT_ERR")) {
        return { ok: false, tipo: "timeout" };
      }
      return { ok: false, tipo: "red", detalle: String(e?.message || e) };
    } finally {
      clearTimeout(temporizador);
    }
  }

  return {
    configurado,
    /** Pregunta libre al motor de JORDAYKAT (POST /ask). */
    preguntar: (pregunta) => llamarRuta("/ask", { question: String(pregunta || "") }),
    /** Saludo con memoria del propio JORDAYKAT (POST /greet). */
    saludar: () => llamarRuta("/greet", {}),
  };
}

/**
 * Función generadora lista para inyectar en el núcleo: adapta la
 * firma del adaptador a la que espera el pipeline
 * ({personalidad, mensaje, idioma, contexto}) y NUNCA lanza: todo
 * fallo vuelve como { ok:false, tipo } para que el núcleo use el
 * fallback y lo registre.
 */
export function generadorDesdeAdaptador(adaptador) {
  return async ({ personalidad, mensaje, contexto }) => {
    const historial = (contexto || [])
      .map((t) => (t.rol === "usuario" ? "Usuario: " : "Personaje: ") + t.texto)
      .join("\n");
    const pregunta =
      "Actúa como " + personalidad.display_name + ", un personaje de la " +
      "comunidad de GYSTE que conversa sobre " + personalidad.tema_nombre +
      " (" + personalidad.intereses.join(", ") + "), con un tono " +
      personalidad.voz.tono + ". No afirmes ser una persona real ni " +
      "simules presencia humana. Responde en el idioma del usuario, " +
      "de forma breve y natural.\n" +
      (historial ? "Conversación previa:\n" + historial + "\n" : "") +
      "Usuario: " + mensaje;
    try {
      return await adaptador.preguntar(pregunta);
    } catch (e) {
      return { ok: false, tipo: "excepcion", detalle: String(e?.message || e) };
    }
  };
}
