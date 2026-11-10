// Public read-only gateway rules for the UnyKorn Record Chain (Hyperledger Besu QBFT, chainId 37332).
// One module, two enforcement points: the explorer Worker (/api/evm) and the proxy on the rail host that sits in front of
// Besu (rail/besu-rpc-proxy.mjs). Only the allowlisted read methods below pass, each with checked parameters; writes,
// signing, filters, subscriptions, admin, debug, txpool and QBFT validator votes never do.
export const EVM_CHAIN_ID = 37332;
// AnchorRegistry v2, the current record contract (unykorn-chain ADR-0006). eth_call may only target this address.
export const REGISTRY = "0xbd755333f1b6159bf48a930b61589ca5bc45318f";
export const MAX_BODY_BYTES = 16 * 1024;
export const MAX_BATCH = 20;
// Largest eth_getLogs block span per call (fromBlock..toBlock inclusive) and summed over one request.
export const LOGS_MAX_RANGE = 2000;
export const LOGS_MAX_RANGE_PER_REQUEST = 10000;
// Header that carries the shared secret from the Worker to the rail proxy. The value lives only in a Worker secret and in
// a root-owned mode-600 file on the rail host.
export const SECRET_HEADER = "x-unykorn-gateway-secret";

export const EVM_READ_METHODS = new Set([
  "eth_chainId", "net_version", "web3_clientVersion", "eth_blockNumber",
  "eth_getBlockByNumber", "eth_getBlockByHash", "eth_getTransactionByHash", "eth_getTransactionReceipt",
  "eth_getLogs", "eth_call", "eth_getCode", "eth_getBalance",
  "qbft_getValidatorsByBlockNumber",
]);

const QTY = /^0x(0|[1-9a-fA-F][0-9a-fA-F]{0,15})$/;
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;
const DATA = /^0x([0-9a-fA-F]{2}){0,4096}$/;
const TAGS = new Set(["latest", "earliest", "safe", "finalized"]);
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isTag = (x) => typeof x === "string" && (TAGS.has(x) || QTY.test(x));
const isAddr = (x) => typeof x === "string" && ADDR.test(x);
const isHash = (x) => typeof x === "string" && HASH.test(x);

function screenLogs(p) {
  if (p.length !== 1 || !isObj(p[0])) return { error: "eth_getLogs needs exactly one filter object" };
  const f = p[0];
  for (const k of Object.keys(f)) if (!["address", "fromBlock", "toBlock", "blockHash", "topics"].includes(k)) return { error: "eth_getLogs filter field not allowed: " + k.slice(0, 30) };
  const addrs = Array.isArray(f.address) ? f.address : [f.address];
  if (!addrs.length || addrs.length > 4 || !addrs.every(isAddr)) return { error: "eth_getLogs needs an address (1 to 4 contract addresses)" };
  if (f.topics !== undefined) {
    if (!Array.isArray(f.topics) || f.topics.length > 4) return { error: "eth_getLogs topics must be an array of at most 4" };
    for (const t of f.topics) {
      if (t === null || isHash(t)) continue;
      if (Array.isArray(t) && t.length >= 1 && t.length <= 4 && t.every(isHash)) continue;
      return { error: "eth_getLogs topics must be 32-byte hashes" };
    }
  }
  if (f.blockHash !== undefined) {
    if (!isHash(f.blockHash)) return { error: "eth_getLogs blockHash must be a 32-byte hex hash" };
    if (f.fromBlock !== undefined || f.toBlock !== undefined) return { error: "eth_getLogs takes blockHash or a block range, not both" };
    return { range: 1 };
  }
  if (typeof f.fromBlock !== "string" || !QTY.test(f.fromBlock) || typeof f.toBlock !== "string" || !QTY.test(f.toBlock)) return { error: "eth_getLogs needs fromBlock and toBlock as hex block numbers (no tags)" };
  const from = BigInt(f.fromBlock), to = BigInt(f.toBlock);
  if (to < from) return { error: "eth_getLogs block range is reversed" };
  if (to - from + 1n > BigInt(LOGS_MAX_RANGE)) return { error: `eth_getLogs block range is larger than ${LOGS_MAX_RANGE} blocks` };
  return { range: Number(to - from) + 1 };
}

function screenCall(p) {
  if (p.length < 1 || p.length > 2 || !isObj(p[0])) return { error: "eth_call needs a call object and an optional block" };
  const c = p[0];
  for (const k of Object.keys(c)) if (!["to", "data", "input", "from"].includes(k)) return { error: "eth_call field not allowed: " + k.slice(0, 30) };
  if (!isAddr(c.to) || c.to.toLowerCase() !== REGISTRY) return { error: "eth_call is only open for the record contract " + REGISTRY };
  if (c.from !== undefined && !isAddr(c.from)) return { error: "eth_call from must be an address" };
  for (const k of ["data", "input"]) if (c[k] !== undefined && (typeof c[k] !== "string" || !DATA.test(c[k]))) return { error: "eth_call " + k + " must be hex bytes up to 4 KiB" };
  if (p.length === 2 && !isTag(p[1])) return { error: "eth_call block must be a hex number or latest, earliest, safe or finalized" };
  return {};
}

