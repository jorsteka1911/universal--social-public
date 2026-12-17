const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const TURN = /^(turn|turns):(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?::([0-9]{1,5}))?(?:\?transport=(udp|tcp))?$/i;
export const validTurnUrl = (value) => {
  if(typeof value !== "string" || value.length > 200) return false;
  const m = TURN.exec(value);
  return !!m && (!m[2] || (Number(m[2]) > 0 && Number(m[2]) < 65536)) &&
    !(m[1].toLowerCase() === "turns" && m[3]?.toLowerCase() === "udp");
};
export function createTurnResolver({enabled = false, invoke, now = Date.now, timeoutMs = 800}) {
  let pending = null, cache = null, notBefore = 0;
  return async function resolveTurn(callId) {
    if (!enabled || typeof invoke !== "function" || !UUID.test(callId)) return null;
    const timestamp = now();
    if (cache && cache.expiresAt * 1000 > timestamp + 60_000) return cache.iceServer;
    if (pending) return pending;
    if (timestamp < notBefore) return null;
    pending = (async () => {
      const controller = new AbortController();
      let timer;
      try {
        const response = await Promise.race([
          Promise.resolve().then(() => invoke(callId, controller.signal)),
          new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve(null); }, timeoutMs); }),
        ]);
        if (!response || !response.iceServer || !Number.isSafeInteger(response.expiresAt) ||
            response.expiresAt * 1000 < now() + 60_000 || response.expiresAt * 1000 > now() + 22 * 60_000) return null;
        const { urls, username, credential } = response.iceServer;
        if (!Array.isArray(urls) || !urls.length || urls.length > 4 || !urls.every(validTurnUrl) ||
            typeof username !== "string" || username !== response.expiresAt + ":" + username.split(":")[1] ||
            !/^\d{10}:[0-9a-f]{32}$/.test(username) ||
            typeof credential !== "string" || !/^[A-Za-z0-9+/]{27}=$/.test(credential)) return null;
        cache = { expiresAt:response.expiresAt, iceServer:{urls:[...urls], username, credential} };
        return cache.iceServer;
      } catch { return null; }
      finally { clearTimeout(timer); pending = null; notBefore = now() + 2000; }
    })();
    return pending;
  };
}
