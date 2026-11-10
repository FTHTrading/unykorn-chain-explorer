// Record chain (Besu QBFT, chain 37332) read for /api/network and /api/overview. The read goes through the rail's
// read-only proxy (EVM_ORIGIN) with the shared secret header; without both it reports "unavailable", never a number.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evmRead, EVM_CHAIN_ID, SECRET_HEADER, MAX_BATCH } from "../src/evmread.js";

const EVM = JSON.parse(readFileSync(new URL("./fixtures/evm-2026-11-10.json", import.meta.url), "utf8"));
const ENV = { EVM_ORIGIN: "https://origin.example.test", EVM_GATEWAY_SECRET: "s".repeat(40) };
const blockBy = new Map(EVM.blocks.map((b) => [b.number, b]));

// A stand-in for the rail proxy that answers from the recorded fixture and records what it was asked.
function rail({ chainId = EVM.chain_id, validators = EVM.validators, status = 200, type = "application/json", raw = null } = {}) {
  const seen = [];
  const fetchFn = async (url, init) => {
    const body = JSON.parse(init.body);
    seen.push({ url, headers: init.headers, redirect: init.redirect, body });
    if (raw != null || status !== 200) return new Response(raw ?? '{"jsonrpc":"2.0","id":null,"error":{"code":-32001,"message":"unauthorized"}}', { status, headers: { "content-type": type } });
    const answer = (c) => {
      if (c.method === "eth_chainId") return { jsonrpc: "2.0", id: c.id, result: chainId };
      if (c.method === "eth_blockNumber") return { jsonrpc: "2.0", id: c.id, result: EVM.head };
      if (c.method === "qbft_getValidatorsByBlockNumber") return { jsonrpc: "2.0", id: c.id, result: validators };
      if (c.method === "eth_getBlockByNumber") return { jsonrpc: "2.0", id: c.id, result: blockBy.get(c.params[0]) || null };
      return { jsonrpc: "2.0", id: c.id, error: { code: -32601, message: "method not available" } };
    };
    return new Response(JSON.stringify(body.map(answer)), { status: 200, headers: { "content-type": type } });
  };
  return { fetchFn, seen };
}

test("live read from the recorded rail answers: six validators and their blocks in the last 24", async () => {
  const { fetchFn, seen } = rail();
  const r = await evmRead(ENV, 24, fetchFn);
  assert.equal(r.ok, true);
  assert.equal(r.head, 1339799);
  assert.equal(r.window, 24);
  assert.equal(r.set.length, 6);
  assert.deepEqual(r.set.slice().sort(), EVM.validators.map((a) => a.toLowerCase()).sort());
  assert.equal(Object.keys(r.proposers).length, 6);
  for (const a of r.set) assert.equal(r.proposers[a], 4, a);
  assert.equal(Object.values(r.proposers).reduce((x, y) => x + y, 0), 24);
  assert.equal(EVM_CHAIN_ID, 37332);
  // What reached the rail: the origin only, the secret header on every call, no redirects followed, batches within the proxy's cap.
  assert.ok(seen.length >= 2);
  for (const s of seen) {
    assert.equal(s.url, ENV.EVM_ORIGIN);
    assert.equal(s.headers[SECRET_HEADER], ENV.EVM_GATEWAY_SECRET);
    assert.equal(s.redirect, "manual");
    assert.ok(Array.isArray(s.body) && s.body.length >= 1 && s.body.length <= MAX_BATCH, "batch size " + s.body.length);
    for (const c of s.body) assert.ok(["eth_chainId", "eth_blockNumber", "qbft_getValidatorsByBlockNumber", "eth_getBlockByNumber"].includes(c.method), c.method);
  }
});

test("window 0 reads the set without block reads", async () => {
  const { fetchFn, seen } = rail();
  const r = await evmRead(ENV, 0, fetchFn);
  assert.equal(r.ok, true); assert.equal(r.set.length, 6); assert.deepEqual(r.proposers, {});
  assert.equal(seen.length, 1);
});

