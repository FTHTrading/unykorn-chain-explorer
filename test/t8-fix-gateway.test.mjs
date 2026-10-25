// T8 review fix I-2: /api/uny caps the request body at 16 KiB before reading it and never relays origin error text.
import { test } from "node:test";
import assert from "node:assert/strict";

async function loadWorker() { return (await import("../src/worker.js?gw=" + Math.random())).default; }
function stubOrigin(answer) {
  const seen = [];
  globalThis.fetch = async (url, opts) => { seen.push(String(url)); return answer(); };
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  return seen;
}
const ctx = { waitUntil() {} };
const call = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "system_chain", params: [] });

test("gateway: a Content-Length over 16 KiB is refused with 413 before the body is read", async () => {
  const w = await loadWorker();
  const seen = stubOrigin(() => new Response("{}"));
  let pulled = false;
  const body = new ReadableStream({ pull(c) { pulled = true; c.enqueue(new TextEncoder().encode("x")); c.close(); } }, { highWaterMark: 0 });
  const req = new Request("https://chain.unykorn.ai/api/uny", { method: "POST", headers: { "content-type": "application/json", "content-length": String(16 * 1024 + 1) }, body, duplex: "half" });
  const r = await w.fetch(req, {}, ctx);
  assert.equal(r.status, 413);
  assert.equal(pulled, false, "body was read");
  assert.equal(seen.length, 0);
});

test("gateway: a streamed body without Content-Length is cut off at 16 KiB with 413", async () => {
  const w = await loadWorker();
  const seen = stubOrigin(() => new Response("{}"));
  const chunk = new TextEncoder().encode(" ".repeat(4096));
  let sent = 0;
  const body = new ReadableStream({ pull(c) { if (sent++ < 64) c.enqueue(chunk); else c.close(); } });
  const r = await w.fetch(new Request("https://chain.unykorn.ai/api/uny", { method: "POST", headers: { "content-type": "application/json" }, body, duplex: "half" }), {}, ctx);
  assert.equal(r.status, 413);
  assert.ok(sent < 64, "stopped reading early (read " + sent + " chunks)");
  assert.equal(seen.length, 0);
});

test("gateway: origin 200 with a non-JSON body returns a fixed JSON error, no origin text", async () => {
  const w = await loadWorker();
  stubOrigin(() => new Response("upstream says hello from 10.0.3.7", { status: 200, headers: { "content-type": "text/plain" } }));
  const r = await w.fetch(new Request("https://chain.unykorn.ai/api/uny", { method: "POST", headers: { "content-type": "application/json" }, body: call }), {}, ctx);
  const t = await r.text();
  assert.equal(r.status, 502);
  assert.doesNotMatch(t, /hello|10\.0\.3\.7/);
  assert.ok(JSON.parse(t).error);
});

test("gateway: origin 4xx JSON error body is not relayed either", async () => {
  const w = await loadWorker();
  stubOrigin(() => new Response(JSON.stringify({ secret_path: "/var/lib/node" }), { status: 400, headers: { "content-type": "application/json" } }));
  const r = await w.fetch(new Request("https://chain.unykorn.ai/api/uny", { method: "POST", headers: { "content-type": "application/json" }, body: call }), {}, ctx);
  assert.doesNotMatch(await r.text(), /var\/lib/);
});

test("gateway: a normal read passes through unchanged", async () => {
  const w = await loadWorker();
  stubOrigin(() => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "UnyKorn Chain Beta" }), { headers: { "content-type": "application/json" } }));
  const r = await w.fetch(new Request("https://chain.unykorn.ai/api/uny", { method: "POST", headers: { "content-type": "application/json" }, body: call }), {}, ctx);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { jsonrpc: "2.0", id: 1, result: "UnyKorn Chain Beta" });
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
});
