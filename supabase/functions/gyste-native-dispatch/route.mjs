import { dispatchNativeCall } from "../_shared/gyste-native-fcm.mjs";
const encoder = new TextEncoder();
const json = (status, data) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" },
});
const googleTokenUrl = "https://oauth2.googleapis.com/token";
function originOf(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && u.pathname === "/" &&
      !u.search && !u.hash ? u.origin : null;
  } catch { return null; }
}
async function secretEqual(a, b) {
  if (typeof a !== "string" || a.length > 512 || !a) return false;
  const [aa, bb] = await Promise.all([a, b].map(v => crypto.subtle.digest("SHA-256", encoder.encode(v))));
  let diff = 0;
  const x = new Uint8Array(aa), y = new Uint8Array(bb);
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
// Validate before any database work. The queue only holds a short-lived
// signature, never the Vault secret. Include the exact project as audience.
async function signedCron(req, secret, projectRef, now) {
  const at = req.headers.get("x-gyste-native-at");
  const sig = req.headers.get("x-gyste-native-signature");
  if (!projectRef || !/^\d{10}$/.test(at ?? "") || !/^[0-9a-f]{64}$/.test(sig ?? "")) return false;
  const age = Math.floor(now() / 1000) - Number(at);
  if (!Number.isFinite(age) || age < -3 || age > 12) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const bytes = Uint8Array.from(sig.match(/../g), hex => parseInt(hex, 16));
  return await crypto.subtle.verify("HMAC", key, bytes, encoder.encode("gyste-native-dispatch:v1:" + projectRef + ":" + at));
}
function b64u(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const json64 = value => b64u(encoder.encode(JSON.stringify(value)));
export function createGoogleTokenProvider({ email, privateKeyPem, fetchImpl = globalThis.fetch, now = Date.now }) {
  let shared;
  let cache;
  return async function getAccessToken() {
    if (cache && now() + 60_000 < cache.expires) return cache.token;
    if (shared) return await shared;
    shared = (async () => {
      if (!/^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.iam\.gserviceaccount\.com$/.test(email ?? "") ||
          typeof privateKeyPem !== "string" || !/^-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----\s*$/.test(privateKeyPem)) {
        throw Error("missing_provider_configuration");
      }
      const pem = privateKeyPem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
      const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pem), c => c.charCodeAt(0)),
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
      const at = Math.floor(now() / 1000);
      const unsigned = json64({ alg: "RS256", typ: "JWT" }) + "." + json64({
        iss: email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: googleTokenUrl,
        iat: at, exp: at + 300,
      });
      const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(unsigned)));
      const response = await fetchImpl(googleTokenUrl, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(2500),
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: unsigned + "." + b64u(sig),
        }),
      });
      if (!response.ok) throw Error("provider_auth_unavailable");
      const data = await response.json();
      if (typeof data?.access_token !== "string" || !Number.isInteger(data.expires_in) ||
          data.expires_in <= 0 || data.expires_in > 3600 || data.token_type?.toLowerCase() !== "bearer") {
        throw Error("provider_auth_unavailable");
      }
      cache = { token: data.access_token, expires: now() + data.expires_in * 1000 };
      return cache.token;
    })().finally(() => { shared = null; });
    return await shared;
  };
}

export function createOutboxWorker({
  enabled = false, cronSecret, cronMode = "secret", supabaseUrl, serviceRoleKey, projectId,
  getAccessToken, fetchImpl = globalThis.fetch, now = Date.now,
}) {
  const origin = originOf(supabaseUrl);
  const projectRef = /^https:\/\/([a-z]{20})\.supabase\.co$/.exec(origin ?? "")?.[1];
  const configured = enabled === true && origin && !!serviceRoleKey &&
    (cronMode === "secret" || (cronMode === "signed-v1" && projectRef)) &&
    /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId ?? "") &&
    typeof cronSecret === "string" && cronSecret.length >= 32 && cronSecret.length <= 512 &&
    typeof getAccessToken === "function";
  async function rpc(suffix, args = {}) {
    const r = await fetchImpl(origin + "/rest/v1/rpc/gyste_native_outbox_" + suffix + "_v1", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(2500),
      headers: { authorization: "Bearer " + serviceRoleKey, apikey: serviceRoleKey, "content-type": "application/json" },
      body: JSON.stringify(args),
    });
    if (!r.ok) throw Error("worker_db_unavailable");
    return await r.json();
  }
  async function process(job) {
    const lease = { p_notice: job.notification_id, p_intent: job.intent, p_lease: job.lease };
    const context = () => rpc("context", lease);
    const initial = await context();
    const counts = { leased: 1, providerAccepted: 0, retry: 0, finished: 0 };
    if (!initial?.invite) {
      counts.finished = await rpc("finish", { ...lease, p_retry: false }) === true ? 1 : 0;
      return counts;
    }
    const devices = new Map((initial.devices ?? []).map(d => [d.installation_id, d]));
    const out = await dispatchNativeCall({
      enabled: true, projectId, noticeId: job.notification_id, intent: job.intent,
      senderId: initial.invite.caller_id, recipientId: initial.invite.recipient_id,
    }, {
      readInvitation: async () => (await context())?.invite ?? null,
      // Every context read, including the one within the atomic device reservation,
      // already made the exact bilateral block query inside Postgres.
      isBlocked: async () => false,
      listActiveDevices: async () => [...devices.values()].map(d => ({
        accountId: d.account_id, installationId: d.installation_id, token: d.fcm_token,
      })),
      getAccessToken, fetchImpl,
      claim: async ({ installationId }, send) => {
        const input = {
          ...lease, p_installation: installationId,
          p_binding: devices.get(installationId)?.binding ?? "", p_outcome: null,
        };
        if (await rpc("device", input) !== true) return null;
        let outcome;
        try { outcome = await send(); } catch { outcome = "retryable"; }
        if (await rpc("device", { ...input, p_outcome: outcome }) !== true) return "retryable";
        return outcome;
      },
    });
    const retry = out.retryable > 0 || ["dependencies_unavailable", "provider_credentials_unavailable"].includes(out.reason);
    if (await rpc("finish", { ...lease, p_retry: retry }) === true) {
      counts.retry = retry ? 1 : 0;
      counts.finished = retry ? 0 : 1;
    }
    counts.providerAccepted = out.provider_accepted ?? 0;
    return counts;
  }
  return async req => {
    if (req.method !== "POST") return json(405, { code: "method_not_allowed" });
    if (!configured) return json(503, { code: "disabled" });
    try {
      const authorized = cronMode === "signed-v1"
        ? await signedCron(req, cronSecret, projectRef, now)
        : await secretEqual(req.headers.get("x-gyste-native-cron"), cronSecret);
      if (!authorized) return json(401, { code: "unauthenticated" });
      const jobs = await rpc("lease");
      if (!Array.isArray(jobs) || jobs.length > 5) throw Error("invalid_batch");
      const out = await Promise.allSettled(jobs.map(process));
      const totals = { leased: jobs.length, providerAccepted: 0, retry: 0, finished: 0, unconfirmed: 0 };
      for (const result of out) {
        if (result.status !== "fulfilled") { totals.unconfirmed++; continue; }
        for (const key of ["providerAccepted", "retry", "finished"]) totals[key] += result.value[key];
      }
      return json(totals.unconfirmed ? 503 : 200, totals);
    } catch { return json(503, { code: "worker_unavailable" }); }
  };
}
