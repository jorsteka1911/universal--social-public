// r181 · Lógica del borrado definitivo, separada para poder probarla sin tocar datos reales.
// `admin` es el cliente de Supabase del servidor (o uno simulado en las pruebas).
export const PURGE_LIMIT = 20;

export function ownFiles(uid, files) {
  const byBucket = new Map();
  for (const f of files || []) {
    const name = String(f?.name || "");
    // Segunda comprobación además de la de la base: solo archivos dentro de SU carpeta «uid/…».
    if (!name.startsWith(uid + "/") || name.includes("..")) continue;
    byBucket.set(f.bucket_id, [...(byBucket.get(f.bucket_id) || []), name]);
  }
  return byBucket;
}

export async function purgeOne(admin, row) {
  const uid = String(row.user_id);
  const step = { cuenta: uid.slice(0, 8) + "…", preparada: false, archivos: 0, usuario_eliminado: false, error: "" };
  try {
    const { data: counts, error: e1 } = await admin.rpc("gyste_purge_prepare_v1", { p_user: uid });
    if (e1) throw new Error("preparar");
    step.preparada = true;
    const { data: files, error: e2 } = await admin.rpc("gyste_purge_objects_v1", { p_user: uid });
    if (e2) throw new Error("listar archivos");
    for (const [bucket, names] of ownFiles(uid, files)) {
      for (let i = 0; i < names.length; i += 100) {
        const chunk = names.slice(i, i + 100);
        const { error: e3 } = await admin.storage.from(bucket).remove(chunk);
        if (e3) throw new Error("borrar archivos");
        step.archivos += chunk.length;
      }
    }
    const { error: e4 } = await admin.auth.admin.deleteUser(uid);
    if (e4) throw new Error("eliminar usuario");
    step.usuario_eliminado = true;
    await admin.rpc("gyste_purge_log_v1", { p_user: uid, p_requested: row.requested_at, p_counts: { ...(counts || {}), archivos: step.archivos } });
  } catch (e) {
    step.error = String(e?.message || "error");
  }
  return step;
}

export async function purgeDue(admin, { enabled, dryRun }) {
  const { data: due, error } = await admin.rpc("gyste_purge_due_v1");
  if (error) return { status: 500, body: { error: "no se pudo leer la lista" } };
  const rows = (due || []).slice(0, PURGE_LIMIT);
  // Interruptor de seguridad: si no está encendido, solo informa; no borra nada.
  if (dryRun || !enabled) return { status: 200, body: { pendientes: rows.length, borrado_activado: !!enabled, prueba: true } };
  const resultados = [];
  for (const row of rows) resultados.push(await purgeOne(admin, row));
  return { status: 200, body: { procesadas: resultados.length, resultados } };
}
