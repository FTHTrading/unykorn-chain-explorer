import { test } from "node:test";
import assert from "node:assert/strict";
import { auraSlot, shapeBlock, avgBlockSeconds, producedByAuthority } from "../src/network.js";

// slot 0x0000000011223344 little-endian = 4433221100000000
const LOG = "0x066175726120" + "4433221100000000";
test("Aura slot is read little-endian from the pre-runtime digest", () => {
  assert.equal(auraSlot([LOG]), 0x11223344n);
  assert.equal(auraSlot(["0x05abcdef"]), null);
  assert.equal(auraSlot(undefined), null);
});

test("block rows carry time, validator and finality", () => {
  const b = shapeBlock({ number: 10, hash: "0xaa", header: { digest: { logs: [LOG] } }, extrinsics: ["a", "b"], finalized: 12, authorities: 5 });
  assert.equal(b.time, new Date(0x11223344 * 6000).toISOString());
  assert.equal(b.validator, (0x11223344 % 5) + 1);
  assert.equal(b.extrinsics, 2);
  assert.equal(b.finalized, true);
  assert.equal(shapeBlock({ number: 13, hash: "0xbb", header: {}, extrinsics: null, finalized: 12, authorities: 5 }).finalized, false);
  assert.deepEqual(producedByAuthority([{ validator: 1 }, { validator: 1 }, { validator: 5 }, { validator: null }]), { 0: 2, 4: 1 });
});

test("average block time from slots", () => {
  const rows = [{ number: 1, time: "2026-10-10T00:00:00Z" }, { number: 3, time: "2026-10-10T00:00:12Z" }];
  assert.equal(avgBlockSeconds(rows), 6);
  assert.equal(avgBlockSeconds([rows[0]]), null);
});
