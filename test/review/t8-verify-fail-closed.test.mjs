// FORGE Phase 4 review of T8 (dcc6107..5602594): the verifier's headline must never read "Verified" when a check
// failed, was not run, or its input could not be read. Runs the real public/app.js (see _harness.mjs).
import { fullRoutes } from "./_honest.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { runApp, pillOf, checksOf, world, honestRoutes, RECEIPT, lib, webcrypto, enc } from "./_harness.mjs";

// ---------------- properties that HOLD (expected to pass) ----------------

test("held: honest world renders Verified (harness sanity)", async () => {
  // Updated after r1 fixes: an honest world now includes the independent reads (Base self-send from the
  // checkpoint wallet + the anchored root on UnyKorn Chain Beta); without them the page must say "Partly checked".
  const w = await world();
  const { card } = await runApp(w.receipt.receipt_id, fullRoutes(w));
  assert.equal(pillOf(card), "Verified", JSON.stringify(checksOf(card)));
});

test("held: tampered receipt (rail copy amount changed) renders Mismatch", async () => {
  const w = await world();
  const tampered = { ...RECEIPT, amount_usd: 8 };
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w, { "/receipts/g402-22fd3c6e1963d1e5": (u) => (u.endsWith("/verify") ? { body: { valid: true } } : { body: { receipt: tampered } }) }));
  assert.equal(pillOf(card), "Mismatch");
});

test("held: wrong Merkle path renders Mismatch", async () => {
  const w = await world();
  w.verify.records[0].path = w.verify.records[0].path.map((s, i) => (i === 1 ? { ...s, hash: "11".repeat(32) } : s));
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w));
  assert.equal(pillOf(card), "Mismatch");
});

test("held: wrong checkpoint digest renders Mismatch", async () => {
  const w = await world();
  w.verify.records[1].to_checkpoint.checkpoint.digest = "0x" + "22".repeat(32);
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w));
  assert.equal(pillOf(card), "Mismatch");
});

test("held: Ed25519 signature from a different key (same key_id) fails in the browser box", async () => {
  const w = await world();
  const good = await webcrypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const evil = await webcrypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const pubHex = Buffer.from(await webcrypto.subtle.exportKey("raw", good.publicKey)).toString("hex");
  const full = { ...RECEIPT, payer: "0xA1d1000000000000000000000000000000001978" };
  const sigBlock = { alg: "ed25519", domain: lib.RECEIPT_DOMAIN, key_id: "g402-key-abd1d4075c8eeded" };
  const signed = { ...full, signature: { ...sigBlock, value: "" } };
  const msg = lib.receiptMessage(signed);
  signed.signature.value = Buffer.from(await webcrypto.subtle.sign({ name: "Ed25519" }, evil.privateKey, msg)).toString("hex");
  // library level
  assert.equal((await lib.verifyReceiptSignature(signed, pubHex)).valid, false);
  // and good key passes (control)
  const ok = { ...full, signature: { ...sigBlock, value: Buffer.from(await webcrypto.subtle.sign({ name: "Ed25519" }, good.privateKey, msg)).toString("hex") } };
  assert.equal((await lib.verifyReceiptSignature(ok, pubHex)).valid, true);
  // tampered after signing fails
  assert.equal((await lib.verifyReceiptSignature({ ...ok, amount_usd: 9 }, pubHex)).valid, false);
  // page level
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w, { "/prove/keys": () => ({ body: [{ keyId: "g402-key-abd1d4075c8eeded", publicKeyHex: pubHex }] }) }));
  const ta = card.find((n) => n.tagName === "textarea");
  ta.value = JSON.stringify(signed);
  card.find((n) => n.tagName === "button" && /Check signature/.test(n.textContent)).click();
  for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r));
  const res = card.find((n) => n.tagName === "p" && /^(Fail|Pass)/.test(n.textContent));
  assert.ok(res, "a result line rendered");
  assert.match(res.textContent, /^Fail/);
  assert.equal(res.className, "bad");
});

test("held: Base transaction with mismatched calldata shows 'No match' in the Base result line", async () => {
  const w = await world();
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w, { "mainnet.base.org": () => ({ body: { result: { input: w.calldata("0x" + "33".repeat(32)), blockNumber: "0x1" } } }) }));
  card.find((n) => n.tagName === "button" && /Check this checkpoint on Base/.test(n.textContent)).click();
  for (let i = 0; i < 80; i++) await new Promise((r) => setImmediate(r));
  const line = card.find((n) => n.tagName === "span" && /^(No match|Match on Base)/.test(n.textContent));
  assert.ok(line);
  assert.match(line.textContent, /^No match/);
});

// ---------------- FINDINGS (expected to FAIL on 5602594) ----------------

