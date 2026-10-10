import { test } from "node:test";
import assert from "node:assert/strict";
import { screen } from "../src/unyrpc.js";

const call = (method, params = []) => ({ jsonrpc: "2.0", id: 1, method, params });

test("read methods pass", () => {
  assert.equal(screen(call("chain_getHeader")).ok, true);
  assert.equal(screen([call("system_chain"), call("chain_getFinalizedHead")]).ok, true);
});

test("writes, key and admin methods are refused", () => {
  for (const m of ["author_submitExtrinsic", "author_insertKey", "author_rotateKeys", "author_submitAndWatchExtrinsic", "system_addReservedPeer", "offchain_localStorageSet", "sudo"]) {
    assert.equal(screen(call(m)).ok, false, m);
  }
});

test("malformed or oversized requests are refused", () => {
  assert.equal(screen({ method: "chain_getHeader" }).ok, false);
  assert.equal(screen(call("chain_getHeader", { a: 1 })).ok, false);
  assert.equal(screen(Array.from({ length: 21 }, () => call("system_chain"))).ok, false);
  assert.equal(screen([]).ok, false);
});
