// Pure helpers for gyste-calls-v02.mjs (r102): mid-call block watch.
// r101 checked the user's blocks when a call starts, is received or is
// accepted. r102 re-checks them DURING an established call: if the user
// blocks a participant mid-call, that participant's leg must be cut and
// never reconnected. No browser or Supabase APIs here: every function
// takes plain data and returns plain data, so the cut decision can be
// unit-tested on its own. The timer, the database read and the actual
// leg closing live in gyste-calls-v02.mjs; this module only decides
// which legs to cut.

// How often an active call re-reads the user's block list (one light
// query: gyste_blocks with blocker_id = uid, the same read the client
// already does). Worst case between blocking someone mid-call and the
// periodic watch cutting their leg is this interval plus the query;
// renegotiation signals and returning to the foreground trigger an
// immediate re-check instead of waiting for the watch.
export const BLOCK_WATCH_INTERVAL_MS = 25000;

function asSet(ids) {
  if (ids instanceof Set) return ids;
  return new Set(Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : []);
}

// Which of the given leg peers are now blocked. `legPeerIds` lists the
// peers with a live leg; `blockedIds` is the user's block list (array
// or Set of uids). Returns the peers to cut, in leg order, without
// duplicates. A blocked peer with NO live leg is never returned: the
// watch only cuts existing legs, it never creates one.
export function legsToCut(legPeerIds, blockedIds) {
  const blocked = asSet(blockedIds);
  const out = [];
  const seen = new Set();
  for (const id of Array.isArray(legPeerIds) ? legPeerIds : []) {
    if (typeof id !== "string" || seen.has(id)) continue;
    seen.add(id);
    if (blocked.has(id)) out.push(id);
  }
  return out;
}

// True when this single peer's leg (or pending renegotiation) must be
// cut because the user has blocked them.
export function shouldCutLeg(peerId, blockedIds) {
  return typeof peerId === "string" && asSet(blockedIds).has(peerId);
}
