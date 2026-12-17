import { registerNativeDevice } from "../_shared/gyste-native-fcm.mjs";

const MAX_BODY_BYTES = 6500;
const json = (status, code) => new Response(code ? JSON.stringify({ code }) : null, {
  status, headers: { "cache-control": "no-store", ...(code ? { "content-type": "application/json" } : {}) },
});
function configuredOrigin(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && u.pathname === "/" &&
      !u.search && !u.hash ? u.origin : null;
  } catch { return null; }
}

function jwtIdentity(raw) {
  try {
    const parts = raw.slice("Bearer ".length).split(".");
    if (parts.length !== 3 || !/^[A-Za-z0-9_-]+$/.test(parts[1])) return null;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(b64));
    if (typeof claims.sub !== "string" || typeof claims.session_id !== "string" ||
        claims.role !== "authenticated" || claims.is_anonymous === true) return null;
    return { accountId: claims.sub, sessionId: claims.session_id };
  } catch { return null; }
}

async function parseBody(request) {
  const size = request.headers.get("content-length");
  if (size !== null && (!/^[0-9]+$/.test(size) || Number(size) > MAX_BODY_BYTES)) {
    return { status: 413, code: "body_too_large" };
  }
  if (!request.body) return { status: 400, code: "invalid_request" };
  const reader = request.body.getReader();
  const buffer = new Uint8Array(MAX_BODY_BYTES);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return { status: 413, code: "body_too_large" };
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, length)));
    return value !== null && typeof value === "object" && !Array.isArray(value) ? { value }
      : { status: 400, code: "invalid_request" };
  } catch { return { status: 400, code: "invalid_request" }; }
  finally { reader.releaseLock(); }
}

export function createEnrollmentHandler({
  enabled = false, supabaseUrl, publicKey, serviceRoleKey, fetchImpl = globalThis.fetch,
}) {
  const origin = configuredOrigin(supabaseUrl);
  return async request => {
    if (request.method !== "POST") return json(405, "method_not_allowed");
    if (enabled !== true || !origin || !publicKey || !serviceRoleKey) return json(503, "disabled");
    const authorization = request.headers.get("authorization");
    if (typeof authorization !== "string" || !/^Bearer [A-Za-z0-9._~-]{8,8192}$/.test(authorization)) {
      return json(401, "unauthenticated");
    }
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
      return json(415, "unsupported_media_type");
    }
    const parsed = await parseBody(request);
    if (!parsed.value) return json(parsed.status, parsed.code);

    let inactive = false;
    let anonymous = false;
    const result = await registerNativeDevice({ enabled, authorization, body: parsed.value }, {
      authenticate: async bearer => {
        // The claims below are only interpreted after Supabase Auth validates this
        // exact bearer, and its verified user ID must match the verified subject.
        const auth = await fetchImpl(origin + "/auth/v1/user", {
          method: "GET", headers: { authorization: bearer, apikey: publicKey },
          redirect: "error", signal: AbortSignal.timeout(2500),
        });
        if (auth.status === 401 || auth.status === 403) return null;
        if (!auth.ok) throw Error("auth_unavailable");
        const user = await auth.json();
        if (user?.is_anonymous === true) { anonymous = true; return null; }
        const identity = jwtIdentity(bearer);
        return identity?.accountId === user?.id ? identity : null;
      },
      mutateOwnedDevice: async v => {
        const response = await fetchImpl(origin + "/rest/v1/rpc/gyste_native_device_mutate_v1", {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(2500),
          headers: {
            authorization: "Bearer " + serviceRoleKey, apikey: serviceRoleKey,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            p_action: v.action, p_account_id: v.accountId, p_session_id: v.sessionId,
            p_installation_id: v.installationId, p_token: v.token ?? null,
          }),
        });
        if (!response.ok) throw Error("registry_unavailable");
        const outcome = await response.json();
        if (outcome === "inactive") inactive = true;
        if (!["changed", "conflict", "inactive"].includes(outcome)) throw Error("registry_response_invalid");
        return outcome === "changed";
      },
    });
    if (inactive || anonymous) return json(401, "unauthenticated");
    return json(result.status, result.code);
  };
}
