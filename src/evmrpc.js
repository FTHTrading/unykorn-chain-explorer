// Public read-only gateway to the UnyKorn EVM record chain (Besu QBFT, chain 37332). Only allowlisted read methods pass;
// writes, signing, filters, subscriptions, admin and consensus votes never do. eth_getLogs is limited to the AnchorRegistry
// contracts over an explicit, bounded block range (per call and per request), so the gateway cannot be used to load the origin.
export const EVM_CHAIN_ID = 37332;
// AnchorRegistry v1 (0x81d1…CF46, history) and v2 (0xbd75…318f, current; unykorn-chain ADR-0006). Lower-case for comparison.
export const REGISTRIES = ["0x81d1a818140b91b59542f822c9cd9b3ebd4dcf46", "0xbd755333f1b6159bf48a930b61589ca5bc45318f"];
// Largest fromBlock..toBlock span one eth_getLogs may cover (about 5.5 hours at 2 s blocks), and the sum over one request.
export const LOGS_MAX_RANGE = 10000;
export const LOGS_MAX_RANGE_PER_REQUEST = 20000;
export const MAX_BATCH = 20;
// Largest request body accepted, in bytes. The biggest legitimate call (20 eth_getLogs with two addresses) is under 4 KiB.
export const MAX_BODY_BYTES = 16 * 1024;

export const EVM_READ_METHODS = new Set([
  "eth_chainId", "net_version", "eth_blockNumber",
  "eth_getBlockByNumber", "eth_getBlockByHash", "eth_getTransactionByHash", "eth_getTransactionReceipt",
  "eth_getLogs",
  "qbft_getValidatorsByBlockNumber",
]);

const HEX_QUANTITY = /^0x[0-9a-fA-F]{1,16}$/;
const HEX_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HEX_HASH = /^0x[0-9a-fA-F]{64}$/;

// eth_getLogs filter rules: exactly one filter object; address required and only an AnchorRegistry; either blockHash, or
// fromBlock and toBlock as hex quantities with fromBlock <= toBlock and a span of at most LOGS_MAX_RANGE. Tags are refused.
// Returns { error } or { range } (blocks covered, 1 for blockHash).
function screenLogs(params) {
  if (!Array.isArray(params) || params.length !== 1) return { error: "eth_getLogs needs exactly one filter object" };
  const f = params[0];
  if (!f || typeof f !== "object" || Array.isArray(f)) return { error: "eth_getLogs needs one filter object" };
  const addrs = Array.isArray(f.address) ? f.address : [f.address];
  if (!addrs.length || !addrs.every((a) => typeof a === "string" && HEX_ADDRESS.test(a) && REGISTRIES.includes(a.toLowerCase()))) return { error: "eth_getLogs address must be an AnchorRegistry contract" };
  if (f.blockHash !== undefined) {
    if (typeof f.blockHash !== "string" || !HEX_HASH.test(f.blockHash)) return { error: "eth_getLogs blockHash must be a 32-byte hex hash" };
    if (f.fromBlock !== undefined || f.toBlock !== undefined) return { error: "eth_getLogs takes blockHash or a block range, not both" };
    return { range: 1 };
  }
  if (typeof f.fromBlock !== "string" || !HEX_QUANTITY.test(f.fromBlock) || typeof f.toBlock !== "string" || !HEX_QUANTITY.test(f.toBlock)) return { error: "eth_getLogs needs fromBlock and toBlock as hex block numbers (no tags)" };
  const from = BigInt(f.fromBlock), to = BigInt(f.toBlock);
  if (to < from) return { error: "eth_getLogs block range is reversed" };
  if (to - from > BigInt(LOGS_MAX_RANGE)) return { error: `eth_getLogs block range is larger than ${LOGS_MAX_RANGE} blocks` };
  return { range: Number(to - from) + 1 };
}

// Returns { ok, error } for one JSON-RPC request object or a batch (max MAX_BATCH).
export function screenEvm(body) {
  const list = Array.isArray(body) ? body : [body];
  if (!list.length || list.length > MAX_BATCH) return { ok: false, error: `batch must have 1 to ${MAX_BATCH} calls` };
  let blocks = 0;
  for (const c of list) {
    if (!c || typeof c !== "object" || Array.isArray(c) || c.jsonrpc !== "2.0" || typeof c.method !== "string") return { ok: false, error: "not a JSON-RPC 2.0 call" };
    if (c.params !== undefined && !Array.isArray(c.params)) return { ok: false, error: "params must be an array" };
    if (!EVM_READ_METHODS.has(c.method)) return { ok: false, error: `method not available on the public gateway: ${String(c.method).slice(0, 60)}` };
    if (c.method === "eth_getLogs") {
      const r = screenLogs(c.params);
      if (r.error) return { ok: false, error: r.error };
      blocks += r.range;
      if (blocks > LOGS_MAX_RANGE_PER_REQUEST) return { ok: false, error: `eth_getLogs ranges in one request cover more than ${LOGS_MAX_RANGE_PER_REQUEST} blocks` };
    }
  }
  return { ok: true };
}

// Key for the per-client rate limit: the connecting address only. Nothing else about the request is kept.
export function clientKey(request) {
  const ip = request && request.headers && typeof request.headers.get === "function" ? request.headers.get("cf-connecting-ip") : null;
  return ip || "unknown";
}

// Headers for the origin: JSON plus, when the origin sits behind Cloudflare Access, the service token from Worker secrets.
export function originHeaders(env) {
  const h = { "content-type": "application/json" };
  if (env && env.EVM_ACCESS_ID && env.EVM_ACCESS_SECRET) { h["cf-access-client-id"] = env.EVM_ACCESS_ID; h["cf-access-client-secret"] = env.EVM_ACCESS_SECRET; }
  return h;
}

// Only a 2xx JSON answer from the origin is relayed. Redirects (an Access login page), 5xx (tunnel down) and non-JSON bodies
// name the private origin host, so they are replaced by a fixed message.
export function relayable(response) {
  if (!response || !response.ok) return false;
  const ct = String(response.headers && typeof response.headers.get === "function" ? response.headers.get("content-type") : "").toLowerCase();
  return ct.includes("application/json");
}