test("not configured: no origin or no secret means unavailable and no request leaves", async () => {
  for (const env of [undefined, {}, { EVM_ORIGIN: ENV.EVM_ORIGIN }, { EVM_GATEWAY_SECRET: ENV.EVM_GATEWAY_SECRET }]) {
    const { fetchFn, seen } = rail();
    const r = await evmRead(env, 24, fetchFn);
    assert.equal(r.ok, false);
    assert.equal(r.reason, "record chain read is not set up on this site");
    assert.equal(seen.length, 0);
  }
});

test("failures are reported in fixed words; origin text and the secret never reach the feed", async () => {
  const cases = [
    [rail({ status: 401 }), "the record chain gateway did not answer"],
    [rail({ status: 502, raw: "<html>origin exploded at 10.0.0.7</html>", type: "text/html" }), "the record chain gateway did not answer"],
    [rail({ raw: "not json" }), "the record chain gateway did not answer"],
    [rail({ chainId: "0x1" }), "the gateway answered for a different chain"],
    [rail({ validators: [] }), "the record chain gateway did not answer"],
    [rail({ validators: ["0x123", "nope"] }), "the record chain gateway did not answer"],
    [{ fetchFn: async () => { throw new Error("connect ECONNREFUSED 127.0.0.1:8560 secret=" + ENV.EVM_GATEWAY_SECRET); } }, "the record chain gateway did not answer"],
  ];
  for (const [{ fetchFn }, want] of cases) {
    const r = await evmRead(ENV, 24, fetchFn);
    assert.equal(r.ok, false);
    assert.equal(r.reason, want);
    assert.doesNotMatch(JSON.stringify(r), /ssss|10\.0\.0\.7|ECONNREFUSED|origin\.example|unauthorized/);
  }
});

test("a block the gateway cannot return is skipped, not counted", async () => {
  const { fetchFn } = rail();
  const short = async (url, init) => {
    const res = await fetchFn(url, init);
    const list = await res.json();
    return new Response(JSON.stringify(list.map((x) => (x.result && x.result.number === EVM.blocks[3].number ? { ...x, result: null } : x))), { status: 200, headers: { "content-type": "application/json" } });
  };
  const r = await evmRead(ENV, 24, short);
  assert.equal(r.ok, true);
  assert.equal(Object.values(r.proposers).reduce((x, y) => x + y, 0), 23);
  assert.equal(r.window, 23);
});

// Review 2026-11-10 (M-2, M-3, M-5): a broken or hostile origin answer must not become a published number.
test("a repeated validator, a junk chain id or a redirect is refused", async () => {
  const twice = EVM.validators.concat([EVM.validators[0].toUpperCase().replace("0X", "0x")]);
  for (const [{ fetchFn }, want] of [
    [rail({ validators: twice }), "the record chain gateway did not answer"],
    [rail({ chainId: "0x91d4-not-a-number" }), "the gateway answered for a different chain"],
    [rail({ status: 301 }), "the record chain gateway did not answer"],
  ]) {
    const r = await evmRead(ENV, 24, fetchFn);
    assert.equal(r.ok, false); assert.equal(r.reason, want);
  }
});

test("only the block that was asked for is counted; no blocks at all is not a read", async () => {
  const { fetchFn } = rail();
  const sameBlock = async (url, init) => {
    const res = await fetchFn(url, init); const list = await res.json();
    return new Response(JSON.stringify(list.map((x) => (x.result && x.result.miner ? { ...x, result: EVM.blocks[0] } : x))), { status: 200, headers: { "content-type": "application/json" } });
  };
  const one = await evmRead(ENV, 24, sameBlock);
  assert.equal(one.ok, true);
  assert.equal(one.window, 1, "the same block returned 24 times counts once");
  assert.deepEqual(Object.values(one.proposers), [1]);
  const noBlocks = async (url, init) => {
    const res = await fetchFn(url, init); const list = await res.json();
    return new Response(JSON.stringify(list.map((x) => (x.result && x.result.miner ? { ...x, result: null } : x))), { status: 200, headers: { "content-type": "application/json" } });
  };
  const none = await evmRead(ENV, 24, noBlocks);
  assert.equal(none.ok, false);
  assert.equal(none.reason, "the record chain gateway did not answer");
});
