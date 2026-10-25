// FORGE Phase 4 review of T8: public gateway /api/uny exercised through worker.fetch (origin stubbed).
// Note: the 75e3a02 protections (16 KiB body cap, no relay of origin errors) were written for /api/evm on the unmerged
// branch diligence/network-records-first; neither dcc6107 (live) nor 5602594 contains that commit.
import { test } from "node:test";
import assert from "node:assert/strict";

async function loadWorker() { return (await import("../../src/worker.js?g=" + Math.random())).default; }
function stubOrigin(answer) {
  const seen = [];
  globalThis.fetch = async (url, opts) => { seen.push({ url: String(url), bytes: opts && opts.body ? String(opts.body).length : 0 }); return answer(); };
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  return seen;
}
const post = (body, path = "/api/uny") => new Request("https://chain.unykorn.ai" + path, { method: "POST", headers: { "content-type": "application/json" }, body });
const ctx = { waitUntil() {} };

// ---------- held ----------
test("held: write/admin methods are refused before reaching the origin", async () => {
  const w = await loadWorker();
  const seen = stubOrigin(() => new Response("{}"));
  for (const m of ["author_submitExtrinsic", "author_insertKey", "author_rotateKeys", "system_addReservedPeer", "sudo"]) {
    const r = await w.fetch(post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: [] })), {}, ctx);
    assert.equal(r.status, 403, m);
  }
  const big = Array.from({ length: 21 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "system_chain" }));
  assert.equal((await w.fetch(post(JSON.stringify(big)), {}, ctx)).status, 403);
  assert.equal(seen.length, 0);
});
test("held: non-GET/HEAD methods on other paths are refused (405)", async () => {
  const w = await loadWorker();
  stubOrigin(() => new Response("{}"));
  for (const m of ["PUT", "DELETE", "PATCH"]) assert.equal((await w.fetch(new Request("https://proof.unykorn.org/api/verify?ref=abc", { method: m }), {}, ctx)).status, 405, m);
  assert.equal((await w.fetch(post("{}", "/api/evm"), {}, ctx)).status, 405);
});

// ---------- findings (expected to FAIL on 5602594; pre-existing on live dcc6107) ----------
test("I-2a: a 1 MiB request body is relayed to the UNY origin (no body cap)", async () => {
  const w = await loadWorker();
  const seen = stubOrigin(() => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x" }), { headers: { "content-type": "application/json" } }));
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "state_call", params: ["AuraApi_authorities", "0x" + "00".repeat(512 * 1024)] });
  const r = await w.fetch(post(body), {}, ctx);
  assert.equal(seen.length, 0, "origin received " + (seen[0] && seen[0].bytes) + " bytes; status " + r.status);
  assert.equal(r.status, 413);
});
test("I-2b: an origin 5xx HTML error page is relayed verbatim to the public", async () => {
  const w = await loadWorker();
  stubOrigin(() => new Response("<html>502 Bad Gateway nginx upstream 10.0.3.7:9944</html>", { status: 502, headers: { "content-type": "text/html" } }));
  const r = await w.fetch(post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "system_chain" })), {}, ctx);
  const t = await r.text();
  assert.doesNotMatch(t, /nginx|10\.0\.3\.7/, "relayed: " + t);
});
