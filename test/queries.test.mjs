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
