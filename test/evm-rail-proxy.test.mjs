// rail/besu-rpc-proxy.mjs: the read-only proxy in front of Besu on the rail host. Exercised over real sockets against a
// fake Besu, so the secret check, caps and allowlist are proven on the access path, not read from code.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createProxy } from "../rail/besu-rpc-proxy.mjs";
import { REGISTRY, SECRET_HEADER } from "../src/evmrpc.js";

const SECRET = "rail-test-secret-0123456789abcdef0123";
let besuHits = [];
let besuAnswer = (body) => ({ status: 200, type: "application/json", body: JSON.stringify(Array.isArray(body) ? body.map((c) => ({ jsonrpc: "2.0", id: c.id, result: "0x91d4" })) : { jsonrpc: "2.0", id: body.id, result: "0x91d4" }) });
const besu = http.createServer((req, res) => {
  let s = ""; req.on("data", (d) => (s += d)); req.on("end", () => {
    const body = JSON.parse(s); besuHits.push(body);
    const a = besuAnswer(body); res.writeHead(a.status, { "content-type": a.type }); res.end(a.body);
  });
});
await new Promise((r) => besu.listen(0, "127.0.0.1", r));
const proxy = createProxy({ secret: SECRET, upstream: `http://127.0.0.1:${besu.address().port}` });
await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${proxy.address().port}`;
after(() => { proxy.close(); besu.close(); });

async function post(body, headers = { [SECRET_HEADER]: SECRET }, path = "/") {
  const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
}
const rpc = (method, params = [], id = 1) => ({ jsonrpc: "2.0", id, method, params });

test("rail proxy: no secret or a wrong secret is 401 and never reaches Besu", async () => {
  besuHits = [];
  for (const h of [{}, { [SECRET_HEADER]: "wrong" }, { [SECRET_HEADER]: SECRET + "x" }, { [SECRET_HEADER]: "" }]) {
    const r = await post(rpc("eth_chainId"), h);
    assert.equal(r.status, 401);
    assert.doesNotMatch(r.text, new RegExp(SECRET));
  }
  assert.equal(besuHits.length, 0);
});

test("rail proxy: the right secret and an allowed read reach Besu and return its result", async () => {
  besuHits = [];
  const r = await post(rpc("eth_chainId", [], 5));
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.text), { jsonrpc: "2.0", id: 5, result: "0x91d4" });
  assert.equal(besuHits.length, 1);
});

test("rail proxy: write, admin, personal, debug and QBFT vote methods are refused with the secret, Besu untouched", async () => {
  besuHits = [];
  for (const m of ["eth_sendRawTransaction", "admin_addPeer", "personal_unlockAccount", "debug_traceTransaction", "qbft_proposeValidatorVote", "txpool_besuStatistics"]) {
    const r = await post(rpc(m, ["0x00"]));
    assert.equal(r.status, 403, m);
    assert.match(JSON.parse(r.text).error.message, /not available/);
  }
  assert.equal(besuHits.length, 0);
});

test("rail proxy: body over 16 KiB is 413; batch over 20 is refused; getLogs range and eth_call target are checked", async () => {
  besuHits = [];
  assert.equal((await post(JSON.stringify(rpc("eth_call", [{ to: REGISTRY, data: "0x" + "00".repeat(9000) }])))).status, 413);
  assert.equal((await post(Array.from({ length: 21 }, (_, i) => rpc("eth_chainId", [], i)))).status, 403);
  assert.equal((await post(rpc("eth_getLogs", [{ address: REGISTRY, fromBlock: "0x0", toBlock: "0x7d0" }]))).status, 403);
  assert.equal((await post(rpc("eth_call", [{ to: "0x" + "33".repeat(20), data: "0x" }]))).status, 403);
  assert.equal(besuHits.length, 0);
});

test("rail proxy: only POST / is served", async () => {
  const g = await fetch(base + "/", { headers: { [SECRET_HEADER]: SECRET } });
  assert.equal(g.status, 405);
  assert.equal((await post(rpc("eth_chainId"), { [SECRET_HEADER]: SECRET }, "/admin")).status, 404);
});

test("rail proxy: Besu errors and non-JSON answers are replaced by fixed errors", async () => {
  besuAnswer = () => ({ status: 200, type: "application/json", body: JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "stack trace /opt/besu", data: "0xdead" } }) });
  let r = await post(rpc("eth_blockNumber"));
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.text, /opt\/besu|dead/);
  besuAnswer = () => ({ status: 500, type: "text/plain", body: "java.lang.OutOfMemoryError at 127.0.0.1:8546" });
  r = await post(rpc("eth_blockNumber"));
  assert.equal(r.status, 502);
  assert.doesNotMatch(r.text, /OutOfMemory|8546/);
});
