// GYSTE · Fase 2 · función de borde «gyste-purge». Desplegada con autorización de Jorge (20/12/2026) para la prueba con cuenta ficticia.
// Solo el FUNDADOR, con su sesión, puede usarla. Acciones:
//   {action:"list"}                                  → cuántas eliminaciones han vencido (no borra nada)
//   {action:"run", confirm:"BORRAR VENCIDAS"}         → para cada cuenta vencida (máx. 20 por vez):
//       1. borra sus datos (SQL gyste_purge_account_v1, que vuelve a comprobar fundador, modo y 28 días);
//       2. borra SOLO los archivos de su carpeta «<id>/» en cada bucket, con la API de Storage;
//       3. anonimiza la cuenta con la API de administración (borrado suave: sin correo, contraseña ni sesiones).
// Si falla un paso, la cuenta queda en «processing» y se puede repetir: cada paso es repetible.
// La clave de servicio nunca sale de aquí. No guarda nada personal: el registro está en account_purge_log.
const ORIGINS = new Set(["https://gyste2025.vercel.app", "https://gyste-app.vercel.app"]);
const BUCKETS = ["gyste-media", "gyste-profile-images", "gyste-chat-media", "gyste-private-media", "gyste-story-media", "gyste-reel-comment-media", "media"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin",
    ...(ORIGINS.has(origin) ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, content-type, apikey" } : {}) };
  const reply = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers });
  if (origin && !ORIGINS.has(origin)) return reply({ status: "origin_not_allowed" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ status: "method_not_allowed" }, 405);
  const base = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !anon || !service) return reply({ status: "server_configuration" }, 503);
  const auth = req.headers.get("authorization") || "";
  if (!/^Bearer [A-Za-z0-9_.-]+$/.test(auth)) return reply({ status: "authentication_required" }, 401);
  const S = { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" };
  const rpc = async (fn: string, body: unknown) => {
    const r = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: "POST", headers: S, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(fn + " " + r.status);
    return r.json();
  };
  try {
    const u = await fetch(base + "/auth/v1/user", { headers: { Authorization: auth, apikey: anon }, signal: AbortSignal.timeout(8000) });
    if (!u.ok) return reply({ status: "authentication_required" }, 401);
    const user = await u.json();
    if (!UUID.test(user?.id || "")) return reply({ status: "authentication_required" }, 401);
    if ((await rpc("gyste_purge_is_founder_v1", { p_uid: user.id })) !== true) return reply({ status: "founder_required" }, 403);
    const raw = await req.text();
    if (raw.length > 512) return reply({ status: "invalid_input" }, 400);
    let b: any; try { b = JSON.parse(raw); } catch { return reply({ status: "invalid_input" }, 400); }
    const due: string[] = (await rpc("gyste_purge_due_v1", {})).map((x: any) => typeof x === "string" ? x : Object.values(x)[0]).filter((x: string) => UUID.test(x));
    if (b?.action === "list") return reply({ status: "ok", due: due.length });
    if (b?.action !== "run" || b?.confirm !== "BORRAR VENCIDAS") return reply({ status: "invalid_input" }, 400);
    const run = crypto.randomUUID(), results: unknown[] = [];
    for (const uid of due) {
      const res: Record<string, unknown> = { ok: false };
      try {
        const data = await rpc("gyste_purge_account_v1", { p_uid: uid, p_run: run });
        res.rows = data?.rows ?? 0;
        let files = 0;
        for (const bucket of BUCKETS) {
          // Lista recursiva dentro de «<uid>/» y borra por lotes de 100. Nunca fuera de esa carpeta.
          const stack = [uid];
          while (stack.length) {
            const prefix = stack.pop()!;
            if (!prefix.startsWith(uid)) continue;
            const l = await fetch(`${base}/storage/v1/object/list/${bucket}`, { method: "POST", headers: S, body: JSON.stringify({ prefix, limit: 1000, offset: 0 }), signal: AbortSignal.timeout(20000) });
            if (l.status === 400 || l.status === 404) break;          // bucket inexistente o vacío
            if (!l.ok) throw new Error("storage list " + l.status);
            const items: any[] = await l.json();
            const paths: string[] = [];
            for (const it of items) { const p = prefix + "/" + it.name; if (it.id === null) stack.push(p); else paths.push(p); }
            for (let i = 0; i < paths.length; i += 100) {
              const d = await fetch(`${base}/storage/v1/object/${bucket}`, { method: "DELETE", headers: S, body: JSON.stringify({ prefixes: paths.slice(i, i + 100) }), signal: AbortSignal.timeout(20000) });
              if (!d.ok) throw new Error("storage delete " + d.status);
              files += paths.slice(i, i + 100).length;
            }
          }
        }
        res.files = files;
        const a = await fetch(`${base}/auth/v1/admin/users/${uid}`, { method: "DELETE", headers: S, body: JSON.stringify({ should_soft_delete: true }), signal: AbortSignal.timeout(20000) });
        if (!a.ok) throw new Error("auth soft delete " + a.status);
        res.ok = true;
      } catch (e) { res.error = String((e as Error).message || e).slice(0, 120); }
      results.push(res);   // sin identificador: solo cifras y el error resumido
    }
    return reply({ status: "ok", run, processed: results.length, results });
  } catch (e) {
    return reply({ status: "error", error: String((e as Error).message || e).slice(0, 120) }, 500);
  }
});
