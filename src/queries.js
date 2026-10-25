// Read-only views over the desk ledger tables. Only fingerprints, ids, counts and public transaction hashes leave here.
export const PUBLIC_VERIFY_STREAMS = ["rail", "agents", "uny:rail", "uny:agents"]; // desk records are internal: verify them on the desk
export const STREAM_LABEL = { desk: "Desk records", rail: "Payments (x402 + MPP)", agents: "Agent IDs (ERC-8004)", "uny:desk": "Desk records", "uny:rail": "Payments (x402 + MPP)", "uny:agents": "Agent IDs (ERC-8004)" };
export const chainOf = (stream) => (String(stream).startsWith("uny:") ? "UnyKorn Chain" : "Record chain");

export function cleanRef(ref) {
  const r = typeof ref === "string" ? ref.trim() : "";
  return /^[A-Za-z0-9@:._-]{3,100}$/.test(r) ? r : null;
}

export function publicBatch(a) {
  return { stream: a.stream, seq: a.seq, root: a.root, prev_root: a.prev_root, count: a.count, first_ref: a.first_ref, last_ref: a.last_ref, tx: a.tx, block: a.block, at: a.at };
}

export function publicCheckpoint(c) {
  return { block: c.block, block_hash: c.block_hash, digest: c.digest, summary: c.summary, base_tx: c.base_tx, base_block: c.base_block, at: c.at };
}

export function verifyAllowed(leafRow) {
  return !!leafRow && PUBLIC_VERIFY_STREAMS.includes(leafRow.stream);
}

// AnchorRegistry v1 (pre-review build), read-only history since unykorn-chain ADR-0006.
export const LEGACY_REGISTRY = "0x81d1a818140b91B59542F822C9cD9b3eBD4dCF46";
// The record contract shown publicly = the contract of the newest EVM batch (D1 `anchors.contract`).
export function registryOf(row) {
  const c = row && typeof row.contract === "string" && /^0x[0-9a-fA-F]{40}$/.test(row.contract) ? row.contract : null;
  if (!c || c.toLowerCase() === LEGACY_REGISTRY.toLowerCase()) return { registry: LEGACY_REGISTRY, previous: [] };
  return { registry: c, previous: [LEGACY_REGISTRY] };
}

// The first daily Base checkpoint whose summary lists this record chain stream at or past `seq`. UnyKorn Chain
// streams (uny:*) are not in the summary; they are finalized on UnyKorn Chain itself.
export function coveringCheckpoint(checkpoints, stream, seq) {
  let best = null;
  for (const c of checkpoints || []) {
    let s;
    try { s = JSON.parse(c.summary); } catch { continue; }
    const st = s && s.streams && s.streams[stream];
    if (!st || !(st.seq >= seq)) continue;
    if (!best || c.block < best.block) best = c;
  }
  return best;
}

// "batch:desk:42" -> a whole batch of a record chain stream (desk records stay private; their batch fingerprint is public).
export function batchRef(ref) {
  const m = /^batch:(desk|rail|agents):([1-9][0-9]{0,8})$/.exec(String(ref || ""));
  return m ? { stream: m[1], seq: Number(m[2]) } : null;
}
