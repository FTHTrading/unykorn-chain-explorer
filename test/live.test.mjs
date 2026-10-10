import { test } from "node:test";
import assert from "node:assert/strict";
import { classOf, shapeReceipts, shapeAnchors } from "../src/live.js";

test("internal and tester payers are never shown as customers", () => {
  assert.equal(classOf("internal (operator wallet - rail test, not demand)"), "test");
  assert.equal(classOf("tester"), "test");
  assert.equal(classOf("external"), "outside");
  assert.equal(classOf(undefined), "unknown");
});

test("receipts are trimmed to safe public fields", () => {
  const r = shapeReceipts({ receipts: [{ receipt_id: "g402-1", at: "2026-10-10T14:45:44Z", task: "prove", amount_usd: 0.25, rail: "base:usdc", tx_hash: "0x" + "a".repeat(64), payer: "0x6959…7DB1", payer_class: "internal (x)", result_sha256: "zz" }] });
  assert.deepEqual(Object.keys(r[0]).sort(), ["amount_usd", "at", "class", "rail", "receipt_id", "service", "tx"]);
  assert.equal(r[0].class, "test");
  assert.equal(shapeReceipts({ receipts: [{ tx_hash: "not-a-hash" }] })[0].tx, null);
  assert.deepEqual(shapeReceipts(null), []);
});

test("anchors are labelled by chain", () => {
  const a = shapeAnchors([{ stream: "uny:rail", seq: 3, count: 10, at: "t", tx: "0x1" }, { stream: "rail", seq: 9, count: 2, at: "t", tx: "0x2" }]);
  assert.equal(a[0].chain, "UnyKorn Chain"); assert.equal(a[1].chain, "Record chain");
});

test("known crawler wallets are shown as automated buyers", async () => {
  const { classOf } = await import("../src/live.js");
  assert.equal(classOf("external", "0xec2a…d034"), "automated");
  assert.equal(classOf("external", "0xC9c7…1670"), "automated");
  assert.equal(classOf("external", "0xA1d1…1978"), "outside");
});