// Parameter rules per method. Each returns {} when fine, { error } otherwise, and { range } for eth_getLogs.
function screenParams(method, p) {
  switch (method) {
    case "eth_chainId": case "net_version": case "web3_clientVersion": case "eth_blockNumber":
      return p.length === 0 ? {} : { error: method + " takes no parameters" };
    case "eth_getBlockByNumber":
      return p.length === 2 && isTag(p[0]) && typeof p[1] === "boolean" ? {} : { error: "eth_getBlockByNumber needs [block, boolean]" };
    case "eth_getBlockByHash":
      return p.length === 2 && isHash(p[0]) && typeof p[1] === "boolean" ? {} : { error: "eth_getBlockByHash needs [hash, boolean]" };
    case "eth_getTransactionByHash": case "eth_getTransactionReceipt":
      return p.length === 1 && isHash(p[0]) ? {} : { error: method + " needs [transaction hash]" };
    case "eth_getCode": case "eth_getBalance":
      return (p.length === 1 || p.length === 2) && isAddr(p[0]) && (p.length === 1 || isTag(p[1])) ? {} : { error: method + " needs [address, block]" };
    case "qbft_getValidatorsByBlockNumber":
      return p.length === 1 && isTag(p[0]) ? {} : { error: "qbft_getValidatorsByBlockNumber needs [block]" };
    case "eth_getLogs": return screenLogs(p);
    case "eth_call": return screenCall(p);
    default: return { error: "method not available on the public gateway" };
  }
}

// Returns { ok: true } or { ok: false, error } for one JSON-RPC request object or a batch (1 to MAX_BATCH calls).
export function screenEvm(body) {
  const list = Array.isArray(body) ? body : [body];
  if (!list.length || list.length > MAX_BATCH) return { ok: false, error: `batch must have 1 to ${MAX_BATCH} calls` };
  let blocks = 0;
  for (const c of list) {
    if (!isObj(c) || c.jsonrpc !== "2.0" || typeof c.method !== "string") return { ok: false, error: "not a JSON-RPC 2.0 call" };
    if (c.id !== undefined && c.id !== null && typeof c.id !== "number" && !(typeof c.id === "string" && c.id.length <= 64)) return { ok: false, error: "id must be a number or a short string" };
    if (!EVM_READ_METHODS.has(c.method)) return { ok: false, error: `method not available on the public gateway: ${String(c.method).slice(0, 60)}` };
    if (c.params !== undefined && !Array.isArray(c.params)) return { ok: false, error: "params must be an array" };
    const r = screenParams(c.method, c.params || []);
    if (r.error) return { ok: false, error: r.error };
    if (r.range) {
      blocks += r.range;
      if (blocks > LOGS_MAX_RANGE_PER_REQUEST) return { ok: false, error: `eth_getLogs ranges in one request cover more than ${LOGS_MAX_RANGE_PER_REQUEST} blocks` };
    }
  }
  return { ok: true };
}

// The request as forwarded: only jsonrpc, id, method and params, so nothing else a client sends reaches Besu.
export function normalize(body) {
  const one = (c) => ({ jsonrpc: "2.0", id: c.id === undefined ? null : c.id, method: c.method, params: c.params || [] });
  return Array.isArray(body) ? body.map(one) : one(body);
}

// Per-call errors from Besu are replaced by fixed messages chosen by code; their text and data are never relayed.
const FIXED = { "-32602": "invalid parameters", "-32601": "method not available on the public gateway", "3": "execution reverted", "-32015": "execution reverted" };
function fixedCallError(e) {
  const code = Number.isInteger(e && e.code) ? e.code : -32000;
  return { code: FIXED[String(code)] ? code : -32000, message: FIXED[String(code)] || "the record chain could not answer this call" };
}
// Shapes Besu's answer for relay: only jsonrpc, id and result (or a fixed error) per call. Returns null when the answer
// is not a JSON-RPC response of the same shape as the request (single vs batch), so the caller sends a fixed error.
export function sanitizeAnswer(out, request) {
  const one = (x) => {
    if (!isObj(x)) return null;
    if (x.error !== undefined) return { jsonrpc: "2.0", id: x.id === undefined ? null : x.id, error: fixedCallError(x.error) };
    if (!("result" in x)) return null;
    return { jsonrpc: "2.0", id: x.id === undefined ? null : x.id, result: x.result };
  };
  if (Array.isArray(request)) {
    if (!Array.isArray(out)) return null;
    const list = out.map(one);
    return list.every(Boolean) ? list : null;
  }
  return Array.isArray(out) ? null : one(out);
}

export function rpcErrorBody(code, message, id = null) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}
