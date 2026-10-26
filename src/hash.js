// Pure-JS hashes needed to derive Substrate storage keys without any dependency:
//   twox128 = xxhash64(seed 0) ++ xxhash64(seed 1), each little-endian  (pallet and storage-item prefixes)
//   blake2b with a 128-bit output                                       (the Blake2_128Concat map hasher)
// Verified against known vectors in test/hash.test.mjs. BigInt keeps the 64-bit arithmetic simple; inputs are tiny.

const M64 = (1n << 64n) - 1n;
const rotl = (x, r) => ((x << BigInt(r)) | (x >> BigInt(64 - r))) & M64;
const mul = (a, b) => (a * b) & M64;
const add = (a, b) => (a + b) & M64;

const P1 = 0x9e3779b185ebca87n, P2 = 0xc2b2ae3d27d4eb4fn, P3 = 0x165667b19e3779f9n, P4 = 0x85ebca77c2b2ae63n, P5 = 0x27d4eb2f165667c5n;

function bytesOf(input) {
  if (typeof input === "string") return new TextEncoder().encode(input);
  if (input instanceof Uint8Array) return input;
  throw new TypeError("expected a string or Uint8Array");
}

function read64(b, i) { let v = 0n; for (let k = 7; k >= 0; k--) v = (v << 8n) | BigInt(b[i + k]); return v; }
function read32(b, i) { return BigInt(b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) & 0xffffffffn; }

function xxRound(acc, input) { return mul(rotl(add(acc, mul(input, P2)), 31), P1); }
function xxMerge(acc, val) { return add(mul(acc ^ xxRound(0n, val), P1), P4); }

export function xxhash64(input, seed = 0n) {
  const b = bytesOf(input), len = b.length;
  let i = 0, h;
  if (len >= 32) {
    let v1 = add(add(seed, P1), P2), v2 = add(seed, P2), v3 = seed, v4 = (seed - P1) & M64;
    for (; i <= len - 32; i += 32) {
      v1 = xxRound(v1, read64(b, i)); v2 = xxRound(v2, read64(b, i + 8));
      v3 = xxRound(v3, read64(b, i + 16)); v4 = xxRound(v4, read64(b, i + 24));
    }
    h = add(add(rotl(v1, 1), rotl(v2, 7)), add(rotl(v3, 12), rotl(v4, 18)));
    h = xxMerge(h, v1); h = xxMerge(h, v2); h = xxMerge(h, v3); h = xxMerge(h, v4);
  } else {
    h = add(seed, P5);
  }
  h = add(h, BigInt(len));
  for (; i + 8 <= len; i += 8) h = add(mul(rotl(h ^ xxRound(0n, read64(b, i)), 27), P1), P4);
  if (i + 4 <= len) { h = add(mul(rotl(h ^ mul(read32(b, i), P1), 23), P2), P3); i += 4; }
  for (; i < len; i++) h = mul(rotl(h ^ mul(BigInt(b[i]), P5), 11), P1);
  h ^= h >> 33n; h = mul(h, P2); h ^= h >> 29n; h = mul(h, P3); h ^= h >> 32n;
  return h;
}

function le64(v) { const o = new Uint8Array(8); for (let k = 0; k < 8; k++) { o[k] = Number(v & 0xffn); v >>= 8n; } return o; }

export function twox128(input) {
  const out = new Uint8Array(16);
  out.set(le64(xxhash64(input, 0n)), 0);
  out.set(le64(xxhash64(input, 1n)), 8);
  return out;
}

// BLAKE2b (RFC 7693), unkeyed, output length 1..64 bytes.
const IV = [
  0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n,
];
const SIGMA = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4], [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13], [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11], [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5], [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
];
const rotr = (x, r) => ((x >> BigInt(r)) | (x << BigInt(64 - r))) & M64;

function compress(h, block, t, last) {
  const m = []; for (let k = 0; k < 16; k++) m.push(read64(block, k * 8));
  const v = [...h, ...IV];
  v[12] ^= t & M64; v[13] ^= (t >> 64n) & M64;
  if (last) v[14] ^= M64;
  const G = (a, b, c, d, x, y) => {
    v[a] = add(add(v[a], v[b]), x); v[d] = rotr(v[d] ^ v[a], 32);
    v[c] = add(v[c], v[d]); v[b] = rotr(v[b] ^ v[c], 24);
    v[a] = add(add(v[a], v[b]), y); v[d] = rotr(v[d] ^ v[a], 16);
    v[c] = add(v[c], v[d]); v[b] = rotr(v[b] ^ v[c], 63);
  };
  for (let r = 0; r < 12; r++) {
    const s = SIGMA[r % 10];
    G(0, 4, 8, 12, m[s[0]], m[s[1]]); G(1, 5, 9, 13, m[s[2]], m[s[3]]);
    G(2, 6, 10, 14, m[s[4]], m[s[5]]); G(3, 7, 11, 15, m[s[6]], m[s[7]]);
    G(0, 5, 10, 15, m[s[8]], m[s[9]]); G(1, 6, 11, 12, m[s[10]], m[s[11]]);
    G(2, 7, 8, 13, m[s[12]], m[s[13]]); G(3, 4, 9, 14, m[s[14]], m[s[15]]);
  }
  for (let k = 0; k < 8; k++) h[k] ^= v[k] ^ v[k + 8];
}

export function blake2b(input, outLen = 64) {
  if (!Number.isInteger(outLen) || outLen < 1 || outLen > 64) throw new RangeError("outLen must be 1..64");
  const data = bytesOf(input);
  const h = IV.slice();
  h[0] ^= 0x01010000n ^ BigInt(outLen);
  let off = 0;
  // Every block but the last is compressed in full; the last (possibly empty-input) block is zero-padded.
  while (data.length - off > 128) {
    compress(h, data.subarray(off, off + 128), BigInt(off + 128), false);
    off += 128;
  }
  const tail = new Uint8Array(128);
  tail.set(data.subarray(off));
  compress(h, tail, BigInt(data.length), true);
  const out = new Uint8Array(64);
  for (let k = 0; k < 8; k++) out.set(le64(h[k]), k * 8);
  return out.slice(0, outLen);
}

export function toHex(u8) { return "0x" + Array.from(u8, (x) => x.toString(16).padStart(2, "0")).join(""); }
export function fromHex(hex) {
  const s = typeof hex === "string" && hex.startsWith("0x") ? hex.slice(2) : hex;
  if (typeof s !== "string" || s.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(s)) throw new Error("bad hex");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
}
