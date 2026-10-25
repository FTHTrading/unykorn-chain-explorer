// Base reads for the canary fall back across RPCs: the keyed env.BASE_RPC (if set), then public nodes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { baseRpcs, baseCall } from "../src/baserpc.js";

test("RPC order: env.BASE_RPC first when set, then mainnet.base.org, then publicnode", () => {
  assert.deepEqual(baseRpcs({}), ["https://mainnet.base.org", "https://base-rpc.publicnode.com"]);
  assert.deepEqual(baseRpcs({ BASE_RPC: "https://keyed.example/x" })[0], "https://keyed.example/x");
});

test("first RPC failing falls through to the next; the result comes back", async () => {
  const calls = [];
  const fetchImpl = async (u) => { calls.push(u); if (u.includes("mainnet.base.org")) return new Response("busy", { status: 429 }); return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { blockNumber: "0x1" } }), { headers: { "content-type": "application/json" } }); };
  const j = await baseCall({}, { method: "eth_getTransactionByHash", params: ["0xabc"] }, fetchImpl);
  assert.equal(j.result.blockNumber, "0x1");
  assert.deepEqual(calls, ["https://mainnet.base.org", "https://base-rpc.publicnode.com"]);
});

test("all RPCs failing throws (caller reports grey, never green)", async () => {
  const fetchImpl = async () => new Response("down", { status: 503 });
  await assert.rejects(baseCall({}, { method: "eth_blockNumber", params: [] }, fetchImpl));
});

test("a JSON-RPC error body counts as a failure and moves on", async () => {
  let n = 0;
  const fetchImpl = async () => { n++; return new Response(JSON.stringify(n === 1 ? { jsonrpc: "2.0", id: 1, error: { code: -32005, message: "limit" } } : { jsonrpc: "2.0", id: 1, result: "0x10" }), { headers: { "content-type": "application/json" } }); };
  const j = await baseCall({}, { method: "eth_blockNumber", params: [] }, fetchImpl);
  assert.equal(j.result, "0x10");
});
