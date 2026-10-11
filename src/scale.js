// Minimal Substrate codecs for the explorer: SCALE compact length, Aura/Session authority lists,
// twox128 storage keys (xxhash64), blake2b and SS58 account encoding. No dependencies, runs in a Worker and in node --test.

const hexBytes = (hex) => { const h = String(hex).replace(/^0x/, ""); const out = new Uint8Array(h.length / 2); for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16); return out; };
const bytesHex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

// SCALE compact<u32> at the start of a byte array: returns { value, bytes } (bytes = prefix width).
export function compactLength(bytes) {
  const b0 = bytes[0];
  const mode = b0 & 3;
  if (mode === 0) return { value: b0 >> 2, bytes: 1 };
  if (mode === 1) return { value: (b0 | (bytes[1] << 8)) >> 2, bytes: 2 };
  if (mode === 2) return { value: ((b0 | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) >>> 2), bytes: 4 };
  const n = (b0 >> 2) + 4; let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + bytes[1 + i]; return { value: v, bytes: 1 + n };
}

// Vec<[u8; 32]> (AuraApi_authorities, Session::Validators, ValidatorSet::Validators): list of 32-byte keys as 0x hex.
export function decodeKeyList(hex) {
  if (!hex) return [];
  const bytes = hexBytes(hex);
  const { value: n, bytes: skip } = compactLength(bytes);
  if (bytes.length !== skip + n * 32) throw new Error(`key list length mismatch: ${bytes.length} bytes for ${n} keys`);
  const out = [];
  for (let i = 0; i < n; i++) out.push("0x" + bytesHex(bytes.subarray(skip + i * 32, skip + (i + 1) * 32)));
  return out;
}

// xxhash64 (BigInt) and twox128 = xxh64(seed 0) || xxh64(seed 1), little-endian, as Substrate's Twox128 hasher.
const P1 = 11400714785074694791n, P2 = 14029467366897019727n, P3 = 1609587929392839161n, P4 = 9650029242287828579n, P5 = 2870177450012600261n, M64 = (1n << 64n) - 1n;
const rotl = (x, r) => ((x << BigInt(r)) | (x >> BigInt(64 - r))) & M64;
const round = (acc, inp) => (rotl((acc + inp * P2) & M64, 31) * P1) & M64;
const merge = (acc, v) => ((acc ^ round(0n, v)) * P1 + P4) & M64;
export function xxh64(buf, seed = 0n) {
  const n = buf.length; let i = 0, h;
  const rd = (o) => { let v = 0n; for (let k = 7; k >= 0; k--) v = (v << 8n) | BigInt(buf[o + k]); return v; };
  if (n >= 32) {
    let v1 = (seed + P1 + P2) & M64, v2 = (seed + P2) & M64, v3 = seed & M64, v4 = (seed - P1) & M64;
    for (; i + 32 <= n; i += 32) { v1 = round(v1, rd(i)); v2 = round(v2, rd(i + 8)); v3 = round(v3, rd(i + 16)); v4 = round(v4, rd(i + 24)); }
    h = (rotl(v1, 1) + rotl(v2, 7) + rotl(v3, 12) + rotl(v4, 18)) & M64;
    h = merge(h, v1); h = merge(h, v2); h = merge(h, v3); h = merge(h, v4);
  } else h = (seed + P5) & M64;
  h = (h + BigInt(n)) & M64;
  for (; i + 8 <= n; i += 8) { h ^= round(0n, rd(i)); h = (rotl(h, 27) * P1 + P4) & M64; }
  if (i + 4 <= n) { let v = 0n; for (let k = 3; k >= 0; k--) v = (v << 8n) | BigInt(buf[i + k]); h ^= (v * P1) & M64; h = (rotl(h, 23) * P2 + P3) & M64; i += 4; }
  for (; i < n; i++) { h ^= (BigInt(buf[i]) * P5) & M64; h = (rotl(h, 11) * P1) & M64; }
  h ^= h >> 33n; h = (h * P2) & M64; h ^= h >> 29n; h = (h * P3) & M64; h ^= h >> 32n;
  return h;
}
const le64 = (v) => { let s = ""; for (let k = 0; k < 8; k++) s += ((v >> BigInt(8 * k)) & 255n).toString(16).padStart(2, "0"); return s; };
export function twox128(s) { const b = new TextEncoder().encode(s); return le64(xxh64(b, 0n)) + le64(xxh64(b, 1n)); }
// Storage key of a plain (non-map) item: twox128(pallet) ++ twox128(item).
export const storageKey = (pallet, item) => "0x" + twox128(pallet) + twox128(item);

