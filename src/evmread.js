// Record chain (Hyperledger Besu QBFT, chainId 37332) read for the explorer's own feeds: the validator set and who
// proposed the last `window` blocks.
//
// Besu's RPC is bound to the rail host only. The read goes to the read-only proxy that already runs there
// (unykorn-besu-rpc-proxy, 127.0.0.1:8560, reached through a Cloudflare tunnel hostname named by the EVM_ORIGIN var). The
// proxy answers only requests that carry the shared secret (EVM_GATEWAY_SECRET, a Worker secret) and only allowlisted read
// methods, at most 20 calls per request. This module opens nothing to the public: it is called server-side only.
//
// Fails closed and plainly: without both settings, or on any answer that is not exactly what was asked for, it returns
// { ok: false, reason } with one of the fixed sentences below. Origin text, addresses and the secret never leave here.
// The header name, batch cap and chain id are the rail proxy's own (src/evmrpc.js is the file that runs on the rail).
import { EVM_CHAIN_ID, SECRET_HEADER, MAX_BATCH } from "./evmrpc.js";
export { EVM_CHAIN_ID, SECRET_HEADER, MAX_BATCH };
export const REASON = {
  not_set_up: "record chain read is not set up on this site",
  no_answer: "the record chain gateway did not answer",
  wrong_chain: "the gateway answered for a different chain",
};
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const QTY = /^0x[0-9a-fA-F]{1,16}$/;

async function batch(origin, secret, calls, fetchFn) {
  const body = calls.map((c, i) => ({ jsonrpc: "2.0", id: i, method: c[0], params: c[1] || [] }));
  const r = await fetchFn(origin, { method: "POST", headers: { "content-type": "application/json", [SECRET_HEADER]: secret }, body: JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(8000) });
  if (!r || r.status !== 200 || !String(r.headers.get("content-type") || "").toLowerCase().includes("application/json")) throw new Error("no answer");
  const j = JSON.parse(await r.text());
  if (!Array.isArray(j)) throw new Error("no answer");
  const byId = new Map(j.map((x) => [x && x.id, x]));
  return body.map((c) => { const x = byId.get(c.id); if (!x || x.error || !("result" in x)) throw new Error("no answer"); return x.result; });
}

export async function evmRead(env, window = 24, fetchFn = fetch) {
  const origin = env && env.EVM_ORIGIN, secret = env && env.EVM_GATEWAY_SECRET;
  if (!origin || !secret) return { ok: false, reason: REASON.not_set_up };
  try {
    const [chainId, headHex, set] = await batch(origin, secret, [["eth_chainId"], ["eth_blockNumber"], ["qbft_getValidatorsByBlockNumber", ["latest"]]], fetchFn);
    if (typeof chainId !== "string" || !QTY.test(chainId) || parseInt(chainId, 16) !== EVM_CHAIN_ID) return { ok: false, reason: REASON.wrong_chain };
    if (typeof headHex !== "string" || !QTY.test(headHex)) throw new Error("no answer");
    if (!Array.isArray(set) || !set.length || !set.every((a) => typeof a === "string" && ADDR.test(a))) throw new Error("no answer");
    const members = set.map((a) => a.toLowerCase());
    if (new Set(members).size !== members.length) throw new Error("no answer"); // a validator listed twice is not a set
    const head = parseInt(headHex, 16);
    const proposers = {};
    let read = 0;
    if (window > 0) {
      const nums = Array.from({ length: Math.min(window, head + 1) }, (_, i) => head - i);
      for (let i = 0; i < nums.length; i += MAX_BATCH) {
        const asked = nums.slice(i, i + MAX_BATCH);
        const blocks = await batch(origin, secret, asked.map((n) => ["eth_getBlockByNumber", ["0x" + n.toString(16), false]]), fetchFn);
        blocks.forEach((b, k) => {
          // Count a block only if it is the one that was asked for (so one block cannot be counted twice).
          if (!b || typeof b.miner !== "string" || !ADDR.test(b.miner) || typeof b.number !== "string" || !QTY.test(b.number) || parseInt(b.number, 16) !== asked[k]) return;
          const m = b.miner.toLowerCase(); proposers[m] = (proposers[m] || 0) + 1; read++;
        });
      }
      if (read === 0) throw new Error("no answer"); // blocks were asked for and none came back: not a read
    }
    return { ok: true, head, set: members, proposers, window: read };
  } catch {
    return { ok: false, reason: REASON.no_answer };
  }
}
