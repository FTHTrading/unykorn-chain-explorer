import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keysView, keyValidAt, receiptKeyVerdict, buildKeysResponse } from "../src/keys.js";
import worker from "../src/worker.js";

const fileText = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

const OLD = "g402-key-abd1d4075c8eeded";
const NEW = "g402-key-2222222222222222";
const railKeys = () => [
  { keyId: OLD, alg: "ed25519", issuer: "genesis402-rail", role: "receipt-signer", publicKeyPem: "PEM", publicKeyHex: "aa", valid_from: "2026-09-30T02:31:29.140Z", valid_to: "2026-11-15T00:00:00.000Z", status: "revoked", enrolled_seq: 1, revoked_seq: 3, revoked_effective: "2026-11-15T00:00:00.000Z", createdAt: "2026-09-30T02:31:29.140Z" },
  { keyId: NEW, alg: "ed25519", issuer: "genesis402-rail", role: "receipt-signer", publicKeyPem: "PEM", publicKeyHex: "bb", valid_from: "2026-11-01T00:00:00.000Z", valid_to: null, status: "active", enrolled_seq: 2, revoked_seq: null, revoked_effective: null, createdAt: "2026-11-01T00:00:00.000Z" },
];
const railEvents = () => [
  { seq: 1, kind: "bootstrap", role: "receipt-signer", key_id: OLD, at: "2026-09-30T02:31:29.140Z" },
  { seq: 2, kind: "enroll", role: "receipt-signer", key_id: NEW, at: "2026-11-01T00:00:00.000Z" },
  { seq: 3, kind: "revoke", role: "receipt-signer", key_id: OLD, at: "2026-11-01T00:00:01.000Z", effective: "2026-11-15T00:00:00.000Z" },
];
const leafRows = () => [
  { stream: "uny:keys", seq: 1, ref_type: "key-event", ref_id: "1", idx: 0, leaf: "l1" },
  { stream: "uny:keys", seq: 1, ref_type: "key-event", ref_id: "2", idx: 1, leaf: "l2" },
  { stream: "uny:keys", seq: 2, ref_type: "key-event", ref_id: "3", idx: 0, leaf: "l3" },
];
const anchorRows = () => [
  { stream: "uny:keys", seq: 1, block: 210, tx: "0xaaa", at: "2026-11-01T00:15:00.000Z" },
  { stream: "uny:keys", seq: 2, block: 260, tx: "0xbbb", at: "2026-11-01T00:30:00.000Z" },
];

test("keysView joins a key to its enrollment leaf and revocation", () => {
  const v = keysView(railKeys(), railEvents(), leafRows(), anchorRows());
  assert.equal(v.length, 2);
  assert.equal(v[0].keyId, OLD);
  assert.deepEqual(v[0].enrolled_leaf, { stream: "uny:keys", seq: 1, block: 210, tx: "0xaaa", at: "2026-11-01T00:15:00.000Z" });
  assert.equal(v[0].revoked.effective, "2026-11-15T00:00:00.000Z");
  assert.equal(v[0].revoked.leaf.seq, 2);
  assert.equal(v[0].revoked.leaf.block, 260);
  assert.equal(v[1].enrolled_leaf.seq, 1);
  assert.equal(v[1].revoked, null);
  assert.deepEqual(Object.keys(v[0]).sort(), ["createdAt", "enrolled_leaf", "enrolled_seq", "keyId", "revoked", "role", "status", "valid_from", "valid_to"]);
});

test("a key whose event is not yet on the chain shows enrolled_leaf null", () => {
  const v = keysView(railKeys(), railEvents(), leafRows().slice(0, 1), anchorRows());
  assert.ok(v[0].enrolled_leaf);
  assert.equal(v[1].enrolled_leaf, null);
  assert.equal(v[0].revoked.effective, "2026-11-15T00:00:00.000Z");
  assert.equal(v[0].revoked.leaf, null);
  // a leaf row whose batch row is missing is also not shown as written
  const w = keysView(railKeys(), railEvents(), leafRows(), []);
  assert.equal(w[0].enrolled_leaf, null);
});

