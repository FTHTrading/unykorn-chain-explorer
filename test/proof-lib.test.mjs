// T8: the proof logic that runs in the visitor's browser (public/proof-lib.js). Real fixtures read from the live
// services on 2026-10-25: a paid sanctions-screen receipt, the genesis402 agent card proof, checkpoint 643051 on Base.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, sign as nodeSign } from "node:crypto";
import {
  canonical, jcs, receiptLeafRow, leafOf, rootFromPath, merklePath, merkleRoot, keccak256Hex, decodeCheckpointCalldata,
  checkpointDigest, linkToCheckpoint, receiptMessage, verifyReceiptSignature, RECEIPT_DOMAIN, publicReceiptView,
} from "../public/proof-lib.js";

const fx = (n) => JSON.parse(readFileSync(new URL("./fixtures/" + n, import.meta.url), "utf8"));
const RECEIPT = fx("receipt-g402-22fd3c6e1963d1e5.json").receipt;
const VERIFY = fx("verify-g402-22fd3c6e1963d1e5.json");
const AGENT = fx("verify-agent-genesis402.json");
const CP = fx("checkpoint-643051.json");

test("canonical JSON sorts keys at every level and drops undefined (same as the anchor job)", () => {
  assert.equal(canonical({ b: 1, a: { d: [1, { z: 1, y: null }], c: undefined } }), '{"a":{"d":[1,{"y":null,"z":1}]},"b":1}');
  assert.equal(jcs({ b: 0.008, a: "x" }), '{"a":"x","b":0.008}');
  assert.throws(() => jcs({ a: () => 1 }), /unsupported/);
  assert.throws(() => jcs({ a: Infinity }), /non-finite/);
});

test("the leaf rebuilt in the browser from the public receipt equals the leaf written on both chains", async () => {
  const row = receiptLeafRow(RECEIPT);
  assert.deepEqual(Object.keys(row).sort(), ["amount_usd", "at", "payer_class", "rail", "receipt_id", "result_sha256", "settled_by", "signature_key_id", "task", "tx_hash"]);
  assert.equal("payer" in row, false, "the shortened payer address is not part of the fingerprint");
  const leaf = await leafOf("receipt", row);
  assert.equal(leaf, "889e0f005138c0d78f0ad15209c85fb7f93519642298bc4526581293172ca353");
  for (const r of VERIFY.records) assert.equal(r.leaf, leaf, r.chain);
  // A changed field gives a different leaf.
  assert.notEqual(await leafOf("receipt", { ...row, amount_usd: 0.009 }), leaf);
});

test("Merkle path from leaf to batch root: the real receipt and agent proofs rebuild their roots", async () => {
  for (const v of [VERIFY, AGENT]) for (const r of v.records) {
    assert.equal(await rootFromPath(r.leaf, r.path), r.anchor.root, `${v.ref_id} ${r.anchor.stream}`);
  }
  // A tampered sibling fails.
  const r = VERIFY.records[0];
  const bad = r.path.map((s, i) => (i === 2 ? { ...s, hash: s.hash.replace(/^./, (c) => (c === "0" ? "1" : "0")) } : s));
  assert.notEqual(await rootFromPath(r.leaf, bad), r.anchor.root);
  assert.notEqual(await rootFromPath(r.leaf, r.path.map((s, i) => (i === 1 ? { ...s, side: s.side === "left" ? "right" : "left" } : s))), r.anchor.root);
});

test("merklePath agrees with merkleRoot for every index of trees of 1 to 9 leaves (odd node duplicated)", async () => {
  const leaves = Array.from({ length: 9 }, (_, i) => (i + 1).toString(16).padStart(64, "a"));
  for (let n = 1; n <= 9; n++) {
    const list = leaves.slice(0, n), root = await merkleRoot(list);
    for (let i = 0; i < n; i++) assert.equal(await rootFromPath(list[i], await merklePath(list, i)), root, `n=${n} i=${i}`);
  }
  assert.deepEqual(await merklePath([leaves[0]], 0), []);
  assert.equal(await merkleRoot([leaves[0]]), leaves[0]);
});

