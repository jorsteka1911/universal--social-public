// Server-only primitives. Nothing calls this module automatically.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tokenShape = /^[A-Za-z0-9:_-]{32,4096}$/;
const projectShape = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const oauthShape = /^[A-Za-z0-9._~+\/=-]{8,8192}$/;
const finalStates = new Set(["cancelled", "accepted", "rejected", "expired"]);
const id = value => typeof value === "string" && uuid.test(value);
const deviceToken = value => typeof value === "string" && tokenShape.test(value);
const skip = reason => ({ state: "skipped", reason });

// The authenticate dependency performs network-backed session validation and
// returns immutable, verified account/session IDs. Never parse unverified JWT.
export async function registerNativeDevice({ enabled, authorization, body }, { authenticate, mutateOwnedDevice }) {
  if (enabled !== true) return { status: 503, code: "disabled" };
  if (typeof authorization !== "string" || !/^Bearer [A-Za-z0-9._~-]{8,8192}$/.test(authorization)) {
    return { status: 401, code: "unauthenticated" };
  }
  let lease;
  try { lease = await authenticate(authorization); } catch { return { status: 503, code: "auth_unavailable" }; }
  if (!id(lease?.accountId) || !id(lease?.sessionId)) return { status: 401, code: "unauthenticated" };
  const action = body?.action;
  if (!["register", "revoke"].includes(action) || !id(body?.installation_id) ||
      Object.keys(body).some(k => !["action", "installation_id", "token"].includes(k)) ||
      (action === "register" ? !deviceToken(body.token) : Object.hasOwn(body, "token"))) {
    return { status: 400, code: "invalid_request" };
  }
  try {
    // Ownership, session validity, per-user cap, and global token uniqueness
    // must be checked atomically by the trusted storage adapter. No token echo.
    const ok = await mutateOwnedDevice({
      action, installationId: body.installation_id,
      accountId: lease.accountId, sessionId: lease.sessionId,
      ...(action === "register" ? { token: body.token } : {}),
    });
    return ok === true ? { status: 204 } : { status: 409, code: "device_not_changed" };
  } catch { return { status: 503, code: "registry_unavailable" }; }
}

function inspect(row, noticeId, intent, now) {
  if (!row || row.notification_id !== noticeId || !id(row.call_id) ||
      !id(row.caller_id) || !id(row.recipient_id) || row.caller_id === row.recipient_id ||
      !(row.status === "pending" || finalStates.has(row.status)) ||
      (intent === "incoming" ? row.status !== "pending" : !finalStates.has(row.status))) return null;
  const left = typeof row.expires_at === "string" ? Date.parse(row.expires_at) - now : NaN;
  if (!Number.isFinite(left) || left <= 0 || left > 60_000 || (intent === "incoming" && left < 1000)) return null;
  return { ...row, ttl: Math.floor(Math.min(left, intent === "ended" ? 10_000 : 60_000) / 1000) };
}

async function sendOne({ projectId, oauth, token, row, fetchImpl }) {
  try {
    const response = await fetchImpl(
      "https://fcm.googleapis.com/v1/projects/" + projectId + "/messages:send",
      {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(2500),
        headers: { "content-type": "application/json", authorization: "Bearer " + oauth },
        body: JSON.stringify({ message: {
          token,
          data: { v: "1", kind: "gyste_call_changed", call_id: row.call_id, recipient_id: row.recipient_id },
          android: { priority: "HIGH", ttl: row.ttl + "s" },
        }}),
      },
    );
    // 404 alone isn't proof of an invalid token (project/app may be unconfigured).
    // Only retire tokens after a later, trusted FCM-specific classification.
    const status = response?.status;
    try { await response?.body?.cancel(); } catch {}
    if (status === 200) return "provider_accepted";
    return status === 408 || status === 429 || status >= 500 ? "retryable" : "not_sent";
  } catch { return "retryable"; }
}

// Internal only: the caller must already own an authorized/deduplicated job
// from the existing push delivery path or a trusted transactional outbox.
export async function dispatchNativeCall({
  enabled, projectId, noticeId, intent, senderId, recipientId,
}, {
  readInvitation, isBlocked, listActiveDevices, getAccessToken, claim,
  fetchImpl = globalThis.fetch, now = Date.now,
}) {
  if (enabled !== true) return skip("disabled");
  if (typeof projectId !== "string" || !projectShape.test(projectId) || !id(noticeId) ||
      !id(senderId) || !id(recipientId) || senderId === recipientId ||
      !["incoming", "ended"].includes(intent)) return skip("invalid_job");
  try {
    const load = async () => {
      const row = inspect(await readInvitation(noticeId), noticeId, intent, now());
      return row?.caller_id === senderId && row?.recipient_id === recipientId ? row : null;
    };
    const initial = await load();
    if (!initial) return skip("not_live");
    if (await isBlocked(senderId, recipientId) !== false) return skip("blocked");
    const devices = await listActiveDevices(recipientId);
    if (!Array.isArray(devices) || devices.length > 5 || devices.some(d =>
      d?.accountId !== recipientId || !id(d.installationId) || !deviceToken(d.token))) return skip("invalid_registry");
    if (!devices.length) return skip("no_device");
    if (new Set(devices.map(d => d.installationId)).size !== devices.length ||
        new Set(devices.map(d => d.token)).size !== devices.length) return skip("invalid_registry");
    const oauth = await getAccessToken();
    if (typeof oauth !== "string" || !oauthShape.test(oauth)) return skip("provider_credentials_unavailable");

    const counts = { provider_accepted: 0, retryable: 0, not_sent: 0, skipped: 0 };
    // Small parallel fan-out prevents one slow target consuming everybody's TTL.
    await Promise.all(devices.map(async d => {
      try {
        // claim owns lease release/counter and persists the outcome atomically.
        const outcome = await claim({ noticeId, installationId: d.installationId, intent }, async () => {
          const row = await load();
          if (!row || initial.call_id !== row.call_id ||
              await isBlocked(senderId, recipientId) !== false) return "not_sent";
          // Refresh deadline after DB checks, immediately before sending.
          const current = inspect(row, noticeId, intent, now());
          if (!current) return "not_sent";
          return await sendOne({ projectId, oauth, token: d.token, row: current, fetchImpl });
        });
        if (typeof outcome === "string" && Object.hasOwn(counts, outcome)) counts[outcome]++;
        else counts.skipped++;
      } catch { counts.retryable++; }
    }));
    return { state: "processed", ...counts };
  } catch { return skip("dependencies_unavailable"); }
}
