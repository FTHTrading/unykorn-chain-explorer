// T8 review fixes (C-1, C-2, M-1, M-3, M-4): the verifier headline is fail-closed and depends on reads that do not come
// from our own database. Runs the real public/app.js through the reviewer's harness (test/review/_harness.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runApp, pillOf, checksOf, world, honestRoutes, RECEIPT } from "./review/_harness.mjs";
import { blake2b, xxh64, twox128 } from "../src/scale.js";

const WALLET = "0x1615Aa2A098f1CcdFeEb1b75e3B60960f20Eb75B";
const settle = async (n = 120) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const le64 = (v) => { let s = ""; for (let k = 0; k < 8; k++) s += ((v >> BigInt(8 * k)) & 255n).toString(16).padStart(2, "0"); return s; };

// Independent computation of the Anchor::Anchors(stream_id, seq) storage key (pallet index 8, Blake2_128Concat + Twox64Concat).
function expectedKey(name, seq) {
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
function fullRoutes(w, over = {}) {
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
const summaryOf = (card) => card.find((n) => n.tagName === "p" && /^(Verified|Partly checked|Not verified|Mismatch)/.test(n.textContent));

test("fix C-2: fully honest world reads UnyKorn Chain Beta and Base in the browser, then says Verified with only what was read", async () => {
  const w = await world();
  const routes = fullRoutes(w);
  const { card } = await runApp(w.receipt.receipt_id, routes);
  assert.equal(pillOf(card), "Verified", JSON.stringify(checksOf(card)));
  const keys = routes.unyCalls.filter((c) => c.method === "state_getStorage").map((c) => c.params[0]);
  assert.deepEqual(keys, [expectedKey("rail", 31)], "storage key computed in the browser");
  const s = summaryOf(card).textContent;
  assert.match(s, /UnyKorn Chain Beta/);
  assert.match(s, /record chain \(checked by our server\)/);
  assert.match(s, /matched on Base/);
});

test("fix C-2: the on-chain root on UnyKorn Chain Beta differs from the record's batch root -> Mismatch", async () => {
  const w = await world();
  const routes = fullRoutes(w, { "/api/uny": (u, o) => { const b = JSON.parse(o.body); return { body: { jsonrpc: "2.0", id: b.id, result: b.method === "chain_getFinalizedHead" ? "0x" + "77".repeat(32) : anchorValue({ ...w.verify.records[0].anchor, root: "99".repeat(32) }) } }; } });
  const { card } = await runApp(w.receipt.receipt_id, routes);
  assert.equal(pillOf(card), "Mismatch");
});

test("fix C-2: no anchor on UnyKorn Chain Beta at that stream/seq (storage null) -> not Verified", async () => {
  const w = await world();
  const routes = fullRoutes(w, { "/api/uny": (u, o) => { const b = JSON.parse(o.body); return { body: { jsonrpc: "2.0", id: b.id, result: b.method === "chain_getFinalizedHead" ? "0x" + "77".repeat(32) : null } }; } });
  const { card } = await runApp(w.receipt.receipt_id, routes);
  assert.notEqual(pillOf(card), "Verified");
});

test("fix C-1: UnyKorn Chain Beta gateway unreachable -> Partly checked, naming what was not checked", async () => {
  const w = await world();
  const { card } = await runApp(w.receipt.receipt_id, fullRoutes(w, { "/api/uny": () => null }));
  assert.equal(pillOf(card), "Partly checked");
  assert.match(summaryOf(card).textContent, /^Partly checked: .*UnyKorn Chain Beta/);
});

test("fix C-1: Base unreachable -> Partly checked naming the Base checkpoint", async () => {
  const w = await world();
  const { card } = await runApp(w.receipt.receipt_id, fullRoutes(w, { "mainnet.base.org": () => null }));
  assert.equal(pillOf(card), "Partly checked");
  assert.match(summaryOf(card).textContent, /Base/);
});

test("fix C-1: a later Base check that returns No match revokes Verified", async () => {
  const w = await world();
  let bad = false;
  const routes = fullRoutes(w, { "mainnet.base.org": () => ({ body: { result: { input: bad ? w.calldata("0x" + "33".repeat(32)) : w.calldata(), blockNumber: "0x2349340", from: WALLET, to: WALLET } } }) });
  const { card } = await runApp(w.receipt.receipt_id, routes);
  assert.equal(pillOf(card), "Verified");
  bad = true;
  card.find((n) => n.tagName === "button" && /Check this checkpoint on Base/.test(n.textContent)).click();
  await settle();
  assert.equal(pillOf(card), "Mismatch");
  assert.match(summaryOf(card).textContent, /^Mismatch/);
});

test("fix C-2/M-1: Base tx sent to an address other than the checkpoint wallet does not match", async () => {
  const w = await world();
  const { card } = await runApp(w.receipt.receipt_id, fullRoutes(w, { "mainnet.base.org": () => ({ body: { result: { input: w.calldata(), blockNumber: "0x1", from: WALLET, to: "0x000000000000000000000000000000000000dead" } } }) }));
  assert.notEqual(pillOf(card), "Verified");
  assert.match(card.textContent, /No match/);
});

test("fix M-3: a revoked or retired published key fails the in-browser signature check", async () => {
  const w = await world();
  for (const status of ["revoked", "retired"]) {
    const { card } = await runApp(w.receipt.receipt_id, fullRoutes(w, { "/prove/keys": () => ({ body: [{ keyId: "g402-key-abd1d4075c8eeded", alg: "ed25519", publicKeyHex: "4901a07e0b787ad6f187dd29af20115349f854ecaf295b0a9e54ecd2b10c5c0c", status }] }) }));
    const ta = card.find((n) => n.tagName === "textarea");
    ta.value = JSON.stringify({ ...RECEIPT, signature: { alg: "ed25519", key_id: "g402-key-abd1d4075c8eeded", value: "00".repeat(64) } });
    card.find((n) => n.tagName === "button" && /Check signature/.test(n.textContent)).click();
    await settle(50);
    const res = card.find((n) => n.tagName === "p" && /^Fail/.test(n.textContent));
    assert.ok(res, status + ": a Fail line rendered");
    assert.match(res.textContent, new RegExp(status));
    assert.equal(res.className, "bad");
  }
});

test("fix M-4: /api/verify with anchor:null renders 'not anchored yet' and no Verified, without crashing", async () => {
  const w = await world();
  w.verify.records = [{ chain: "UnyKorn Chain", leaf: w.leaf, index: 2, anchor: null, path: null }];
  const { card } = await runApp(w.receipt.receipt_id, fullRoutes(w));
  assert.ok(card, "card rendered");
  assert.match(card.textContent, /not anchored yet/i);
  assert.notEqual(pillOf(card), "Verified");
});

test("fix M-4: desk sample button shows a message when /api/overview could not be read", async () => {
  const w = await world();
  const { byId } = await runApp(w.receipt.receipt_id, fullRoutes(w));
  byId.deskSample.click();
  await settle(10);
  assert.match(byId.verifyOut.textContent, /desk sample could not be loaded/i);
});

test("fix C-1: desk batch privacy note alone does not block Verified, but a batch with no Base read is not Verified", async () => {
  const w = await world();
  const rec = w.verify.records[1];
  w.verify = { found: true, ref_id: "batch:rail:31", ref_type: "batch", records: [{ ...rec, leaf: null, index: null, path: null }] };
  const ok = await runApp("batch:rail:31", fullRoutes(w));
  assert.equal(pillOf(ok.card), "Verified", JSON.stringify(checksOf(ok.card)));
  assert.doesNotMatch(summaryOf(ok.card).textContent, /UnyKorn Chain Beta/, "the headline lists only what was read");
  const down = await runApp("batch:rail:31", fullRoutes(w, { "mainnet.base.org": () => null }));
  assert.notEqual(pillOf(down.card), "Verified");
});
