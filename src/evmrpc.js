// Public read-only gateway to the UnyKorn EVM record chain (Besu QBFT, chain 37332). Only allowlisted read methods pass;
// writes, signing, filters, subscriptions, admin and consensus votes never do. eth_getLogs is limited to the AnchorRegistry
// contracts over an explicit, bounded block range, so the gateway cannot be used to scan the chain or load the origin.
export const EVM_CHAIN_ID = 37332;
// AnchorRegistry v1 (0x81d1…CF46, history) and v2 (0xbd75…318f, current; unykorn-chain ADR-0006). Lower-case for comparison.
export const REGISTRIES = ["0x81d1a818140b91b59542f822c9cd9b3ebd4dcf46", "0xbd755333f1b6159bf48a930b61589ca5bc45318f"];
// Largest fromBlock..toBlock span one eth_getLogs may cover (about 5.5 hours at 2 s blocks).
export const LOGS_MAX_RANGE = 10000;
export const MAX_BATCH = 20;

export const EVM_READ_METHODS = new Set([
  "eth_chainId", "net_version", "eth_blockNumber",
  "eth_getBlockByNumber", "eth_getBlockByHash", "eth_getTransactionByHash", "eth_getTransactionReceipt",
  "eth_getLogs",
  "qbft_getValidatorsByBlockNumber",
]);

const HEX_QUANTITY = /^0x[0-9a-fA-F]{1,16}$/;
const HEX_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HEX_HASH = /^0x[0-9a-fA-F]{64}$/;

// eth_getLogs filter rules: address required and only an AnchorRegistry; either blockHash, or fromBlock and toBlock as hex
// quantities with fromBlock <= toBlock and a span of at most LOGS_MAX_RANGE. Tags (latest, earliest, pending) are refused.
function screenLogs(params) {
  const f = Array.isArray(params) ? params[0] : null;
  if (!f || typeof f !== "object" || Array.isArray(f)) return "eth_getLogs needs one filter object";
  const addrs = Array.isArray(f.address) ? f.address : [f.address];
  if (!addrs.length || !addrs.every((a) => typeof a === "string" && HEX_ADDRESS.test(a) && REGISTRIES.includes(a.toLowerCase()))) return "eth_getLogs address must be an AnchorRegistry contract";
  if (f.blockHash !== undefined) {
    if (typeof f.blockHash !== "string" || !HEX_HASH.test(f.blockHash)) return "eth_getLogs blockHash must be a 32-byte hex hash";
    if (f.fromBlock !== undefined || f.toBlock !== undefined) return "eth_getLogs takes blockHash or a block range, not both";
    return null;
  }
  if (typeof f.fromBlock !== "string" || !HEX_QUANTITY.test(f.fromBlock) || typeof f.toBlock !== "string" || !HEX_QUANTITY.test(f.toBlock)) return "eth_getLogs needs fromBlock and toBlock as hex block numbers (no tags)";
  const from = BigInt(f.fromBlock), to = BigInt(f.toBlock);
  if (to < from) return "eth_getLogs block range is reversed";
  if (to - from > BigInt(LOGS_MAX_RANGE)) return `eth_getLogs block range is larger than ${LOGS_MAX_RANGE} blocks`;
  return null;
}

// Returns { ok, error } for one JSON-RPC request object or a batch (max MAX_BATCH).
export function screenEvm(body) {
  const list = Array.isArray(body) ? body : [body];
  if (!list.length || list.length > MAX_BATCH) return { ok: false, error: `batch must have 1 to ${MAX_BATCH} calls` };
  for (const c of list) {
    if (!c || typeof c !== "object" || c.jsonrpc !== "2.0" || typeof c.method !== "string") return { ok: false, error: "not a JSON-RPC 2.0 call" };
    if (c.params !== undefined && !Array.isArray(c.params)) return { ok: false, error: "params must be an array" };
    if (!EVM_READ_METHODS.has(c.method)) return { ok: false, error: `method not available on the public gateway: ${String(c.method).slice(0, 60)}` };
    if (c.method === "eth_getLogs") { const e = screenLogs(c.params); if (e) return { ok: false, error: e }; }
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
