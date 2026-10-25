import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanRef, publicBatch, verifyAllowed } from "../src/queries.js";

test("only payment and agent records can be verified publicly", () => {
  assert.equal(verifyAllowed({ stream: "rail" }), true);
  assert.equal(verifyAllowed({ stream: "agents" }), true);
  assert.equal(verifyAllowed({ stream: "desk" }), false);
  assert.equal(verifyAllowed(null), false);
});

test("record ids are restricted to a safe character set", () => {
  assert.equal(cleanRef(" g402-22fd3c6e1963d1e5 "), "g402-22fd3c6e1963d1e5");
  assert.equal(cleanRef("intake-01@abc123"), "intake-01@abc123");
  assert.equal(cleanRef("x' OR 1=1 --"), null);
  assert.equal(cleanRef("ab"), null);
  assert.equal(cleanRef(undefined), null);
});

test("public batch carries no fields beyond the allowlist", () => {
  const b = publicBatch({ stream: "rail", seq: 1, root: "r", prev_root: "p", count: 2, first_ref: 1, last_ref: 2, tx: "t", block: 3, at: "a", chain_id: 1, contract: "c", secret: "x" });
  assert.deepEqual(Object.keys(b).sort(), ["at", "block", "count", "first_ref", "last_ref", "prev_root", "root", "seq", "stream", "tx"].sort());
});

import { registryOf, LEGACY_REGISTRY } from "../src/queries.js";

test("record contract = the contract of the newest EVM batch; v1 is listed as history once replaced", () => {
  const v2 = "0x1111111111111111111111111111111111111111";
  assert.deepEqual(registryOf({ contract: v2 }), { registry: v2, previous: [LEGACY_REGISTRY] });
  assert.deepEqual(registryOf({ contract: LEGACY_REGISTRY }), { registry: LEGACY_REGISTRY, previous: [] });
});

test("no EVM batch or a malformed contract falls back to v1, never to arbitrary text", () => {
  assert.deepEqual(registryOf(null), { registry: LEGACY_REGISTRY, previous: [] });
  assert.deepEqual(registryOf({ contract: "unykorn_beta" }), { registry: LEGACY_REGISTRY, previous: [] });
  assert.deepEqual(registryOf({ contract: "<script>" }), { registry: LEGACY_REGISTRY, previous: [] });
});

// ---- T8: link a record chain batch to the first Base checkpoint that covers it; batch refs for desk records ----
import { coveringCheckpoint, batchRef } from "../src/queries.js";
const cp = (block, rail, desk) => ({ block, digest: "0x" + "ab".repeat(32), summary: JSON.stringify({ block, streams: { rail: { seq: rail, root: "0x" + "11".repeat(32) }, desk: { seq: desk, root: "0x" + "22".repeat(32) }, agents: { seq: 1, root: "0x" + "33".repeat(32) } } }), base_tx: "0x" + "cd".repeat(32), base_block: 1, at: "2026-10-25T06:05:25Z" });

test("coveringCheckpoint picks the earliest checkpoint whose stream seq reaches the batch", () => {
  const list = [cp(643051, 31, 42), cp(599843, 30, 40), cp(4041, 6, 4)];
  assert.equal(coveringCheckpoint(list, "rail", 3).block, 4041);
  assert.equal(coveringCheckpoint(list, "rail", 7).block, 599843);
  assert.equal(coveringCheckpoint(list, "rail", 31).block, 643051);
  assert.equal(coveringCheckpoint(list, "rail", 32), null, "newer than the latest checkpoint");
  assert.equal(coveringCheckpoint(list, "desk", 41).block, 643051);
  assert.equal(coveringCheckpoint(list, "uny:rail", 3), null, "UnyKorn Chain streams are not in the Base summary");
  assert.equal(coveringCheckpoint([{ ...cp(1, 1, 1), summary: "not json" }], "rail", 1), null);
});

test("batchRef parses batch:<stream>:<seq> for the three record chain streams only", () => {
  assert.deepEqual(batchRef("batch:desk:42"), { stream: "desk", seq: 42 });
  assert.deepEqual(batchRef("batch:rail:3"), { stream: "rail", seq: 3 });
  assert.equal(batchRef("batch:uny:desk:1"), null);
  assert.equal(batchRef("batch:desk:0"), null);
  assert.equal(batchRef("batch:desk:x"), null);
  assert.equal(batchRef("g402-22fd3c6e1963d1e5"), null);
});