// blake2b (RFC 7693), unkeyed, outlen 1..64 bytes. 32-bit word implementation after blakejs (public domain).
const IV32 = new Uint32Array([0xf3bcc908, 0x6a09e667, 0x84caa73b, 0xbb67ae85, 0xfe94f82b, 0x3c6ef372, 0x5f1d36f1, 0xa54ff53a, 0xade682d1, 0x510e527f, 0x2b3e6c1f, 0x9b05688c, 0xfb41bd6b, 0x1f83d9ab, 0x137e2179, 0x5be0cd19]);
const SIGMA = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3, 11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4, 7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8, 9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13, 2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9, 12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11, 13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10, 6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5, 10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3].map((x) => x * 2);
export function blake2b(input, outlen = 64) {
  const v = new Uint32Array(32), m = new Uint32Array(32);
  const add64aa = (a, b) => { const o0 = v[a] + v[b]; let o1 = v[a + 1] + v[b + 1]; if (o0 >= 0x100000000) o1++; v[a] = o0; v[a + 1] = o1; };
  const add64ac = (a, b0, b1) => { let o0 = v[a] + b0; if (b0 < 0) o0 += 0x100000000; let o1 = v[a + 1] + b1; if (o0 >= 0x100000000) o1++; v[a] = o0; v[a + 1] = o1; };
  const G = (a, b, c, d, ix, iy) => {
    const x0 = m[ix], x1 = m[ix + 1], y0 = m[iy], y1 = m[iy + 1];
    add64aa(a, b); add64ac(a, x0, x1);
    let xor0 = v[d] ^ v[a], xor1 = v[d + 1] ^ v[a + 1]; v[d] = xor1; v[d + 1] = xor0;
    add64aa(c, d);
    xor0 = v[b] ^ v[c]; xor1 = v[b + 1] ^ v[c + 1]; v[b] = (xor0 >>> 24) ^ (xor1 << 8); v[b + 1] = (xor1 >>> 24) ^ (xor0 << 8);
    add64aa(a, b); add64ac(a, y0, y1);
    xor0 = v[d] ^ v[a]; xor1 = v[d + 1] ^ v[a + 1]; v[d] = (xor0 >>> 16) ^ (xor1 << 16); v[d + 1] = (xor1 >>> 16) ^ (xor0 << 16);
    add64aa(c, d);
    xor0 = v[b] ^ v[c]; xor1 = v[b + 1] ^ v[c + 1]; v[b] = (xor1 >>> 31) ^ (xor0 << 1); v[b + 1] = (xor0 >>> 31) ^ (xor1 << 1);
  };
  const h = new Uint32Array(16), b = new Uint8Array(128);
  let t = 0, c = 0;
  for (let i = 0; i < 16; i++) h[i] = IV32[i];
  h[0] ^= 0x01010000 ^ outlen;
  const compress = (last) => {
    for (let i = 0; i < 16; i++) { v[i] = h[i]; v[i + 16] = IV32[i]; }
    v[24] ^= t; v[25] ^= t / 0x100000000;
    if (last) { v[28] = ~v[28]; v[29] = ~v[29]; }
    for (let i = 0; i < 32; i++) m[i] = b[4 * i] ^ (b[4 * i + 1] << 8) ^ (b[4 * i + 2] << 16) ^ (b[4 * i + 3] << 24);
    for (let i = 0; i < 12; i++) {
      const s = i * 16;
      G(0, 8, 16, 24, SIGMA[s], SIGMA[s + 1]); G(2, 10, 18, 26, SIGMA[s + 2], SIGMA[s + 3]); G(4, 12, 20, 28, SIGMA[s + 4], SIGMA[s + 5]); G(6, 14, 22, 30, SIGMA[s + 6], SIGMA[s + 7]);
      G(0, 10, 20, 30, SIGMA[s + 8], SIGMA[s + 9]); G(2, 12, 22, 24, SIGMA[s + 10], SIGMA[s + 11]); G(4, 14, 16, 26, SIGMA[s + 12], SIGMA[s + 13]); G(6, 8, 18, 28, SIGMA[s + 14], SIGMA[s + 15]);
    }
    for (let i = 0; i < 16; i++) h[i] = h[i] ^ v[i] ^ v[i + 16];
  };
  for (let i = 0; i < input.length; i++) { if (c === 128) { t += c; compress(false); c = 0; } b[c++] = input[i]; }
  t += c; while (c < 128) b[c++] = 0; compress(true);
  const out = new Uint8Array(outlen);
  for (let i = 0; i < outlen; i++) out[i] = h[i >> 2] >> (8 * (i & 3));
  return out;
}

// SS58 (single-byte prefix, 32-byte public key): base58(prefix ++ key ++ blake2b-512("SS58PRE" ++ prefix ++ key)[0..2]).
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function ss58Encode(pubkeyHex, prefix = 42) {
  const key = hexBytes(pubkeyHex);
  if (key.length !== 32 || prefix > 63) throw new Error("ss58Encode: 32-byte key and prefix <= 63 only");
  const body = new Uint8Array(1 + 32); body[0] = prefix; body.set(key, 1);
  const pre = new TextEncoder().encode("SS58PRE");
  const msg = new Uint8Array(pre.length + body.length); msg.set(pre); msg.set(body, pre.length);
  const sum = blake2b(msg, 64);
  const full = new Uint8Array(35); full.set(body); full[33] = sum[0]; full[34] = sum[1];
  let n = 0n; for (const x of full) n = (n << 8n) | BigInt(x);
  let s = ""; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const x of full) { if (x === 0) s = "1" + s; else break; }
  return s;
}
export function ss58Decode(addr) {
  let n = 0n; for (const ch of addr) { const i = B58.indexOf(ch); if (i < 0) throw new Error("ss58Decode: bad character"); n = n * 58n + BigInt(i); }
  let h = n.toString(16); if (h.length % 2) h = "0" + h;
  let lead = 0; for (const ch of addr) { if (ch === "1") lead++; else break; }
  h = "00".repeat(lead) + h;
  if (h.length !== 70) throw new Error("ss58Decode: not a 32-byte single-prefix address");
  return { prefix: parseInt(h.slice(0, 2), 16), pubkey: "0x" + h.slice(2, 66) };
}
