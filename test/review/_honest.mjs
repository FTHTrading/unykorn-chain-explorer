// Shared "fully honest world" for the T8 verifier: Base answers a mined self-send from the checkpoint wallet and
// /api/uny answers the anchored root (required since review r1 fixes C-1/C-2). Copied from test/t8-fix-verify.test.mjs.
import { honestRoutes } from "./_harness.mjs";
import { blake2b, xxh64, twox128 } from "../../src/scale.js";
const WALLET = "0x1615Aa2A098f1CcdFeEb1b75e3B60960f20Eb75B";
const settle = async (n = 120) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const le64 = (v) => { let s = ""; for (let k = 0; k < 8; k++) s += ((v >> BigInt(8 * k)) & 255n).toString(16).padStart(2, "0"); return s; };

// Independent computation of the Anchor::Anchors(stream_id, seq) storage key (pallet index 8, Blake2_128Concat + Twox64Concat).
export function expectedKey(name, seq) {
  const sid = blake2b(new TextEncoder().encode(name), 32);
  const seqLe = le64(BigInt(seq));
  const seqBytes = Uint8Array.from(seqLe.match(/../g).map((h) => parseInt(h, 16)));
  return "0x" + twox128("Anchor") + twox128("Anchors") + hex(blake2b(sid, 16)) + hex(sid) + le64(xxh64(seqBytes, 0n)) + seqLe;
}
// SCALE AnchorRecord { root, prev_root, count: u32, first_ref: u64, last_ref: u64, at: u32 }
function anchorValue(a) {
  const u32 = (n) => le64(BigInt(n)).slice(0, 8);
  return "0x" + a.root.replace(/^0x/, "") + a.prev_root.replace(/^0x/, "") + u32(a.count) + le64(BigInt(a.first_ref)) + le64(BigInt(a.last_ref)) + u32(a.block);
}

// A fully honest world: Base returns a mined self-send from the checkpoint wallet, /api/uny returns the anchored root.
export function fullRoutes(w, over = {}) {
  const unyCalls = [];
  const base = honestRoutes(w, over);
  const f = async (url, opts) => {
    for (const [k, g] of Object.entries(over)) if (url.includes(k)) return g(url, opts);
    if (url === "/api/uny") {
      const body = JSON.parse(opts.body); unyCalls.push(body);
      if (body.method === "chain_getFinalizedHead") return { body: { jsonrpc: "2.0", id: body.id, result: "0x" + "77".repeat(32) } };
      if (body.method === "state_getStorage") {
        const a = w.verify.records[0].anchor;
        return { body: { jsonrpc: "2.0", id: body.id, result: body.params[0] === expectedKey("rail", a.seq) ? anchorValue(a) : null } };
      }
      return { body: { jsonrpc: "2.0", id: body.id, error: { code: -32601, message: "no" } } };
    }
    if (url.includes("mainnet.base.org")) return { body: { jsonrpc: "2.0", id: 1, result: { input: w.calldata(), blockNumber: "0x2349340", from: WALLET.toLowerCase(), to: WALLET.toLowerCase() } } };
    return base(url, opts);
  };
  f.unyCalls = unyCalls;
  return f;
}
