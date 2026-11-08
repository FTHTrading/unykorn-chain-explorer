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

test("the genesis402 witness ledger stream is publicly verifiable on UnyKorn Chain; desk streams still are not", async () => {
  const q = await import("../src/queries.js");
  assert.equal(q.verifyAllowed({ stream: "uny:truth-ledger-v1" }), true);
  assert.equal(q.STREAM_LABEL["uny:truth-ledger-v1"], "Witness ledger (genesis402)");
  assert.equal(q.chainOf("uny:truth-ledger-v1"), "UnyKorn Chain");
  assert.equal(q.verifyAllowed({ stream: "uny:desk" }), false);
  assert.equal(q.verifyAllowed({ stream: "truth-ledger-v1" }), false);
  assert.deepEqual(q.PUBLIC_VERIFY_STREAMS.slice(0, 4), ["rail", "agents", "uny:rail", "uny:agents"]);
});