test("C-1a: rail receipt unreadable (fetch fails) must not render Verified — fingerprint was never rebuilt", async () => {
  const w = await world();
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w, { "twin.unykorn.org": () => null }));
  assert.notEqual(pillOf(card), "Verified", "checks: " + JSON.stringify(checksOf(card)));
});

test("C-1b: rail's own signature check says valid:false, page must not render Verified", async () => {
  const w = await world();
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w, { "/receipts/g402-22fd3c6e1963d1e5/verify": () => ({ body: { receipt_id: RECEIPT.receipt_id, signed: true, valid: false, key_id: "g402-key-abd1d4075c8eeded", reason: "signature does not match" } }) }));
  assert.notEqual(pillOf(card), "Verified");
});

test("C-1c: after the Base check returns 'No match', the headline must not still read Verified", async () => {
  const w = await world();
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w, { "mainnet.base.org": () => ({ body: { result: { input: w.calldata("0x" + "33".repeat(32)), blockNumber: "0x1" } } }) }));
  card.find((n) => n.tagName === "button" && /Check this checkpoint on Base/.test(n.textContent)).click();
  for (let i = 0; i < 80; i++) await new Promise((r) => setImmediate(r));
  assert.match(card.textContent, /No match/);
  assert.notEqual(pillOf(card), "Verified");
});

test("C-2a: 'Verified' (\"exists on two chains and on Base\") renders without reading Base or either chain", async () => {
  const w = await world();
  const seen = [];
  const base = honestRoutes(w);
  const { card } = await runApp(w.receipt.receipt_id, async (u, o) => { seen.push(u); return base(u, o); });
  if (pillOf(card) === "Verified") {
    const independent = seen.filter((u) => /mainnet\.base\.org|rpc\.unykorn\.org|uny-beta/.test(u));
    assert.ok(independent.length > 0, "Verified shown after fetching only: " + JSON.stringify(seen));
  }
});

test("C-1d: agent card changed since the record (check not run) must not render Verified", async () => {
  const card0 = { name: "genesis402", description: "v1" };
  const row = await lib.agentLeafRow("genesis402", card0);
  const leaf = await lib.leafOf("agent-card", row);
  const ref = "genesis402@" + row.card_sha256.slice(0, 16);
  const leaves = [leaf, await lib.sha256Hex("x")];
  const root = await lib.merkleRoot(leaves);
  const path = await lib.merklePath(leaves, 0);
  const verify = { found: true, ref_id: ref, ref_type: "agent-card", records: [{ chain: "UnyKorn Chain", leaf, index: 0, anchor: { stream: "uny:agents", seq: 1, root, count: 2, tx: "0x" + "ee".repeat(32), block: 182, at: "2026-10-10T13:36:19.733Z" }, path }] };
  const { card } = await runApp(ref, async (u) => {
    if (u.startsWith("/api/verify")) return { body: verify };
    if (u.includes("/registration.json")) return { body: { name: "genesis402", description: "v2 changed" } };
    return null;
  });
  assert.notEqual(pillOf(card), "Verified", JSON.stringify(checksOf(card)));
});

test("C-2b: Base tx carrying the right calldata but sent by a wallet that is not the UnyKorn checkpoint wallet must not say 'Match on Base'", async () => {
  const w = await world();
  const attacker = "0x000000000000000000000000000000000000dead";
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w, { "mainnet.base.org": () => ({ body: { result: { input: w.calldata(), blockNumber: "0x2349340", from: attacker, to: attacker } } }) }));
  card.find((n) => n.tagName === "button" && /Check this checkpoint on Base/.test(n.textContent)).click();
  for (let i = 0; i < 80; i++) await new Promise((r) => setImmediate(r));
  const line = card.find((n) => n.tagName === "span" && /^(No match|Match on Base)/.test(n.textContent));
  assert.ok(line);
  assert.doesNotMatch(line.textContent, /^Match on Base/, "accepted a checkpoint tx from " + attacker);
});

test("M-1: a pending (unmined) Base tx (blockNumber null) must not say 'Match on Base'", async () => {
  const w = await world();
  const { card } = await runApp(w.receipt.receipt_id, honestRoutes(w, { "mainnet.base.org": () => ({ body: { result: { input: w.calldata(), blockNumber: null, from: "0x1615aa2a098f1ccdfeeb1b75e3b60960f20eb75b" } } }) }));
  card.find((n) => n.tagName === "button" && /Check this checkpoint on Base/.test(n.textContent)).click();
  for (let i = 0; i < 80; i++) await new Promise((r) => setImmediate(r));
  const line = card.find((n) => n.tagName === "span" && /^(No match|Match on Base)/.test(n.textContent));
  assert.doesNotMatch(line.textContent, /^Match on Base/, line.textContent);
});
