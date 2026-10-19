import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screenEvm, EVM_READ_METHODS, REGISTRIES, LOGS_MAX_RANGE, EVM_CHAIN_ID, clientKey } from "../src/evmrpc.js";

const ROOT = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const call = (method, params = []) => ({ jsonrpc: "2.0", id: 1, method, params });
const V1 = "0x81d1a818140b91B59542F822C9cD9b3eBD4dCF46", V2 = "0xbd755333f1b6159bf48a930b61589ca5bc45318f";

test("constants: chain 37332, both AnchorRegistry addresses, a bounded log range", () => {
  assert.equal(EVM_CHAIN_ID, 37332);
  assert.deepEqual(REGISTRIES, [V1.toLowerCase(), V2.toLowerCase()]);
  assert.ok(LOGS_MAX_RANGE >= 1000 && LOGS_MAX_RANGE <= 50000);
});

test("SP-1: every write, signing, admin and consensus-vote method is refused", () => {
  for (const m of ["eth_sendRawTransaction", "eth_sendTransaction", "eth_sign", "eth_accounts", "eth_call", "eth_estimateGas", "personal_sign",
    "admin_addPeer", "admin_removePeer", "debug_traceTransaction", "miner_start", "txpool_content", "qbft_proposeValidatorVote", "qbft_discardValidatorVote",
    "net_peerCount", "eth_subscribe", "eth_newFilter", "eth_getFilterChanges", "web3_sha3"]) {
    const r = screenEvm(call(m));
    assert.equal(r.ok, false, m); assert.match(r.error, /not available/);
    assert.ok(!EVM_READ_METHODS.has(m), m + " must not be allowlisted");
  }
});

test("allowlisted reads pass, singly and in a batch of up to 20", () => {
  for (const m of ["eth_chainId", "eth_blockNumber", "net_version", "qbft_getValidatorsByBlockNumber"]) assert.equal(screenEvm(call(m)).ok, true, m);
  assert.equal(screenEvm(call("eth_getBlockByNumber", ["0x10", false])).ok, true);
  assert.equal(screenEvm(call("eth_getBlockByHash", ["0x" + "ab".repeat(32), false])).ok, true);
  assert.equal(screenEvm(call("eth_getTransactionByHash", ["0x" + "cd".repeat(32)])).ok, true);
  assert.equal(screenEvm(call("eth_getTransactionReceipt", ["0x" + "cd".repeat(32)])).ok, true);
  assert.equal(screenEvm(Array.from({ length: 20 }, () => call("eth_blockNumber"))).ok, true);
  assert.equal(screenEvm(Array.from({ length: 21 }, () => call("eth_blockNumber"))).ok, false);
  assert.equal(screenEvm([]).ok, false);
});

test("malformed envelopes are refused before any method check", () => {
  assert.equal(screenEvm({ jsonrpc: "1.0", id: 1, method: "eth_blockNumber" }).ok, false);
  assert.equal(screenEvm({ jsonrpc: "2.0", id: 1 }).ok, false);
  assert.equal(screenEvm({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: { a: 1 } }).ok, false);
  assert.equal(screenEvm(null).ok, false);
  assert.equal(screenEvm("eth_blockNumber").ok, false);
});

test("SP-2: eth_getLogs only on an AnchorRegistry, only over a bounded explicit range", () => {
  const ok = (f) => screenEvm(call("eth_getLogs", [f]));
  assert.equal(ok({ address: V2, fromBlock: "0x1000", toBlock: "0x1fff" }).ok, true);
  assert.equal(ok({ address: V1.toUpperCase().replace("0X", "0x"), fromBlock: "0x1000", toBlock: "0x1000" }).ok, true, "case-insensitive address");
  assert.equal(ok({ address: [V1, V2], fromBlock: "0x1000", toBlock: "0x1fff" }).ok, true, "both registries at once");
  assert.equal(ok({ address: V2, blockHash: "0x" + "ab".repeat(32) }).ok, true, "single block by hash");
  assert.equal(ok({ address: V2, fromBlock: "0x1000", toBlock: "0x" + (0x1000 + LOGS_MAX_RANGE).toString(16) }).ok, true, "range equal to the cap");
  const bad = [
    [{ fromBlock: "0x1000", toBlock: "0x1fff" }, /address/],
    [{ address: "0x0000000000000000000000000000000000000001", fromBlock: "0x1000", toBlock: "0x1fff" }, /address/],
    [{ address: [V2, "0x0000000000000000000000000000000000000001"], fromBlock: "0x1000", toBlock: "0x1fff" }, /address/],
    [{ address: V2, fromBlock: "0x1000", toBlock: "0x" + (0x1001 + LOGS_MAX_RANGE).toString(16) }, /range/],
    [{ address: V2, fromBlock: "earliest", toBlock: "latest" }, /range|block/],
    [{ address: V2, fromBlock: "0x1000", toBlock: "latest" }, /range|block/],
    [{ address: V2, toBlock: "0x1fff" }, /range|block/],
    [{ address: V2, fromBlock: "0x2000", toBlock: "0x1000" }, /range|block/],
    [{ address: V2, fromBlock: 4096, toBlock: 8191 }, /range|block/],
  ];
  for (const [f, re] of bad) { const r = ok(f); assert.equal(r.ok, false, JSON.stringify(f)); assert.match(r.error, re); }
  assert.equal(screenEvm(call("eth_getLogs", [])).ok, false);
  assert.equal(screenEvm(call("eth_getLogs", ["x"])).ok, false);
});

test("the client key for the limiter is the connecting address, never the whole request", () => {
  const req = (h) => ({ headers: { get: (k) => h[k.toLowerCase()] ?? null } });
  assert.equal(clientKey(req({ "cf-connecting-ip": "203.0.113.9" })), "203.0.113.9");
  assert.equal(clientKey(req({})), "unknown");
});

test("the network page documents the EVM RPC URL as documented, not live", () => {
  const html = readFileSync(join(ROOT, "public", "network.html"), "utf8");
  assert.match(html, /chain\.unykorn\.ai\/api\/evm/);
  assert.match(html, /documented/i);
});

test("wrangler keeps the EVM origin out of source and declares the limiter binding", () => {
  const toml = readFileSync(join(ROOT, "wrangler.toml"), "utf8");
  assert.doesNotMatch(toml, /^\s*EVM_RPC\s*=\s*"https?:/m, "origin is a deploy-time secret or var, not committed live");
  assert.match(toml, /type\s*=\s*"ratelimit"/);
  assert.match(toml, /name\s*=\s*"EVM_RL"/);
  const src = readFileSync(join(ROOT, "src", "worker.js"), "utf8");
  assert.match(src, /\/api\/evm/);
  assert.match(src, /EVM_RL/);
  assert.match(src, /503/, "fails closed without a limiter");
});