test("keysView falls back to the events when the key entry lacks its sequence numbers", () => {
  const keys = railKeys().map((k) => ({ ...k, enrolled_seq: undefined, revoked_seq: undefined, revoked_effective: undefined }));
  const v = keysView(keys, railEvents(), leafRows(), anchorRows());
  assert.equal(v[0].enrolled_seq, 1);
  assert.equal(v[0].enrolled_leaf.seq, 1);
  assert.equal(v[0].revoked.effective, "2026-11-15T00:00:00.000Z");
  assert.equal(v[1].revoked, null);
});

test("keysView ignores leaves of other streams", () => {
  const rows = leafRows().map((r) => ({ ...r, stream: "uny:rail" }));
  const v = keysView(railKeys(), railEvents(), rows, anchorRows());
  assert.equal(v[0].enrolled_leaf, null);
});

const K = { keyId: OLD, valid_from: "2026-09-30T00:00:00.000Z", valid_to: "2026-11-15T00:00:00.000Z", revoked_effective: null, status: "retired" };

test("keyValidAt: inside the window is valid", () => {
  assert.equal(keyValidAt(K, "2026-10-10T13:36:01.009Z"), "valid");
  assert.equal(keyValidAt(K, "2026-09-30T00:00:00.000Z"), "valid", "valid_from is inclusive");
});

test("keyValidAt: exactly at valid_to is invalid, before valid_from is invalid", () => {
  assert.equal(keyValidAt(K, "2026-11-15T00:00:00.000Z"), "invalid");
  assert.equal(keyValidAt(K, "2026-11-15T00:00:00.001Z"), "invalid");
  assert.equal(keyValidAt(K, "2026-09-29T23:59:59.999Z"), "invalid");
});

test("keyValidAt: a revocation effective before T is invalid, after T is valid", () => {
  const revoked = { ...K, valid_to: null, revoked_effective: "2026-10-01T00:00:00.000Z" };
  assert.equal(keyValidAt(revoked, "2026-10-02T00:00:00.000Z"), "invalid");
  assert.equal(keyValidAt(revoked, "2026-10-01T00:00:00.000Z"), "invalid", "effective == T counts as revoked");
  assert.equal(keyValidAt(revoked, "2026-09-30T12:00:00.000Z"), "valid");
});

test("keyValidAt: no anchor time means pending, and a missing key is unknown", () => {
  assert.equal(keyValidAt(K, null), "pending");
  assert.equal(keyValidAt(K, undefined), "pending");
  assert.equal(keyValidAt(K, "not a date"), "pending");
  assert.equal(keyValidAt(null, "2026-10-10T00:00:00.000Z"), "unknown");
});

test("keyValidAt: an open-ended window (no valid_to) stays valid; an unreadable bound fails closed", () => {
  assert.equal(keyValidAt({ ...K, valid_to: null }, "2030-01-01T00:00:00.000Z"), "valid");
  assert.equal(keyValidAt({ ...K, valid_to: "garbage" }, "2026-10-10T00:00:00.000Z"), "invalid");
  assert.equal(keyValidAt({ ...K, revoked_effective: "garbage" }, "2026-10-10T00:00:00.000Z"), "invalid");
});

const rec = (stream, at) => ({ chain: stream.startsWith("uny:") ? "UnyKorn Chain" : "Record chain", anchor: { stream, at } });

test("receipt under a retired key inside its window is valid at the time; after valid_to it is not", () => {
  const keys = [{ ...K, status: "retired" }];
  const inside = receiptKeyVerdict({ keyId: OLD, keys, records: [rec("rail", "2026-10-11T00:00:00.000Z"), rec("uny:rail", "2026-10-10T13:36:01.009Z")] });
  assert.equal(inside.state, "valid");
  assert.equal(inside.at, "2026-10-10T13:36:01.009Z", "uny:rail batch time wins over rail");
  assert.equal(inside.line, `Signed by ${OLD}, valid at the time (retired)`);
  const after = receiptKeyVerdict({ keyId: OLD, keys, records: [rec("uny:rail", "2026-11-15T00:00:00.000Z")] });
  assert.equal(after.state, "invalid");
  assert.doesNotMatch(after.line, /^Signed by .*, valid at the time/);
  assert.match(after.line, /not valid at the time/);
});

