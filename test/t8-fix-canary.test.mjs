// T8 review fixes I-1 and M-2: the canary never counts an unread check as green, the checkpoint is green only when Base
// was read and the transaction is the checkpoint wallet's own mined self-send, and the canary's upstream cost is bounded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateCanary } from "../src/canary.js";
import { checkpointDigest } from "../public/proof-lib.js";

const NOW = Date.now();
const ago = (min) => new Date(NOW - min * 60000).toISOString();
const WALLET = "0x1615aa2a098f1ccdfeeb1b75e3b60960f20eb75b";
const SUMMARY = JSON.stringify({ chain: "UnyKorn Chain", block: 643051, streams: { rail: { seq: 31, root: "0x" + "aa".repeat(32) } } });
const DIGEST = checkpointDigest(SUMMARY);
const calldata = () => "0x" + Buffer.from("UNYKORN1").toString("hex") + DIGEST.replace(/^0x/, "") + (643051).toString(16).padStart(16, "0");

function green() {
  return {
    now: NOW,
    record_job: { ok: true, reason: "ok", failed: [] },
    uny: { ok: true, finalized: 1000, lag: 1 },
    streams: { rail: { records: 10, last_at: ago(10) }, "uny:rail": { records: 10, last_at: ago(5) }, desk: { records: 5, last_at: ago(60) }, "uny:desk": { records: 5, last_at: ago(55) } },
    rail: { checked: 50, unanchored: [] },
    agents: { live_cards: 22, missing: [] },
    validators: { headline: 8, rows: 8, unverified: 0, ok: true },
    checkpoint: { at: ago(600), base_read: true, calldata_ok: true },
  };
}

test("canary: any grey check makes the top level grey and ok:false, never green", () => {
  const x = green(); x.streams = {}; // desk parity unreadable
  const r = evaluateCanary(x);
  assert.equal(r.checks.find((c) => c.key === "desk").state, "grey");
  assert.equal(r.status, "grey"); assert.equal(r.ok, false);
  const y = green();
  assert.equal(evaluateCanary(y).status, "green"); assert.equal(evaluateCanary(y).ok, true);
});

test("canary: red outranks grey", () => {
  const x = green(); x.rail = null; x.validators = { headline: 8, rows: 7, unverified: 0, ok: false };
  assert.equal(evaluateCanary(x).status, "red");
});

test("canary: checkpoint whose Base transaction was not found is red", () => {
  const x = green(); x.checkpoint = { at: ago(60), base_read: true, calldata_ok: false, reason: "Base did not return the transaction" };
  const c = evaluateCanary(x).checks.find((k) => k.key === "checkpoint");
  assert.equal(c.state, "red"); assert.match(c.detail, /did not return/);
});

