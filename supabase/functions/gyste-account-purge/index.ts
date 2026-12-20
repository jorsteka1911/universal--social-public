// r181 FASE 2 · Borrado definitivo de cuentas cuyo plazo de 28 días terminó. PROPUESTA: NO desplegada.
// Quién puede ejecutarla: (a) la tarea diaria gratuita de la base (llave de un solo uso, 10 minutos), o
// (b) el fundador desde su panel (con su sesión). Nadie más. Nunca borra la cuenta del fundador.
// Interruptor de seguridad: no borra nada hasta que el secreto GYSTE_PURGE_ENABLED valga "1".
// Por cada cuenta vencida (máx. 20 por ejecución): 1) prepara (borra filas sueltas de esa cuenta y conserva
// los mensajes que otros le enviaron), 2) borra SOLO sus archivos (dueño = la cuenta y carpeta = la cuenta),
// 3) elimina el usuario (la base borra en cascada sus datos), 4) registro sin datos personales.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { purgeDue } from "./purge-core.js";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const enabled = Deno.env.get("GYSTE_PURGE_ENABLED") === "1";
const cors = { "access-control-allow-origin": "*" };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...cors } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: { ...cors, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "POST" } });
  if (req.method !== "POST") return json(405, { error: "solo POST" });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  let body: { action?: string; job?: string } = {};
  try { body = await req.json(); } catch { body = {}; }

  let allowed = false;
  if (body.action === "purge" && typeof body.job === "string" && UUID.test(body.job)) {
    const { data } = await admin.rpc("gyste_purge_claim_v1", { p_token: body.job });
    allowed = data === true; // la llave se gasta al usarla: no sirve dos veces
  } else {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (token) {
      const { data: who } = await admin.auth.getUser(token);
      if (who?.user?.id) {
        const { data: ok } = await admin.rpc("gyste_purge_caller_ok_v1", { p_user: who.user.id });
        allowed = ok === true;
      }
    }
  }
  if (!allowed) return json(403, { error: "no autorizado" });

  const dryRun = new URL(req.url).searchParams.get("prueba") === "1";
  const r = await purgeDue(admin, { enabled, dryRun });
  return json(r.status, r.body);
});
