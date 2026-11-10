// The whole access path over real sockets: the explorer's EVM read -> the rail proxy code that runs on the rail
// (rail/besu-rpc-proxy.mjs, byte-identical to /opt/unykorn-besu-rpc on unykorn-rail-01, sha256 c12d5017…924e checked
// 2026-11-10) -> a stand-in Besu that answers from the fixture recorded from the real Besu that day.
// Proves the read passes the proxy's allowlist and parameter checks, and that the wrong secret gets nothing.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { createProxy } from "../rail/besu-rpc-proxy.mjs";
import { evmRead } from "../src/evmread.js";
import { buildNodes, validatorCounts } from "../src/nodes.js";

const EVM = JSON.parse(readFileSync(new URL("./fixtures/evm-2026-11-10.json", import.meta.url), "utf8"));
const blockBy = new Map(EVM.blocks.map((b) => [b.number, b]));
// Throwaway values made up for this test run; nothing here is a real credential.
const SECRET = "t".repeat(40);
const WRONG = "w".repeat(40);
const besuSaw = [];
const besu = http.createServer((req, res) => {
  let s = ""; req.on("data", (d) => (s += d)); req.on("end", () => {
    const body = JSON.parse(s); besuSaw.push(body);
    const one = (c) => {
      if (c.method === "eth_chainId") return { jsonrpc: "2.0", id: c.id, result: EVM.chain_id };
      if (c.method === "eth_blockNumber") return { jsonrpc: "2.0", id: c.id, result: EVM.head };
      if (c.method === "qbft_getValidatorsByBlockNumber") return { jsonrpc: "2.0", id: c.id, result: EVM.validators };
      if (c.method === "eth_getBlockByNumber") return { jsonrpc: "2.0", id: c.id, result: blockBy.get(c.params[0]) || null };
      return { jsonrpc: "2.0", id: c.id, error: { code: -32601, message: "Method not found" } };
    };
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(Array.isArray(body) ? body.map(one) : one(body)));
  });
});
await new Promise((r) => besu.listen(0, "127.0.0.1", r));
const proxy = createProxy({ secret: SECRET, upstream: `http://127.0.0.1:${besu.address().port}` });
await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${proxy.address().port}/`;
after(() => { proxy.close(); besu.close(); });

test("with the right secret the read passes the rail proxy and returns the live set and proposers", async () => {
  const evm = await evmRead({ EVM_ORIGIN: ORIGIN, EVM_GATEWAY_SECRET: SECRET }, 24);
  assert.equal(evm.ok, true, JSON.stringify(evm));
  assert.equal(evm.set.length, 6);
  assert.equal(evm.head, parseInt(EVM.head, 16));
  assert.equal(evm.window, 24);
  assert.equal(Object.values(evm.proposers).reduce((a, b) => a + b, 0), 24);
  // Besu saw only read methods, in batches the proxy allows.
  assert.ok(besuSaw.length >= 2);
  for (const b of besuSaw) { assert.ok(Array.isArray(b) && b.length <= 20); for (const c of b) assert.match(c.method, /^(eth_chainId|eth_blockNumber|qbft_getValidatorsByBlockNumber|eth_getBlockByNumber)$/); }
  // And the feed built from it has six live EVM validators, none unread.
  const counts = validatorCounts({ evm, uny: { ok: false } });
  assert.deepEqual([counts.evm.validators, counts.evm.source], [6, "live"]);
  const rows = buildNodes({ evm, uny: { ok: false } });
  assert.equal(rows.filter((r) => r.evm_role === "validator" && r.evm_source === "live" && r.evm_status === "proposing").length, 6);
});

test("with the wrong secret, or none, nothing is read and Besu is never reached", async () => {
  for (const env of [{ EVM_ORIGIN: ORIGIN, EVM_GATEWAY_SECRET: WRONG }, { EVM_ORIGIN: ORIGIN }]) {
    const before = besuSaw.length;
    const evm = await evmRead(env, 24);
    assert.equal(evm.ok, false);
    assert.match(evm.reason, /did not answer|not set up/);
    assert.equal(besuSaw.length, before, "Besu was not reached");
    const counts = validatorCounts({ evm, uny: { ok: false } });
    assert.deepEqual(counts.evm, { validators: null, source: "unavailable", documented: 6, documented_as_of: "2026-11-10" });
  }
});
