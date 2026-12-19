// r181 · Borrado definitivo de cuentas cuyo plazo de 30 días terminó. PROPUESTA: no desplegada.
// Solo el fundador puede ejecutarla (botón del panel). Nunca borra la cuenta del fundador.
// Por cada cuenta vencida: 1) prepara (borra filas sueltas de esa cuenta), 2) borra SOLO sus archivos
// (dueño = la cuenta y carpeta = la cuenta), 3) elimina el usuario (la base borra en cascada sus datos),
// 4) deja un registro sin datos personales. Si algo falla, se detiene para esa cuenta y se puede reintentar.
import { createClient } from "jsr:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "POST" } });
  if (req.method !== "POST") return json(405, { error: "solo POST" });
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { error: "sin sesión" });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user?.id) return json(401, { error: "sesión no válida" });
  const { data: ok } = await admin.rpc("gyste_purge_caller_ok_v1", { p_user: who.user.id });
  if (ok !== true) return json(403, { error: "solo el fundador" });

  const dryRun = new URL(req.url).searchParams.get("prueba") === "1";
  const { data: due, error: dueErr } = await admin.rpc("gyste_purge_due_v1");
  if (dueErr) return json(500, { error: "no se pudo leer la lista" });
  if (dryRun) return json(200, { pendientes: (due || []).length });

  const results: unknown[] = [];
  for (const row of due || []) {
    const uid = String(row.user_id);
    const step = { cuenta: uid.slice(0, 8) + "…", preparada: false, archivos: 0, usuario_eliminado: false, error: "" };
    try {
      const { data: counts, error: e1 } = await admin.rpc("gyste_purge_prepare_v1", { p_user: uid });
      if (e1) throw new Error("preparar");
      step.preparada = true;
      const { data: files, error: e2 } = await admin.rpc("gyste_purge_objects_v1", { p_user: uid });
      if (e2) throw new Error("listar archivos");
      const byBucket = new Map<string, string[]>();
      for (const f of files || []) {
        if (!String(f.name).startsWith(uid + "/")) continue; // segunda comprobación: solo su carpeta
        byBucket.set(f.bucket_id, [...(byBucket.get(f.bucket_id) || []), f.name]);
      }
      for (const [bucket, names] of byBucket) {
        for (let i = 0; i < names.length; i += 100) {
          const { error: e3 } = await admin.storage.from(bucket).remove(names.slice(i, i + 100));
          if (e3) throw new Error("borrar archivos");
          step.archivos += Math.min(100, names.length - i);
        }
      }
      const { error: e4 } = await admin.auth.admin.deleteUser(uid);
      if (e4) throw new Error("eliminar usuario");
      step.usuario_eliminado = true;
      await admin.rpc("gyste_purge_log_v1", { p_user: uid, p_requested: row.requested_at, p_counts: { ...(counts || {}), archivos: step.archivos } });
    } catch (e) {
      step.error = String((e as Error).message || "error");
    }
    results.push(step);
  }
  return json(200, { procesadas: results.length, resultados: results });
});
