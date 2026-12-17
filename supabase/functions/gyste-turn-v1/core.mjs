const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const TURN = /^(turn|turns):(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?::([0-9]{1,5}))?(?:\?transport=(udp|tcp))?$/i;
export const validTurnUrl = (value) => {
  if(typeof value !== "string" || value.length > 200) return false;
  const m = TURN.exec(value);
  return !!m && (!m[2] || (Number(m[2]) > 0 && Number(m[2]) < 65536)) &&
    !(m[1].toLowerCase() === "turns" && m[3]?.toLowerCase() === "udp");
};
const TTL_S = 20 * 60;
const ACCEPTED_MAX_MS = 60 * 60 * 1000;
const ORIGINS = new Set(["https://gyste-app.vercel.app", "https://gyste2025.vercel.app"]);
const utf8 = new TextEncoder();
const json = (body, status, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type":"application/json", "Cache-Control":"no-store", Vary:"Origin", ...extra },
});
async function signedBytes(secret, text, hash, cryptoApi) {
  const key = await cryptoApi.subtle.importKey("raw", utf8.encode(secret), { name:"HMAC", hash }, false, ["sign"]);
  return new Uint8Array(await cryptoApi.subtle.sign("HMAC", key, utf8.encode(text)));
}
async function smallJson(req) {
  const reader = req.body?.getReader();
  if (!reader) throw Error();
  let length = 0;
  let text = "";
  const decode = new TextDecoder("utf-8", { fatal:true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decode.decode());
      length += value.byteLength;
      if (length > 256) { void reader.cancel().catch(() => {}); throw Error(); }
      text += decode.decode(value, { stream:true });
    }
  } finally { reader.releaseLock(); }
}
export function createTurnHandler({ getEnv, fetchFn = fetch, now = Date.now, cryptoApi = crypto }) {
  return async (req) => {
    const origin = req.headers.get("origin");
    if (!ORIGINS.has(origin)) return json({ code:"forbidden" }, 403);
    const cors = { "Access-Control-Allow-Origin":origin, "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods":"POST, OPTIONS" };
    if (req.method === "OPTIONS") return new Response(null, {status:204, headers:{"Cache-Control":"no-store",Vary:"Origin",...cors}});
    const reply = (code, status) => json({ code }, status, cors);
    if (req.method !== "POST") return reply("method_not_allowed", 405);
    if (getEnv("GYSTE_TURN_ENABLED") !== "true") return reply("disabled", 404);

    const relaySecret = getEnv("GYSTE_TURN_SHARED_SECRET") ?? "";
    const urls = (getEnv("GYSTE_TURN_URLS") ?? "").split(",").map((x) => x.trim());
    const pilot = (getEnv("GYSTE_TURN_PILOT_UIDS") ?? "").split(",").map((x) => x.trim().toLowerCase());
    const supabase = getEnv("SUPABASE_URL") ?? "";
    const publishable = getEnv("SUPABASE_ANON_KEY") ?? "";
    if (relaySecret.length < 32 || urls.length > 4 || !urls.every(validTurnUrl) ||
      pilot.length > 32 || !pilot.every(x => UUID.test(x)) || !publishable) return reply("unavailable", 503);
    let base;
    try {
      base = new URL(supabase);
      if (base.protocol !== "https:" || base.username || base.password ||
          base.pathname !== "/" || base.search || base.hash) return reply("unavailable", 503);
    } catch { return reply("unavailable", 503); }

    const bearer = req.headers.get("authorization") ?? "";
    if (bearer.length > 8192 || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(bearer)) return reply("unauthenticated", 401);
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) return reply("bad_request", 400);
    let callId;
    try { callId = (await smallJson(req)).callId; } catch { return reply("bad_request", 400); }
    if (typeof callId !== "string" || !UUID.test(callId)) return reply("bad_request", 400);

    const headers = {authorization:bearer, apikey:publishable};
    const signal = AbortSignal.timeout(2000);
    try {
      // Validate the actual authenticated Supabase account. Neither a decoded
      // incoming JWT nor a user id sent by the caller is trusted.
      const auth = await fetchFn(new URL("/auth/v1/user", base), {headers, signal, redirect:"error"});
      if (!auth.ok) return reply(auth.status === 401 || auth.status === 403 ? "unauthenticated" : "unavailable", auth.status === 401 || auth.status === 403 ? 401 : 503);
      const user = await auth.json();
      const uid = typeof user?.id === "string" ? user.id.toLowerCase() : "";
      if (!UUID.test(uid) || user.role !== "authenticated" || user.is_anonymous === true || !pilot.includes(uid)) return reply("forbidden", 403);
      // The row is read with the user's JWT and its existing RLS, not a
      // service role key. Retest exact id and direct participation as well.
      const endpoint = new URL("/rest/v1/gyste_call_invites", base);
      endpoint.search = new URLSearchParams({
        select:"call_id,caller_id,recipient_id,status,expires_at,created_at", call_id:"eq." + callId, limit:"1",
      }).toString();
      const rows = await fetchFn(endpoint, {headers, signal, redirect:"error"});
      if (!rows.ok) return reply("unavailable", 503);
      const result = await rows.json();
      const row = Array.isArray(result) && result.length === 1 ? result[0] : null;
      const timestamp = now(), created = Date.parse(row?.created_at), invitationExpiry = Date.parse(row?.expires_at);
      const mine = row?.call_id === callId.toLowerCase() && (row.caller_id === uid || row.recipient_id === uid);
      const active = Number.isFinite(created) && created <= timestamp && (
        (row?.status === "pending" && Number.isFinite(invitationExpiry) && invitationExpiry > timestamp) ||
        (row?.status === "accepted" && timestamp - created < ACCEPTED_MAX_MS)
      );
      if (!mine || !active) return reply("call_unavailable", 403);

      const expiresAt = Math.floor(timestamp / 1000) + TTL_S;
      // Relay operators receive an opaque stable identifier, not the user's
      // UUID. Keeping it stable lets coturn enforce a per-user allocation quota.
      const pseudonym = Array.from(await signedBytes(relaySecret, "gyste-turn-account:" + uid, "SHA-256", cryptoApi))
        .slice(0, 16).map(x => x.toString(16).padStart(2, "0")).join("");
      const username = expiresAt + ":" + pseudonym;
      const mac = await signedBytes(relaySecret, username, "SHA-1", cryptoApi);
      return json({ expiresAt, iceServer:{urls, username, credential:btoa(String.fromCharCode(...mac))} }, 200, cors);
    } catch { return reply("unavailable", 503); }
  };
}
