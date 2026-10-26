import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { twox128, blake2b, toHex, fromHex } from "../src/hash.js";

const enc = (s) => new TextEncoder().encode(s);

// Reference values from @polkadot/util-crypto 13.5.6 (xxhashAsU8a(s, 128)), derived once outside the repo.
test("twox128 matches known Substrate prefixes", () => {
  assert.equal(toHex(twox128("System")), "0x26aa394eea5630e07c48ae0c9558cef7");
  assert.equal(toHex(twox128("Account")), "0xb99d880ec681799c0cf30e8886371da9");
  assert.equal(toHex(twox128("Registry")), "0x8a493ef65ff3987a1fbc9979200ad1af");
  assert.equal(toHex(twox128("Items")), "0x778864718b26621b3bb0d5f62124f657");
});

test("twox128 covers every tail path (empty, 1, 10, 13, 40 and 100 bytes)", () => {
  assert.equal(toHex(twox128("")), "0x99e9d85137db46ef4bbea33613baafd5");
  assert.equal(toHex(twox128("a")), "0x5b6e8ca9f1c44ed2c646cdc381bcc2de");
  assert.equal(toHex(twox128("abcdefgh12")), "0xc9650f5f52502aadfbf0892f8add2c1f");
  assert.equal(toHex(twox128("abcdefghijklm")), "0x2513c5ebc0db4a939b297687cff6aab9");
  assert.equal(toHex(twox128("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMN")), "0x8a355346d45633c0a3fc0e8741ce0712");
  assert.equal(toHex(twox128("0123456789".repeat(10))), "0xfaff5a31967b0ef8afc5bd68f1840aa5");
});

test("blake2b-128 of empty input is the published vector", () => {
  assert.equal(toHex(blake2b(new Uint8Array(0), 16)), "0xcae66941d9efbd404e4d88758ea67670");
});

test("blake2b-512 equals node's OpenSSL blake2b512 across block boundaries", () => {
  for (const n of [0, 1, 3, 127, 128, 129, 255, 256, 300]) {
    const data = new Uint8Array(n).map((_, i) => (i * 7 + 3) & 0xff);
    const want = createHash("blake2b512").update(data).digest("hex");
    assert.equal(toHex(blake2b(data, 64)).slice(2), want, "length " + n);
  }
  assert.equal(toHex(blake2b(enc("abc"), 64)).slice(2), "ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923");
});

test("hex helpers round-trip and reject bad input", () => {
  assert.deepEqual([...fromHex("0x00ff10")], [0, 255, 16]);
  assert.equal(toHex(Uint8Array.of(0, 255, 16)), "0x00ff10");
  assert.throws(() => fromHex("0xabc"));
  assert.throws(() => fromHex("zz"));
});
