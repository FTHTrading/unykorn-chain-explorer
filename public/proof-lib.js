// Proof checks that run in the visitor's browser (and in the Worker and the tests: same file, no dependencies).
// Nothing here trusts the server: leaves are rebuilt from the receipt, roots from the Merkle path, the checkpoint
// digest from its published summary, and the Base transaction is read from a public Base RPC.

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

export const hexToBytes = (h) => {
  const s = String(h).replace(/^0x/, "");
  if (s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error("not hex");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
};
export const bytesToHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const bare = (h) => String(h || "").replace(/^0x/, "").toLowerCase();

export async function sha256Hex(data) {
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  return bytesToHex(new Uint8Array(await subtle.digest("SHA-256", bytes)));
}

// Canonical JSON used by the anchor job: keys sorted at every level, undefined dropped.
export function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value === undefined ? null : value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  return "{" + Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
}

// RFC 8785 (JCS) for plain JSON values, as the rail signs receipts. Anything that is not plain JSON throws.
export function jcs(v) {
  if (v === null || typeof v === "boolean" || typeof v === "string") return JSON.stringify(v);
  if (typeof v === "number") { if (!Number.isFinite(v)) throw new Error("jcs: non-finite number"); return JSON.stringify(v); }
  if (Array.isArray(v)) return "[" + v.map((x) => (x === undefined ? "null" : jcs(x))).join(",") + "]";
  if (typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + jcs(v[k])).join(",") + "}";
  }
  throw new Error("jcs: unsupported value");
}

// The receipt fields the anchor job fingerprints (stable public fields; the shortened payer address is not one).
export function receiptLeafRow(x) {
  return {
    receipt_id: x.receipt_id, at: x.at, task: x.task, rail: x.rail, amount_usd: x.amount_usd, tx_hash: x.tx_hash || null,
    settled_by: x.settled_by || null, payer_class: x.payer_class, result_sha256: x.result_sha256 || null, signature_key_id: x.signature_key_id || null,
  };
}

// What the receipt card shows. Never the payer address, even in its shortened public form.
export function publicReceiptView(x) {
  const v = {};
  for (const k of ["receipt_id", "task", "rail", "amount_usd", "tx_hash", "result_sha256", "signature_key_id", "at", "payer_class", "settled_by"]) v[k] = x[k] === undefined ? null : x[k];
  return v;
}

export const leafOf = (type, row) => sha256Hex("unykorn-leaf-v1:" + type + ":" + canonical(row));

async function pair(a, b) {
  const c = new Uint8Array(64);
  c.set(hexToBytes(a)); c.set(hexToBytes(b), 32);
  return sha256Hex(c);
}

// Pairwise SHA-256, odd node duplicated: the same tree as the anchor jobs.
export async function merkleRoot(leaves) {
  if (!leaves.length) throw new Error("no leaves");
  let level = leaves.slice();
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(await pair(level[i], level[i + 1] || level[i]));
    level = next;
  }
  return level[0];
}

// Sibling path from leaf `index` to the root. side = where the sibling sits.
export async function merklePath(leaves, index) {
  const path = [];
  let level = leaves.slice(), i = index;
  while (level.length > 1) {
    const isRight = i % 2 === 1;
    path.push({ side: isRight ? "left" : "right", hash: isRight ? level[i - 1] : level[i + 1] || level[i] });
    const next = [];
    for (let k = 0; k < level.length; k += 2) next.push(await pair(level[k], level[k + 1] || level[k]));
    level = next; i = Math.floor(i / 2);
  }
  return path;
}

// Walk a path up; returns the root and every intermediate hash (for display).
export async function rootFromPath(leaf, path, steps) {
  let h = bare(leaf);
  for (const s of path || []) {
    h = s.side === "right" ? await pair(h, bare(s.hash)) : await pair(bare(s.hash), h);
    if (steps) steps.push(h);
  }
  return h;
}

