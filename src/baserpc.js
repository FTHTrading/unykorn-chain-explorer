// Base JSON-RPC reads for server-side checks, with fallback. The keyed endpoint (Worker secret BASE_RPC) goes first when
// set; public nodes follow. Any HTTP error, timeout, non-JSON body or JSON-RPC error moves on to the next node.
const PUBLIC_BASE_RPCS = ["https://mainnet.base.org", "https://base-rpc.publicnode.com"];

export function baseRpcs(env = {}) {
  return [env.BASE_RPC, ...PUBLIC_BASE_RPCS].filter((u, i, a) => typeof u === "string" && u && a.indexOf(u) === i);
}

export async function baseCall(env, { method, params }, fetchImpl = fetch) {
  let last = null;
  for (const url of baseRpcs(env)) {
    try {
      const r = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "unykorn-site/1" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) { last = new Error("http " + r.status); continue; }
      const j = await r.json();
      if (!j || j.error || !("result" in j)) { last = new Error("rpc error"); continue; }
      return j;
    } catch (e) { last = e; }
  }
  throw last || new Error("no Base RPC answered");
}