test("receipt verdict falls back to the rail batch time, and says pending anchor with no batch", () => {
  const keys = [{ ...K, status: "active" }];
  const viaRail = receiptKeyVerdict({ keyId: OLD, keys, records: [rec("rail", "2026-10-10T13:36:01.009Z")] });
  assert.equal(viaRail.state, "valid");
  const none = receiptKeyVerdict({ keyId: OLD, keys, records: [] });
  assert.equal(none.state, "pending");
  assert.match(none.line, /pending anchor/i);
  assert.doesNotMatch(none.line, /verified/i);
});

test("receipt verdict: key missing from the published list is unknown; no key id is unsigned", () => {
  const u = receiptKeyVerdict({ keyId: "g402-key-nope", keys: [K], records: [rec("uny:rail", "2026-10-10T00:00:00.000Z")] });
  assert.equal(u.state, "unknown");
  assert.match(u.line, /not in the published key list/);
  const n = receiptKeyVerdict({ keyId: null, keys: [K], records: [rec("uny:rail", "2026-10-10T00:00:00.000Z")] });
  assert.equal(n.state, "unsigned");
});

// ---------- /api/keys ----------
const okJson = (body) => ({ ok: true, status: 200, json: async () => body });
function railFetch({ keys = railKeys(), events = railEvents(), wellKnownOnly = false } = {}) {
  const calls = [];
  const fn = async (u) => {
    const s = String(u);
    calls.push(s);
    if (s.endsWith("/prove/keys")) { if (wellKnownOnly) return { ok: false, status: 404, json: async () => ({}) }; return okJson(keys); }
    if (s.endsWith("/.well-known/g402-keys.json")) return okJson(keys);
    if (s.includes("/prove/keys/events")) return okJson({ from: 0, limit: 500, total: events.length, events });
    throw new Error("unexpected url " + s);
  };
  fn.calls = calls;
  return fn;
}
const downFetch = async () => { throw new Error("rail down"); };

function fakeDb({ leaves = leafRows(), anchors = anchorRows() } = {}) {
  return {
    prepare(sql) {
      const rows = /FROM anchor_leaves/.test(sql) && /uny:keys/.test(sql) ? leaves : /FROM anchors/.test(sql) ? anchors : [];
      return { bind() { return this; }, all: async () => ({ results: rows }), first: async () => null };
    },
  };
}

test("buildKeysResponse answers 503 keys_unavailable when the rail is down, never an empty list", async () => {
  const r = await buildKeysResponse({ db: fakeDb(), fetchFn: downFetch });
  assert.equal(r.status, 503);
  assert.deepEqual(r.body, { error: "keys_unavailable" });
  const empty = await buildKeysResponse({ db: fakeDb(), fetchFn: railFetch({ keys: [] }) });
  assert.equal(empty.status, 503, "an empty list is not an answer");
});

test("buildKeysResponse falls back to the well-known path and joins the chain records", async () => {
  const f = railFetch({ wellKnownOnly: true });
  const r = await buildKeysResponse({ db: fakeDb(), fetchFn: f, now: () => "2026-11-02T00:00:00.000Z" });
  assert.equal(r.status, 200);
  assert.equal(r.body.source, "twin.unykorn.org/prove/keys");
  assert.equal(r.body.generated_at, "2026-11-02T00:00:00.000Z");
  assert.equal(r.body.keys.length, 2);
  assert.equal(r.body.keys[0].enrolled_leaf.block, 210);
  assert.ok(f.calls.some((c) => c.endsWith("/.well-known/g402-keys.json")));
});

