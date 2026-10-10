// Public read-only gateway to UnyKorn Chain Beta. Only allowlisted read methods pass; writes and admin calls never do.
export const UNY_ORIGIN = "https://rpc.unykorn.org/uny-beta";

export const READ_METHODS = new Set([
  "system_chain", "system_name", "system_version", "system_properties", "system_health", "system_chainType",
  "chain_getHeader", "chain_getBlock", "chain_getBlockHash", "chain_getFinalizedHead",
  "state_getRuntimeVersion", "state_getMetadata", "state_getStorage", "state_getKeysPaged", "state_queryStorageAt", "state_call",
  "rpc_methods", "grandpa_roundState",
]);

// Returns { ok, error } for one JSON-RPC request object or a batch (max 20).
export function screen(body) {
  const list = Array.isArray(body) ? body : [body];
  if (!list.length || list.length > 20) return { ok: false, error: "batch must have 1 to 20 calls" };
  for (const c of list) {
    if (!c || c.jsonrpc !== "2.0" || typeof c.method !== "string") return { ok: false, error: "not a JSON-RPC 2.0 call" };
    if (!READ_METHODS.has(c.method)) return { ok: false, error: `method not available on the public gateway: ${String(c.method).slice(0, 60)}` };
    if (c.params !== undefined && !Array.isArray(c.params)) return { ok: false, error: "params must be an array" };
  }
  return { ok: true };
}
