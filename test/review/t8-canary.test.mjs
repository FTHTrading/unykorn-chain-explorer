// FORGE Phase 4 review of T8: /api/canary exercised through worker.fetch with stubbed D1, cache and upstreams.
import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateCanary } from "../../src/canary.js";
import { checkpointDigest } from "../../public/proof-lib.js";

const NOW = Date.now();
const ago = (min) => new Date(NOW - min * 60000).toISOString();

function greenInputs() {
  return {
    now: NOW,
    record_job: { ok: true, reason: "producing blocks and recording", failed: [] },
    uny: { ok: true, finalized: 1000, lag: 1 },
    streams: { rail: { records: 10, last_at: ago(10) }, "uny:rail": { records: 10, last_at: ago(5) }, desk: { records: 5, last_at: ago(60) }, "uny:desk": { records: 5, last_at: ago(55) }, agents: { records: 22, last_at: ago(20000) }, "uny:agents": { records: 22, last_at: ago(20000) } },
    rail: { checked: 50, unanchored: [] },
    agents: { live_cards: 22, missing: [] },
    validators: { headline: 8, rows: 8, unverified: 0, ok: true },
    checkpoint: { at: ago(600), base_read: true, calldata_ok: true },
  };
}

// ---------- fake Workers runtime ----------
function fakeCache() {
  const m = new Map();
  return { m, match: async (k) => { const r = m.get(k.url); return r ? r.clone() : undefined; }, put: async (k, r) => { m.set(k.url, r.clone()); } };
}
const SUMMARY = JSON.stringify({ chain: "UnyKorn Chain", block: 643051, streams: { rail: { seq: 31, root: "0x" + "aa".repeat(32) } } });
function fakeDB({ checkpointAt = ago(600), baseTx = "0x" + "cd".repeat(32) } = {}) {
  const hb = { at: ago(5), height: 100, prev_height: 99, failed: [] };
  return {
    prepare(sql) {
      const q = { sql, args: [] };
      q.bind = (...a) => { q.args = a; return q; };
      q.first = async () => {
        if (/FROM kv/.test(sql)) return { v: JSON.stringify(hb), at: hb.at };
        if (/FROM checkpoints/.test(sql)) return { block: 643051, digest: checkpointDigest(SUMMARY), summary: SUMMARY, base_tx: baseTx, at: checkpointAt };
        return null;
      };
      q.all = async () => {
        if (/GROUP BY stream/.test(sql)) return { results: [{ stream: "rail", records: 10, last_at: ago(10) }, { stream: "uny:rail", records: 10, last_at: ago(5) }, { stream: "desk", records: 5, last_at: ago(60) }, { stream: "uny:desk", records: 5, last_at: ago(55) }, { stream: "agents", records: 22, last_at: ago(20000) }, { stream: "uny:agents", records: 22, last_at: ago(20000) }] };
        if (/SELECT DISTINCT ref_id FROM anchor_leaves/.test(sql)) return { results: q.args.slice(1).map((ref_id) => ({ ref_id })) }; // everything anchored
        return { results: [] };
      };
      return q;
    },
  };
}
async function loadWorker() { return (await import("../../src/worker.js?r=" + Math.random())).default; }

function upstream({ base = "null-result", agents = 22 } = {}) {
  const calls = [];
  const f = async (url, opts) => {
    const u = String(url instanceof Request ? url.url : url); calls.push(u);
    const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
    if (u.includes("mainnet.base.org")) return base === "null-result" ? J({ jsonrpc: "2.0", id: 1, result: null }) : base === "down" ? Promise.reject(new TypeError("down")) : J({ jsonrpc: "2.0", id: 1, result: { input: base } });
    if (u.endsWith("/receipts?limit=50")) return J({ receipts: [{ receipt_id: "g402-aaaa", at: ago(60) }] });
    if (u.endsWith("/agents")) return new Response(Array.from({ length: agents }, (_, i) => `<a href="/agents/agent-${i}">x</a>`).join(""), { headers: { "content-type": "text/html" } });
    if (u.includes("/registration.json")) return J({ name: u });
    if (u.includes("rpc.unykorn.org")) return Promise.reject(new TypeError("chain unreachable in test"));
    return Promise.reject(new TypeError("unexpected " + u));
  };
  return { calls, f };
}
async function hitCanary(worker, env) {
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p) };
  const r = await worker.fetch(new Request("https://proof.unykorn.org/api/canary"), env, ctx);
  await Promise.all(waits);
  return r;
}