// ---------- through the Worker ----------
function fakeCache() {
  const m = new Map();
  return { m, match: async (k) => { const r = m.get(k.url); return r ? r.clone() : undefined; }, put: async (k, r) => { m.set(k.url, r.clone()); } };
}
function fakeDB() {
  const hb = { at: ago(5), height: 100, prev_height: 99, failed: [] };
  return {
    prepare(sql) {
      const q = { sql, args: [] };
      q.bind = (...a) => { q.args = a; return q; };
      q.first = async () => {
        if (/FROM kv/.test(sql)) return { v: JSON.stringify(hb), at: hb.at };
        if (/FROM checkpoints/.test(sql)) return { block: 643051, digest: DIGEST, summary: SUMMARY, base_tx: "0x" + "cd".repeat(32), at: ago(600) };
        return null;
      };
      q.all = async () => {
        if (/GROUP BY stream/.test(sql)) return { results: [{ stream: "rail", records: 10, last_at: ago(10) }, { stream: "uny:rail", records: 10, last_at: ago(5) }] };
        if (/SELECT DISTINCT ref_id FROM anchor_leaves/.test(sql)) return { results: q.args.slice(1).map((ref_id) => ({ ref_id })) };
        return { results: [] };
      };
      return q;
    },
  };
}
function upstream({ tx, agents = 3 } = {}) {
  const calls = [];
  const f = async (url) => {
    const u = String(url instanceof Request ? url.url : url); calls.push(u);
    const J = (b) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });
    await new Promise((r) => setTimeout(r, 2));
    if (u.includes("mainnet.base.org")) return J({ jsonrpc: "2.0", id: 1, result: tx === undefined ? null : tx });
    if (u.endsWith("/receipts?limit=50")) return J({ receipts: [{ receipt_id: "g402-aaaa", at: ago(60) }] });
    if (u.endsWith("/agents")) return new Response(Array.from({ length: agents }, (_, i) => `<a href="/agents/agent-${i}">x</a>`).join(""));
    if (u.includes("/registration.json")) return J({ name: u });
    return Promise.reject(new TypeError("unreachable in test " + u));
  };
  return { calls, f };
}
async function loadWorker() { return (await import("../src/worker.js?c=" + Math.random())).default; }
async function hit(worker, env) {
  const waits = [];
  const r = await worker.fetch(new Request("https://proof.unykorn.org/api/canary"), env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  return r;
}
const goodTx = (over = {}) => ({ input: calldata(), blockNumber: "0x10", from: WALLET, to: WALLET, ...over });
const cpOf = async (r) => (await r.json()).checks.find((c) => c.key === "checkpoint");

test("worker canary: Base tx from another wallet is red; unmined is not green; the wallet's own mined self-send is green", async () => {
  for (const [tx, want] of [[goodTx({ from: "0x000000000000000000000000000000000000dead" }), "red"], [goodTx({ to: "0x000000000000000000000000000000000000dead" }), "red"], [goodTx({ blockNumber: null }), "grey"], [goodTx(), "green"]]) {
    const w = await loadWorker(); const up = upstream({ tx });
    globalThis.fetch = up.f; globalThis.caches = { default: fakeCache() };
    const c = await cpOf(await hit(w, { DB: fakeDB() }));
    assert.equal(c.state, want, JSON.stringify(tx) + " -> " + c.detail);
  }
});

test("worker canary M-2: concurrent cache misses share one gathering pass", async () => {
  const w = await loadWorker(); const up = upstream({ tx: goodTx() });
  globalThis.fetch = up.f; globalThis.caches = { default: fakeCache() };
  await hit(w, { DB: fakeDB() });
  const single = up.calls.length;
  const w2 = await loadWorker(); const up2 = upstream({ tx: goodTx() });
  globalThis.fetch = up2.f; globalThis.caches = { default: fakeCache() };
  const rs = await Promise.all([hit(w2, { DB: fakeDB() }), hit(w2, { DB: fakeDB() }), hit(w2, { DB: fakeDB() })]);
  assert.equal(up2.calls.length, single, "3 concurrent misses made " + up2.calls.length + " upstream calls, one miss makes " + single);
  for (const r of rs) assert.ok((await r.json()).checks);
});

test("worker canary M-2: a red/grey answer is cached too (short TTL), so a second request does not fan out again", async () => {
  const w = await loadWorker(); const up = upstream({}); // Base returns null -> red
  globalThis.fetch = up.f; globalThis.caches = { default: fakeCache() };
  const r1 = await hit(w, { DB: fakeDB() });
  assert.notEqual(r1.status, 200);
  assert.match(r1.headers.get("cache-control") || "", /max-age=(\d|[1-5]\d)\b/, "short TTL for a non-green answer");
  const n = up.calls.length;
  await hit(w, { DB: fakeDB() });
  assert.equal(up.calls.length, n);
});

test("worker canary M-2: every live agent card is counted (no 40-agent cutoff)", async () => {
  const w = await loadWorker(); const up = upstream({ tx: goodTx(), agents: 60 });
  globalThis.fetch = up.f; globalThis.caches = { default: fakeCache() };
  const j = await (await hit(w, { DB: fakeDB() })).json();
  assert.match(j.checks.find((c) => c.key === "agents").detail, /all 60 live agent cards/);
});