// ---- keccak-256 (Ethereum's original Keccak padding 0x01) ----
const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];
const M64 = (1n << 64n) - 1n;
const rotl = (x, n) => (n === 0 ? x : ((x << BigInt(n)) | (x >> BigInt(64 - n))) & M64);
function keccakF(s) {
  for (let r = 0; r < 24; r++) {
    const C = [0, 1, 2, 3, 4].map((x) => s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20]);
    for (let x = 0; x < 5; x++) { const d = C[(x + 4) % 5] ^ rotl(C[(x + 1) % 5], 1); for (let y = 0; y < 25; y += 5) s[x + y] ^= d; }
    const B = new Array(25);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) B[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(s[x + 5 * y], ROT[x + 5 * y]);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 25; y += 5) s[x + y] = B[x + y] ^ (~B[(x + 1) % 5 + y] & M64 & B[(x + 2) % 5 + y]);
    s[0] ^= RC[r];
  }
}
export function keccak256Hex(bytes) {
  const rate = 136, s = new Array(25).fill(0n);
  const padded = new Uint8Array(Math.ceil((bytes.length + 1) / rate) * rate);
  padded.set(bytes); padded[bytes.length] ^= 0x01; padded[padded.length - 1] ^= 0x80;
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) { let lane = 0n; for (let b = 7; b >= 0; b--) lane = (lane << 8n) | BigInt(padded[off + i * 8 + b]); s[i] ^= lane; }
    keccakF(s);
  }
  let out = "";
  for (let i = 0; i < 4; i++) { let lane = s[i]; for (let b = 0; b < 8; b++) { out += Number(lane & 0xffn).toString(16).padStart(2, "0"); lane >>= 8n; } }
  return out;
}

// The checkpoint job writes keccak-256 of the summary text exactly as published.
export const checkpointDigest = (summaryText) => "0x" + keccak256Hex(enc.encode(summaryText));

// Base calldata: "UNYKORN1" (8 bytes) + digest (32 bytes) + record chain block number (8 bytes, big-endian).
export function decodeCheckpointCalldata(input) {
  const h = bare(input);
  if (h.length !== 96) return { ok: false, reason: "calldata is " + h.length / 2 + " bytes, expected 48" };
  const prefix = new TextDecoder().decode(hexToBytes(h.slice(0, 16)));
  if (prefix !== "UNYKORN1") return { ok: false, reason: "no UNYKORN1 marker" };
  return { ok: true, prefix, digest: "0x" + h.slice(16, 80), block: Number(BigInt("0x" + h.slice(80, 96))) };
}

// A record chain batch reaches a Base checkpoint through its stream's hash chain: each later batch names the root of
// the one before it (prev_root), up to the batch whose root the checkpoint summary lists for that stream.
export function linkToCheckpoint(start, chain, summary) {
  const want = summary && summary.streams && summary.streams[start.stream];
  if (!want) return { ok: false, reason: "the checkpoint does not list stream " + start.stream };
  if (!chain.length || bare(chain[0].root) !== bare(start.root)) return { ok: false, reason: "the chain does not start at this batch" };
  for (let i = 1; i < chain.length; i++) {
    if (chain[i].seq !== chain[i - 1].seq + 1) return { ok: false, reason: "batch " + (chain[i - 1].seq + 1) + " is missing" };
    if (bare(chain[i].prev_root) !== bare(chain[i - 1].root)) return { ok: false, reason: "batch " + chain[i].seq + " does not point at batch " + chain[i - 1].seq };
  }
  const last = chain[chain.length - 1];
  if (bare(last.root) !== bare(want.root) || last.seq !== want.seq) return { ok: false, reason: "the last batch is not the one in the checkpoint" };
  return { ok: true, steps: chain.length - 1 };
}

// ---- Ed25519 receipt signatures (rail: _ops_receipt_sign.cjs) ----
export const RECEIPT_DOMAIN = "genesis402-payment-receipt/1";
export function receiptMessage(receipt) {
  const body = Object.assign({}, receipt); delete body.signature;
  return enc.encode(RECEIPT_DOMAIN + "\n" + jcs(body));
}
// Never throws. publicKeyHex = the 32-byte key published at twin.unykorn.org/prove/keys.
export async function verifyReceiptSignature(receipt, publicKeyHex) {
  const s = receipt && receipt.signature;
  if (!s) return { valid: false, reason: "this copy carries no signature (the public copy leaves it out; use the copy the buyer received)" };
  if (s.alg !== "ed25519" || s.domain !== RECEIPT_DOMAIN || !/^[0-9a-f]{128}$/.test(String(s.value))) return { valid: false, reason: "unsupported or malformed signature block" };
  let key;
  try { key = await subtle.importKey("raw", hexToBytes(publicKeyHex), { name: "Ed25519" }, false, ["verify"]); }
  catch (e) { return { valid: false, reason: /not hex|length|Invalid|Data/i.test(String(e && e.message)) ? "bad public key" : "this browser cannot check Ed25519 signatures" }; }
  let ok = false;
  try { ok = await subtle.verify({ name: "Ed25519" }, key, hexToBytes(s.value), receiptMessage(receipt)); } catch (e) { ok = false; }
  return ok ? { valid: true, key_id: s.key_id } : { valid: false, reason: "signature does not match this receipt" };
}

// ERC-8004 agent card record, as the anchor job writes it: id = name@first16(card_sha256).
export async function agentLeafRow(name, card) {
  return { name, card_sha256: await sha256Hex(canonical(card)), card };
}
