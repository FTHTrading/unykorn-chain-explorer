// The Besu QBFT chain (id 37332) is the UnyKorn Record Chain; "UnyKorn Chain" names the Polkadot SDK chain (Chain Beta).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("overview names chain 37332 the UnyKorn Record Chain and says it runs Hyperledger Besu", () => {
  const src = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
  const line = src.split("\n").find((l) => l.includes("chain_id: 37332"));
  assert.ok(line, "overview chain block present");
  assert.match(line, /name: "UnyKorn Record Chain"/);
  assert.match(line, /client: "Hyperledger Besu"/);
  assert.doesNotMatch(line, /name: "UnyKorn Chain"[,\s]/);
});