// ---------- held ----------
test("held: canary is red when the checkpoint is older than 26 h", () => {
  const x = greenInputs(); x.checkpoint.at = ago(27 * 60);
  assert.equal(evaluateCanary(x).status, "red");
});
test("held: canary red when Base calldata was read and does not match", () => {
  const x = greenInputs(); x.checkpoint = { at: ago(60), base_read: true, calldata_ok: false };
  assert.equal(evaluateCanary(x).status, "red");
});
test("held: /api/canary and /api/network output carry no instance ids, private IPs, hostnames or host paths", async () => {
  const worker = await loadWorker();
  const up = upstream({ base: "down" });
  globalThis.fetch = up.f; globalThis.caches = { default: fakeCache() };
  const env = { DB: fakeDB() };
  const texts = [];
  for (const p of ["/api/canary", "/api/network"]) {
    const waits = [];
    const r = await worker.fetch(new Request("https://chain.unykorn.ai" + p), env, { waitUntil: (w) => waits.push(w) });
    await Promise.all(waits); texts.push(await r.text());
  }
  const all = texts.join("\n");
  for (const re of [/\bi-0[0-9a-f]{8,17}\b/, /\b(10|172|192|100)\.\d+\.\d+\.\d+\b/, /compute\.internal|amazonaws|ts\.net|tailscale|oraclevcn/i, /\/var\/lib|base-path|ssm\b/i]) assert.doesNotMatch(all, re);
});

// ---------- findings (expected to FAIL on 5602594) ----------
test("I-1a: canary top-level is green/ok while the rail and agent checks were not read at all", () => {
  const x = greenInputs(); x.rail = null; x.agents = null;
  const r = evaluateCanary(x);
  assert.deepEqual(r.checks.filter((c) => c.state === "grey").map((c) => c.key), ["rail", "agents"]);
  assert.notEqual(r.status, "green", "status green with unread checks: " + JSON.stringify(r.checks.filter((c) => c.state !== "green")));
});

test("I-1b: checkpoint check is green when Base was NOT read (src/canary.js says grey is never green proof)", () => {
  const x = greenInputs(); x.checkpoint = { at: ago(60), base_read: false, calldata_ok: null };
  const c = evaluateCanary(x).checks.find((k) => k.key === "checkpoint");
  assert.notEqual(c.state, "green", c.detail);
});

test("I-1c: /api/canary answers ok:true for a checkpoint whose base_tx does not exist on Base (eth_getTransactionByHash -> null)", async () => {
  const worker = await loadWorker();
  const up = upstream({ base: "null-result" });
  globalThis.fetch = up.f; globalThis.caches = { default: fakeCache() };
  const r = await hitCanary(worker, { DB: fakeDB({ baseTx: "0x" + "00".repeat(32) }) });
  const j = await r.json();
  const cp = j.checks.find((c) => c.key === "checkpoint");
  assert.notEqual(cp.state, "green", "checkpoint check: " + JSON.stringify(cp));
});

test("M-2 (measure): upstream fan-out of one uncached /api/canary request", async () => {
  const worker = await loadWorker();
  const up = upstream({ base: "down", agents: 60 });
  globalThis.fetch = up.f; globalThis.caches = { default: fakeCache() };
  await hitCanary(worker, { DB: fakeDB() });
  const rail = up.calls.filter((u) => u.includes("twin.unykorn.org")).length;
  const base = up.calls.filter((u) => u.includes("mainnet.base.org")).length;
  const uny = up.calls.filter((u) => u.includes("rpc.unykorn.org")).length;
  console.log("canary fan-out per miss: rail=" + rail + " base=" + base + " uny=" + uny + " total=" + up.calls.length);
  assert.ok(up.calls.length > 0);
});
