// gyste-sugerencias-v01.mjs
//
// «Personas que quizá conozcas» para GYSTE (paquete r103).
//
// Qué hace: sugiere personas seguidas por gente a la que tú ya sigues
// (amigos de amigos), ordenadas por número de conexiones comunes.
//
// Modelo de datos (verificado leyendo el cliente de producción
// r98/r99, index.html; ver INSTRUCCIONES_CHATGPT.md del paquete):
//   - gyste_follows(follower_id, followed_id): seguir es
//     insert({follower_id, followed_id}) y dejar de seguir es
//     delete() con eq en ambas columnas (follow(), r99 línea 3990).
//   - gyste_blocks(blocker_id, blocked_id): el cliente solo lee la
//     dirección blocker_id = yo (a quién bloqueé yo, r99 línea 2700).
//     La dirección contraria (quién me bloqueó a mí) NO la lee ningún
//     código del cliente: puede fallar por RLS. Este módulo la intenta
//     y, si falla, sigue solo con los bloqueos propios y lo dice
//     (receivedBlocksAvailable = false). No se inventa el resultado.
//   - gyste_profiles(user_id, display_name, username, avatar_url,
//     bio): las mismas columnas que pinta peopleHTML (r99 línea 3969).
//
// Sin conexiones comunes NO se inventan sugerencias: la lista sale
// vacía. No hay relleno con «perfiles recientes» porque el cliente no
// ofrece ninguna consulta de ese tipo.
//
// La lógica de cálculo (computeSuggestions) es pura y está probada con
// node --test (tests/sugerencias-r103.test.mjs). El cargador
// (loadSuggestions) usa el mismo cliente Supabase de la app (el objeto
// `db` global) con los mismos patrones de consulta que ya usa
// index.html. El montaje (mountGysteSuggestions) pinta con la función
// peopleHTML de index.html y enlaza con su bindPeople(), así que el
// botón «Seguir» reutiliza la función follow() existente, sin duplicar
// lógica de seguimiento.

export const SUGGESTIONS_LIMIT = 10;

// La app limita sus listas de personas a 100 (lista de seguidos del
// perfil, r99 línea 4105): el grafo de segundo grado se calcula como
// máximo desde 100 personas seguidas, y la consulta trae como máximo
// 2.000 filas. Son topes de este módulo, no datos del servidor.
const MAX_GRAPH_SOURCES = 100;
const MAX_SECOND_DEGREE_ROWS = 2000;

/**
 * Lógica pura de sugerencias.
 *
 * @param {object} input
 * @param {string} input.uid - Mi identificador.
 * @param {Iterable<string>} input.followingIds - Personas que sigo.
 * @param {Array<{follower_id:string, followed_id:string}>} input.secondDegreeRows
 *   Filas de gyste_follows de la gente que sigo (follower_id = persona
 *   que sigo, followed_id = a quién sigue ella).
 * @param {Iterable<string>} input.blockedIds - Unión de bloqueados por
 *   mí y de personas que me bloquearon (si se conocen).
 * @param {number} [input.limit] - Máximo de sugerencias (defecto 10).
 * @returns {Array<{user_id:string, mutuals:number, via:string[]}>}
 *   Ordenado por conexiones comunes descendente; desempate estable
 *   por user_id. `via` lista las personas que sigo que siguen al
 *   candidato (las conexiones comunes).
 */
export function computeSuggestions({uid, followingIds, secondDegreeRows, blockedIds, limit = SUGGESTIONS_LIMIT} = {}) {
  const following = new Set(followingIds || []);
  const blocked = new Set(blockedIds || []);
  const byCandidate = new Map();
  for (const row of secondDegreeRows || []) {
    const from = row && row.follower_id;
    const to = row && row.followed_id;
    if (!from || !to) continue;
    if (!following.has(from)) continue; // solo aristas desde gente que sigo
    if (to === uid) continue; // nunca yo mismo
    if (following.has(to)) continue; // nunca alguien a quien ya sigo
    if (blocked.has(to)) continue; // nunca bloqueados, en ningún sentido
    let entry = byCandidate.get(to);
    if (!entry) {
      entry = {user_id: to, via: new Set()};
      byCandidate.set(to, entry);
    }
    entry.via.add(from); // el Set evita contar dos veces la misma arista
  }
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : SUGGESTIONS_LIMIT;
  return [...byCandidate.values()]
    .map((entry) => ({user_id: entry.user_id, mutuals: entry.via.size, via: [...entry.via]}))
    .sort((a, b) => b.mutuals - a.mutuals || (a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0))
    .slice(0, max);
}

/**
 * Carga las sugerencias desde Supabase con los patrones de la app.
 * Lanza el error de la consulta principal si alguna falla (el montaje
 * lo captura y muestra un aviso). La única excepción es la lectura de
 * bloqueos recibidos: si falla (RLS), no lanza; marca
 * receivedBlocksAvailable = false y sigue con los bloqueos propios.
 *
 * @param {object} db - Cliente Supabase de la app (global `db`).
 * @param {string} uid - Mi identificador.
 * @returns {Promise<{suggestions:Array, profiles:Array, followingCount:number, receivedBlocksAvailable:boolean}>}
 *   `profiles` son las filas de gyste_profiles en el mismo orden que
 *   `suggestions` (puede ser más corta si algún perfil no es visible).
 */
