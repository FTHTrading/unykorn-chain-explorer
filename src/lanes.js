// Read-only views of product lanes (spec 102/103) from the public ledger mirror in D1.
// Tables: lane_items, agreements, lane_events (ledger-migrations/0003_lane_items.sql), written by the desk Worker.
// Only item ids, hashes, block numbers and transaction hashes are held there: nothing personal.
import { twox128, blake2b, toHex, fromHex } from "./hash.js";

export const RPC = "https://rpc.unykorn.org/uny-beta";
export const ITEM_RE = /^0x[0-9a-f]{64}$/;
export const LANE_RE = /^[a-z0-9-]{1,32}$/;
export const STATUSES = ["draft", "consented", "executed", "performed", "disputed", "closed", "revoked", "terminated"];
const TEMPLATE_KIND = 1;

// Storage key of pallet-registry Items[item]: twox128("Registry") ++ twox128("Items") ++ blake2_128(item) ++ item
// (Blake2_128Concat on a [u8; 32] key).
export function storageKeyFor(itemHex) {
  const item = fromHex(itemHex);
  const key = new Uint8Array(16 + 16 + 16 + item.length);
  key.set(twox128("Registry"), 0);
  key.set(twox128("Items"), 16);
  key.set(blake2b(item, 16), 32);
  key.set(item, 48);
  return toHex(key);
}

// "REGISTERED" once items exist on chain; before spec 103 is live the lane is only visible as anchored fingerprints.
export function laneLabel(s) {
  if (s.templates > 0 || s.newest.length > 0) return "REGISTERED (items)";
  if (s.anchors > 0) return "ANCHORED (fingerprints)";
  return "EMPTY";
}

// The one line under "Live UnyKorn Chain" on the home page; null means show nothing.
export function homeLine(s) {
  if (!s) return null;
  if (s.templates > 0) return `Legal-X catalog: ${s.templates} ${s.templates === 1 ? "template" : "templates"} registered`;
  if (s.anchors > 0) {
    const n = s.fingerprints ?? s.anchors; // fingerprints = leaves in the anchored batches; batches only as a fallback
    return `Legal-X catalog: ${n} ${n === 1 ? "fingerprint" : "fingerprints"} anchored`;
  }
  return null;
}

export async function laneSummary(env, laneName) {
  const lane = String(laneName);
  const stream = "uny:" + lane;
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  const [kinds, statuses, consents, sales, newest, anchorTotals, batches] = await Promise.all([
    q("SELECT kind, count(*) AS n FROM lane_items WHERE lane = ? AND active = 1 GROUP BY kind", lane).all(),
    q("SELECT a.status AS status, count(*) AS n FROM agreements a JOIN lane_items i ON i.item = a.item WHERE i.lane = ? GROUP BY a.status", lane).all(),
    q("SELECT COALESCE(sum(a.consents), 0) AS n FROM agreements a JOIN lane_items i ON i.item = a.item WHERE i.lane = ?", lane).first(),
    q("SELECT count(*) AS n FROM lane_events e JOIN lane_items i ON i.item = e.item WHERE i.lane = ? AND e.kind = 'sale'", lane).first(),
    q("SELECT item, kind, block, tx FROM lane_items WHERE lane = ? ORDER BY block DESC, item LIMIT 10", lane).all(),
    q("SELECT count(*) AS n, COALESCE(sum(count), 0) AS fp FROM anchors WHERE stream = ?", stream).first(),
    q("SELECT seq, count, root, block, tx, at FROM anchors WHERE stream = ? ORDER BY seq DESC LIMIT 5", stream).all(),
  ]);
  const agreements = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const r of statuses.results) if (r.status in agreements) agreements[r.status] = r.n;
  const out = {
    lane,
    templates: (kinds.results.find((r) => r.kind === TEMPLATE_KIND) || {}).n || 0,
    agreements,
    consents: (consents && consents.n) || 0,
    sales: (sales && sales.n) || 0,
    newest: newest.results.map((r) => ({ item: r.item, kind: r.kind, block: r.block, tx: r.tx })),
    anchors: (anchorTotals && anchorTotals.n) || 0,
    fingerprints: (anchorTotals && anchorTotals.fp) || 0,
    batches: batches.results.map((r) => ({ seq: r.seq, count: r.count, root: r.root, block: r.block, tx: r.tx, at: r.at })),
  };
  out.label = laneLabel(out);
  out.home = homeLine(out); // the sentence the home page shows, decided here so pages never re-implement it
  return out;
}

// One registry item with its agreement record and event trail; null for a malformed or unknown id.
export async function itemView(env, itemHex) {
  if (typeof itemHex !== "string" || !ITEM_RE.test(itemHex)) return null; // validated before any D1 query
  const row = await env.DB.prepare("SELECT item, lane, kind, owner, content_hash, metadata_hash, parent, block, tx, active, at FROM lane_items WHERE item = ?").bind(itemHex).first();
  if (!row) return null;
  const [agr, events] = await Promise.all([
    env.DB.prepare("SELECT template, status, parties, consents, jurisdiction, block, tx, at FROM agreements WHERE item = ?").bind(itemHex).first(),
    env.DB.prepare("SELECT kind, detail, block, tx, at FROM lane_events WHERE item = ? ORDER BY id").bind(itemHex).all(),
  ]);
  return {
    item: row.item, lane: row.lane, kind: row.kind, owner: row.owner,
    content_hash: row.content_hash, metadata_hash: row.metadata_hash, parent: row.parent,
    active: row.active === 1, block: row.block, tx: row.tx, at: row.at,
    agreement: agr ? { template: agr.template, status: agr.status, parties: agr.parties, consents: agr.consents, jurisdiction: agr.jurisdiction, block: agr.block, tx: agr.tx, at: agr.at } : null,
    events: events.results.map((e) => ({ kind: e.kind, detail: e.detail, block: e.block, tx: e.tx, at: e.at })),
    verify: { rpc: RPC, storage_key: storageKeyFor(itemHex) },
  };
}
