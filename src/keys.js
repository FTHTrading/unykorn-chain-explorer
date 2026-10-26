// Signing keys: the rail publishes every key it has used with its validity window; every enroll/revoke is a leaf in the
// `uny:keys` stream. This module joins the two, and judges a receipt's key at the time its batch was written.
// Pure functions plus thin readers; Workers runtime APIs only.
import { RAIL } from "./rail.js";

export const KEYS_STREAM = "uny:keys";
export const KEYS_SOURCE = "twin.unykorn.org/prove/keys";

const str = (v) => (typeof v === "string" ? v : null);
const seqOf = (v) => (Number.isInteger(v) && v >= 0 ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);

// Half-open window judged at time T: valid when valid_from <= T < valid_to, and a revocation with
// revoked_effective <= T makes the key invalid whatever the window says.
// Returns "valid" | "invalid" | "pending" (no usable T yet) | "unknown" (no such key).
// A bound that is present but unreadable fails closed ("invalid"). A missing bound is open.
export function keyValidAt(entry, atIso) {
  if (!entry) return "unknown";
  const t = typeof atIso === "string" ? Date.parse(atIso) : NaN;
  if (Number.isNaN(t)) return "pending";
  const bound = (v) => (v == null || v === "" ? null : Date.parse(v));
  const from = bound(entry.valid_from), to = bound(entry.valid_to), revoked = bound(entry.revoked_effective);
  if ([from, to, revoked].some((x) => Number.isNaN(x))) return "invalid";
  if (from != null && t < from) return "invalid";
  if (to != null && t >= to) return "invalid";
  if (revoked != null && revoked <= t) return "invalid";
  return "valid";
}

// Rail key list + event list + D1 rows -> the public view. `railEvents` may be an array or the endpoint's { events } body.
export function keysView(railKeys, railEvents, leafRows, anchorRows) {
  const events = Array.isArray(railEvents) ? railEvents : railEvents && Array.isArray(railEvents.events) ? railEvents.events : [];
  const anchors = new Map();
  for (const a of anchorRows || []) if (a && a.stream === KEYS_STREAM) anchors.set(a.seq, a);
  // ref_id -> leaf locations, lowest batch first; a leaf counts only when its batch row exists.
  const byRef = new Map();
  for (const r of leafRows || []) {
    if (!r || r.stream !== KEYS_STREAM || r.ref_id == null) continue;
    const k = String(r.ref_id);
    if (!byRef.has(k)) byRef.set(k, []);
    byRef.get(k).push(r);
  }
  const leafFor = (ref) => {
    if (ref == null) return null;
    const rows = (byRef.get(String(ref)) || []).slice().sort((a, b) => a.seq - b.seq);
    for (const r of rows) {
      const a = anchors.get(r.seq);
      if (a) return { stream: KEYS_STREAM, seq: a.seq, block: a.block, tx: a.tx, at: a.at };
    }
    return null;
  };
  const eventFor = (keyId, kinds) => events.find((e) => e && e.key_id === keyId && kinds.includes(e.kind)) || null;

  return (railKeys || []).map((k) => {
    const enrollEvent = eventFor(k.keyId, ["enroll", "bootstrap"]);
    const revokeEvent = eventFor(k.keyId, ["revoke"]);
    const enrolled_seq = seqOf(k.enrolled_seq) ?? (enrollEvent ? seqOf(enrollEvent.seq) : null);
    const revoked_seq = seqOf(k.revoked_seq) ?? (revokeEvent ? seqOf(revokeEvent.seq) : null);
    const effective = str(k.revoked_effective) || (revokeEvent ? str(revokeEvent.effective) || str(revokeEvent.at) : null);
    return {
      keyId: k.keyId,
      role: str(k.role),
      status: str(k.status),
      valid_from: str(k.valid_from),
      valid_to: str(k.valid_to),
      createdAt: str(k.createdAt),
      enrolled_seq,
      enrolled_leaf: leafFor(enrolled_seq),
      revoked: revoked_seq != null || effective ? { effective, leaf: leafFor(revoked_seq) } : null,
    };
  });
}