export async function loadSuggestions(db, uid, {limit = SUGGESTIONS_LIMIT} = {}) {
  const result = {suggestions: [], profiles: [], followingCount: 0, receivedBlocksAvailable: true};
  if (!db || !uid) return result;

  // 1) A quién sigo: el mismo patrón que readFollowing() (r99 línea 1579).
  const followingResult = await db.from("gyste_follows").select("followed_id").eq("follower_id", uid);
  if (followingResult.error) throw followingResult.error;
  const followingIds = [...new Set((followingResult.data || []).map((x) => x.followed_id).filter(Boolean))];
  result.followingCount = followingIds.length;
  if (!followingIds.length) return result;

  // 2) Bloqueos. Dirección propia: patrón del centro de seguridad
  // (r99 línea 2700). Dirección recibida: no la lee el cliente; se
  // intenta y, si la base la deniega, se degrada sin inventar.
  const blocked = new Set();
  const mineResult = await db.from("gyste_blocks").select("blocked_id").eq("blocker_id", uid);
  if (mineResult.error) throw mineResult.error;
  (mineResult.data || []).forEach((x) => { if (x.blocked_id) blocked.add(x.blocked_id); });
  try {
    const receivedResult = await db.from("gyste_blocks").select("blocker_id").eq("blocked_id", uid);
    if (receivedResult.error) result.receivedBlocksAvailable = false;
    else (receivedResult.data || []).forEach((x) => { if (x.blocker_id) blocked.add(x.blocker_id); });
  } catch {
    result.receivedBlocksAvailable = false;
  }

  // 3) Segundo grado: a quién sigue la gente que sigo. Seleccionar
  // follower_id y followed_id es el patrón de la comprobación mutua
  // del perfil de miembro (r99 línea 3939).
  const secondResult = await db
    .from("gyste_follows")
    .select("follower_id,followed_id")
    .in("follower_id", followingIds.slice(0, MAX_GRAPH_SOURCES))
    .limit(MAX_SECOND_DEGREE_ROWS);
  if (secondResult.error) throw secondResult.error;

  const suggestions = computeSuggestions({
    uid,
    followingIds,
    secondDegreeRows: secondResult.data || [],
    blockedIds: blocked,
    limit,
  });
  result.suggestions = suggestions;
  if (!suggestions.length) return result;

  // 4) Perfiles de los candidatos, con las columnas que pinta
  // peopleHTML (patrón .in("user_id", ids) de r99 líneas 2649/3153).
  const ids = suggestions.map((s) => s.user_id);
  const profilesResult = await db
    .from("gyste_profiles")
    .select("user_id,display_name,username,avatar_url,bio")
    .in("user_id", ids);
  if (profilesResult.error) throw profilesResult.error;
  const byId = new Map((profilesResult.data || []).map((p) => [p.user_id, p]));
  result.profiles = ids.map((id) => byId.get(id)).filter(Boolean);
  return result;
}

/**
 * Monta la sección de sugerencias dentro de Explorar.
 *
 * @param {object} options
 * @param {object} options.db - Cliente Supabase de la app.
 * @param {string} options.uid - Mi identificador.
 * @param {Element} options.host - Contenedor de las tarjetas.
 * @param {Element|null} [options.status] - Elemento de estado (role=status).
 * @param {() => boolean} [options.valid] - Guarda de la vista (la
 *   `valid()` de exploreView): si devuelve false, no se toca el DOM.
 * @param {(list:Array) => string} options.renderPeople - peopleHTML de index.html.
 * @param {() => void} options.bindPeople - bindPeople de index.html:
 *   enlaza data-follow → follow(), data-member-profile, data-chat y
 *   el botón de bloquear, igual que en los resultados de búsqueda.
 */
export async function mountGysteSuggestions({db, uid, host, status = null, valid = () => true, renderPeople, bindPeople} = {}) {
  if (!db || !uid || !host || typeof renderPeople !== "function" || typeof bindPeople !== "function") {
    return {mounted: false, reason: "options"};
  }
  let outcome;
  try {
    outcome = await loadSuggestions(db, uid);
  } catch {
    if (valid() && status) status.textContent = "No se pudieron cargar las sugerencias.";
    return {mounted: false, reason: "load"};
  }
  if (!valid()) return {mounted: false, reason: "stale"};
  if (!outcome.profiles.length) {
    host.innerHTML = "";
    if (status) {
      status.textContent = outcome.followingCount
        ? "Todavía no hay sugerencias: las personas que sigues aún no siguen a nadie nuevo para ti."
        : "Sigue a algunas personas y aquí aparecerán sugerencias basadas en vuestras conexiones.";
    }
    return {mounted: true, count: 0, receivedBlocksAvailable: outcome.receivedBlocksAvailable};
  }
  host.innerHTML = renderPeople(outcome.profiles);
  bindPeople();
  if (status) status.textContent = "Personas seguidas por gente a la que sigues.";
  return {mounted: true, count: outcome.profiles.length, receivedBlocksAvailable: outcome.receivedBlocksAvailable};
}