test("buildKeysResponse still answers when only the events endpoint is missing", async () => {
  const base = railFetch();
  const f = async (u) => { if (String(u).includes("/events")) throw new Error("no events"); return base(u); };
  const r = await buildKeysResponse({ db: fakeDb(), fetchFn: f });
  assert.equal(r.status, 200);
  assert.equal(r.body.keys[0].enrolled_leaf.seq, 1, "the key entries carry their own sequence numbers");
});

// ---------- the Worker routes ----------
function withEdge(fetchFn, run) {
  const realFetch = globalThis.fetch, realCaches = globalThis.caches;
  const puts = [];
  globalThis.fetch = fetchFn;
  globalThis.caches = { default: { match: async () => undefined, put: async (k) => { puts.push(k); } } };
  const ctx = { waitUntil: (p) => p };
  return Promise.resolve(run(ctx, puts)).finally(() => { globalThis.fetch = realFetch; globalThis.caches = realCaches; });
}

test("GET /api/keys: 503 when the rail is down (not cached), 200 with the keys view otherwise (cached 60 s)", async () => {
  await withEdge(downFetch, async (ctx, puts) => {
    const res = await worker.fetch(new Request("https://proof.unykorn.org/api/keys"), { DB: fakeDb() }, ctx);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: "keys_unavailable" });
    assert.equal(puts.length, 0);
  });
  await withEdge(railFetch(), async (ctx, puts) => {
    const res = await worker.fetch(new Request("https://proof.unykorn.org/api/keys"), { DB: fakeDb() }, ctx);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("cache-control"), /max-age=60/);
    const body = await res.json();
    assert.equal(body.keys.length, 2);
    assert.equal(puts.length, 1);
  });
});

test("GET /api/verify: a signed receipt with no batch yet is pending anchor, never verified", async () => {
  const receipt = { receipt: { receipt_id: "g402-aaaaaaaaaaaaaaaa", at: "2026-10-10T05:17:58.984Z", signed: true, signature_key_id: OLD } };
  const rail = railFetch();
  const f = async (u) => (String(u).includes("/receipts/g402-aaaaaaaaaaaaaaaa") ? okJson(receipt) : rail(u));
  await withEdge(f, async (ctx) => {
    const res = await worker.fetch(new Request("https://proof.unykorn.org/api/verify?ref=g402-aaaaaaaaaaaaaaaa"), { DB: fakeDb({ leaves: [], anchors: [] }) }, ctx);
    const body = await res.json();
    assert.equal(body.found, false);
    assert.equal(body.pending_anchor, true);
    assert.equal(body.signing_key.state, "pending");
    assert.match(body.signing_key.line, /pending anchor/i);
    assert.doesNotMatch(JSON.stringify(body), /verified/i);
  });
});

// ---------- served text ----------
// Built from fragments so this file never contains the words it scans for.
const FORBIDDEN = [["H", "SM"], ["M", "PC"], ["thresh", "old"], ["tamper", "-proof"], ["im", "mutable"], ["anch", "ored"], ["decentral", "ized"], ["censorship", "-resistant"]].map((p) => p.join(""));

test("served page text, the page script and the key module carry none of the forbidden words", () => {
  for (const rel of ["../public/index.html", "../public/app.js", "../src/keys.js", "./keys.test.mjs"]) {
    const text = fileText(rel);
    for (const w of FORBIDDEN) assert.doesNotMatch(text, new RegExp("(^|[^A-Za-z])" + w + "([^A-Za-z]|$)", "i"), `${rel} contains a forbidden word`);
  }
});

test("the Keys card carries exactly the approved sentence", () => {
  const html = fileText("../public/index.html");
  const sentence = "Every signing key is published with its validity window; every rotation is a signed event on the same chain as the receipts.";
  assert.ok(html.includes(sentence));
  assert.match(html, /<h2>Keys<\/h2>/);
  assert.equal(html.split(sentence).length - 1, 1);
});