async function getJson(fetchFn, path) {
  try {
    const r = await fetchFn(RAIL + path, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "unykorn-site/1" } });
    return r && r.ok ? await r.json() : null;
  } catch { return null; }
}

// Full key list, current key first. null when the rail does not answer with a usable list.
export async function fetchRailKeys(fetchFn = fetch) {
  for (const path of ["/prove/keys", "/.well-known/g402-keys.json"]) {
    const body = await getJson(fetchFn, path);
    const list = Array.isArray(body) ? body : body && Array.isArray(body.keys) ? body.keys : null;
    if (list && list.length && list.every((k) => k && typeof k.keyId === "string")) return list;
  }
  return null;
}

// Key events, paged. Best effort: an empty list when the endpoint is missing (the key entries carry their own sequence numbers).
export async function fetchRailKeyEvents(fetchFn = fetch) {
  const out = [];
  let from = 0;
  for (let page = 0; page < 10; page++) {
    const body = await getJson(fetchFn, `/prove/keys/events?from=${from}&limit=500`);
    const events = body && Array.isArray(body.events) ? body.events : null;
    if (!events || !events.length) break;
    out.push(...events);
    from += events.length;
    if (!(Number(body.total) > from)) break;
  }
  return out;
}

export async function loadKeyRows(db) {
  const [leaves, anchors] = await Promise.all([
    db.prepare("SELECT stream, seq, ref_type, ref_id, idx, leaf FROM anchor_leaves WHERE stream = 'uny:keys' AND ref_type = 'key-event' ORDER BY seq, idx LIMIT 2000").all(),
    db.prepare("SELECT stream, seq, block, tx, at FROM anchors WHERE stream = 'uny:keys' ORDER BY seq LIMIT 2000").all(),
  ]);
  return { leafRows: leaves.results, anchorRows: anchors.results };
}

// Body of GET /api/keys. A rail that cannot be read is a 503, never an empty list that reads as "no keys".
export async function buildKeysResponse({ db, fetchFn = fetch, now = () => new Date().toISOString() }) {
  const [railKeys, railEvents] = await Promise.all([fetchRailKeys(fetchFn), fetchRailKeyEvents(fetchFn)]);
  if (!railKeys) return { status: 503, body: { error: "keys_unavailable" } };
  const { leafRows, anchorRows } = await loadKeyRows(db);
  return { status: 200, body: { keys: keysView(railKeys, railEvents, leafRows, anchorRows), source: KEYS_SOURCE, generated_at: now() } };
}

// ---- receipts ----

// The time a receipt's batch was written: the `uny:rail` batch, else the `rail` batch. null when it has no batch yet.
export function batchTime(records) {
  for (const stream of ["uny:rail", "rail"]) {
    const r = (records || []).find((x) => x && x.anchor && x.anchor.stream === stream && x.anchor.at);
    if (r) return r.anchor.at;
  }
  return null;
}

export function receiptKeyId(body) {
  const r = body && (body.receipt || body);
  if (!r) return null;
  const id = r.signature_key_id || (r.signature && r.signature.key_id) || null;
  return typeof id === "string" && id ? id : null;
}

export function receiptKeyVerdict({ keyId, keys, records }) {
  if (!keyId) return { key_id: null, state: "unsigned", status_now: null, at: batchTime(records), line: "This receipt names no signing key." };
  const at = batchTime(records);
  const entry = (keys || []).find((k) => k.keyId === keyId) || null;
  const state = entry ? keyValidAt(entry, at) : "unknown";
  const status_now = entry ? str(entry.status) : null;
  const shown = status_now || "status not published";
  const line = {
    valid: `Signed by ${keyId}, valid at the time (${shown})`,
    invalid: `Signed by ${keyId}, not valid at the time (${shown})`,
    pending: `Pending anchor: signed by ${keyId}; the key is judged when this receipt's batch is written.`,
    unknown: `Signed by ${keyId}, which is not in the published key list.`,
  }[state];
  return { key_id: keyId, state, status_now, at, line };
}

// The receipt as the rail serves it, or null (missing or rail unreachable).
export async function fetchRailReceipt(ref, fetchFn = fetch) {
  return getJson(fetchFn, "/receipts/" + encodeURIComponent(ref));
}
