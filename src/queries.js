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