test("keccak-256 matches the published vectors", () => {
  const enc = (s) => new TextEncoder().encode(s);
  assert.equal(keccak256Hex(enc("")), "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  assert.equal(keccak256Hex(enc("abc")), "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
  // Multi-block input (> 136-byte rate).
  assert.equal(keccak256Hex(enc("a".repeat(200))), keccak256Hex(enc("a".repeat(100) + "a".repeat(100))));
  assert.equal(keccak256Hex(enc("a".repeat(136))).length, 64);
});

test("the checkpoint digest the page computes from the published summary equals the digest written to Base", () => {
  assert.equal(checkpointDigest(CP.summary), CP.digest);
  assert.notEqual(checkpointDigest(CP.summary.replace('"seq":31', '"seq":32')), CP.digest);
});

test("Base calldata decodes to marker + digest + record chain block", () => {
  const d = decodeCheckpointCalldata(CP.base_input);
  assert.deepEqual(d, { ok: true, prefix: "UNYKORN1", digest: CP.digest, block: 643051 });
  assert.equal(decodeCheckpointCalldata("0x1234").ok, false);
  assert.equal(decodeCheckpointCalldata("0x" + "00".repeat(48)).ok, false, "wrong marker");
  assert.equal(decodeCheckpointCalldata(CP.base_input + "00").ok, false, "wrong length");
});

test("batch link to a checkpoint: each prev_root points at the batch before, and the last root is the one in the summary", () => {
  const summary = JSON.parse(CP.summary);
  const r31 = summary.streams.rail.root.slice(2);
  const chain = [
    { seq: 29, root: "b3".repeat(32), prev_root: "4e".repeat(32) },
    { seq: 30, root: "9d".repeat(32), prev_root: "b3".repeat(32) },
    { seq: 31, root: r31, prev_root: "9d".repeat(32) },
  ];
  const ok = linkToCheckpoint({ stream: "rail", root: chain[0].root, seq: 29 }, chain, summary);
  assert.equal(ok.ok, true, ok.reason);
  const broken = chain.map((b, i) => (i === 1 ? { ...b, prev_root: "00".repeat(32) } : b));
  assert.equal(linkToCheckpoint({ stream: "rail", root: chain[0].root, seq: 29 }, broken, summary).ok, false);
  const wrongEnd = chain.map((b, i) => (i === 2 ? { ...b, root: "11".repeat(32) } : b));
  assert.equal(linkToCheckpoint({ stream: "rail", root: chain[0].root, seq: 29 }, wrongEnd, summary).ok, false);
  assert.equal(linkToCheckpoint({ stream: "rail", root: "ff".repeat(32), seq: 29 }, chain, summary).ok, false, "start root must be the batch's root");
  assert.equal(linkToCheckpoint({ stream: "rail", root: r31, seq: 31 }, [chain[2]], summary).ok, true, "the checkpointed batch itself");
});

function signed(receipt, privateKey, keyId = "g402-key-test") {
  const body = { ...receipt }; delete body.signature;
  const value = nodeSign(null, Buffer.from(RECEIPT_DOMAIN + "\n" + jcs(body), "utf8"), privateKey).toString("hex");
  return { ...receipt, signature: { alg: "ed25519", key_id: keyId, domain: RECEIPT_DOMAIN, value } };
}

test("Ed25519 receipt signature: a good receipt passes, a tampered one fails (the rail's signing rule)", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pubHex = publicKey.export({ type: "spki", format: "der" }).subarray(12).toString("hex");
  const full = { ...RECEIPT, payer: "0xA1d1000000000000000000000000000000001978" };
  const good = signed(full, privateKey);
  assert.equal(new TextDecoder().decode(receiptMessage(good)).split("\n")[0], "genesis402-payment-receipt/1");
  assert.deepEqual(await verifyReceiptSignature(good, pubHex), { valid: true, key_id: "g402-key-test" });
  const tampered = { ...good, amount_usd: 0.08 };
  assert.equal((await verifyReceiptSignature(tampered, pubHex)).valid, false);
  const otherKey = generateKeyPairSync("ed25519").publicKey.export({ type: "spki", format: "der" }).subarray(12).toString("hex");
  assert.equal((await verifyReceiptSignature(good, otherKey)).valid, false);
  assert.match((await verifyReceiptSignature({ ...good, signature: { ...good.signature, domain: "other/1" } }, pubHex)).reason, /malformed|unsupported/);
  assert.match((await verifyReceiptSignature(RECEIPT, pubHex)).reason, /no signature/);
  assert.equal((await verifyReceiptSignature(good, "zz")).valid, false);
});

test("the receipt card shows public fields only: no payer address, ever", () => {
  const v = publicReceiptView({ ...RECEIPT, payer: "0xA1d1…1978", email: "x@y.z", signature: { value: "ab" } });
  assert.deepEqual(Object.keys(v), ["receipt_id", "task", "rail", "amount_usd", "tx_hash", "result_sha256", "signature_key_id", "at", "payer_class", "settled_by"]);
  assert.equal(JSON.stringify(v).includes("A1d1"), false);
  assert.equal(v.payer_class, "external");
});

test("agent record: the leaf rebuilt from the live agent card equals the anchored leaf (name@fingerprint)", async () => {
  const { agentLeafRow } = await import("../public/proof-lib.js");
  const card = fx("agent-card-genesis402.json");
  const row = await agentLeafRow("genesis402", card);
  assert.equal(row.card_sha256.slice(0, 16), "c542aab70c877c9d");
  assert.equal(await leafOf("agent-card", row), AGENT.records[0].leaf);
  assert.notEqual(await leafOf("agent-card", await agentLeafRow("genesis402", { ...card, name: "x" })), AGENT.records[0].leaf);
});
