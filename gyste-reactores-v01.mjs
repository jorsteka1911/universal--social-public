// gyste-reactores-v01.mjs
// Lógica pura de la vista «Quiénes reaccionaron» (publicaciones y fotos de álbum).
//
// Sin DOM, sin red, sin estado global: entran filas y salen datos de vista.
// La app (index.html) lo importa dinámicamente como "/gyste-reactores-v01.mjs"
// (mismo patrón que "/gyste-calls-v02.mjs" y "/gyste-sugerencias-v01.mjs").
// Si la importación falla, el cliente usa copias mínimas en línea con la
// misma lógica (ver el parche r109), así que un despliegue parcial nunca
// rompe ni el feed ni el panel: degrada al comportamiento anterior.
//
// Entradas (tal como las devuelve el cliente Supabase de producción):
// - rows:     filas de `reactions` (o `photo_reactions`) con user_id y reaction_type.
//             Para conteos, filas con post_id.
// - profiles: filas de `gyste_profiles` con user_id, display_name, avatar_url.
// - reactionTypes: [[clave, emoji, etiqueta], ...] — la constante de la app
//             (REACTION_TYPES en publicaciones, PHOTO_REACTION_TYPES en fotos).
//
// Privacidad aplicada aquí:
// - Las personas que YO bloqueé (mis bloqueos, la única dirección que el
//   cliente puede leer de `gyste_blocks`) no aparecen en la lista.
// - Mi propia reacción siempre se muestra (nunca me filtro a mí mismo).
// - La dirección contraria (quién me bloqueó a mí) NO es legible desde el
//   cliente: si el servidor devuelve esas filas, aparecerán. Ocultarlas
//   también exige política RLS en el servidor (ver INSTRUCCIONES_CHATGPT.md).

// Cuenta reacciones por publicación a partir de filas con post_id.
// Si se pasa postIds, el mapa incluye esos ids con 0 cuando no tienen
// filas, y las filas de otros posts se ignoran. Filas malformadas fuera.
export function countReactionsByPost(rows, postIds = null) {
  const counts = new Map();
  if (postIds) for (const id of postIds) if (!counts.has(id)) counts.set(id, 0);
  for (const row of rows || []) {
    if (!row || typeof row.post_id !== "string") continue;
    if (postIds && !counts.has(row.post_id)) continue;
    counts.set(row.post_id, (counts.get(row.post_id) || 0) + 1);
  }
  return counts;
}

// Etiqueta del botón que abre la lista. total desconocido (null/undefined o
// no entero >= 0) -> sin número, como hace hoy paintPostReaction con null.
export function reactorsButtonLabel(total) {
  return Number.isSafeInteger(total) && total >= 0
    ? "❤️ Ver reacciones · " + total
    : "❤️ Ver reacciones";
}

// Construye las filas de la lista «Quiénes reaccionaron»:
// - una fila por persona (si hubiera filas duplicadas de un mismo usuario,
//   gana la primera);
// - tipo desconocido -> primer tipo de la tabla (mismo criterio que el
//   showReactors actual: REACTION_TYPES[0]);
// - sin perfil -> name/avatar null (la vista pinta «Miembro de Gyste»);
// - orden: mi reacción primero; después por nombre (es); sin nombre al final.
export function buildReactorRows(rows, profiles, options = {}) {
  const myId = options.myId ?? null;
  const blockedIds =
    options.blockedIds instanceof Set ? options.blockedIds : new Set(options.blockedIds || []);
  const reactionTypes = options.reactionTypes || [];
  const fallback = reactionTypes[0] || [null, "👍", "Me gusta"];
  const byId = new Map();
  for (const p of profiles || []) if (p && p.user_id) byId.set(p.user_id, p);
  const seen = new Set();
  const view = [];
  for (const row of rows || []) {
    if (!row || !row.user_id || seen.has(row.user_id)) continue;
    seen.add(row.user_id);
    if (blockedIds.has(row.user_id) && row.user_id !== myId) continue;
    const kind = reactionTypes.find((t) => t[0] === row.reaction_type) || fallback;
    const profile = byId.get(row.user_id) || null;
    view.push({
      user_id: row.user_id,
      name: profile?.display_name || null,
      avatar_url: profile?.avatar_url || null,
      type: kind[0],
      emoji: kind[1],
      label: kind[2],
      mine: myId !== null && row.user_id === myId,
    });
  }
  const noName = "\u{10FFFF}";
  view.sort(
    (a, b) =>
      b.mine - a.mine ||
      String(a.name || noName).localeCompare(String(b.name || noName), "es")
  );
  return view;
}
