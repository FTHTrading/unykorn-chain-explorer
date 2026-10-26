import { test } from "node:test";
import assert from "node:assert/strict";
import { laneSummary, itemView, homeLine, storageKeyFor, ITEM_RE } from "../src/lanes.js";
import { STREAM_LABEL, PUBLIC_VERIFY_STREAMS } from "../src/queries.js";

const H = (c) => "0x" + c.repeat(64).slice(0, 64); // always 32 bytes of hex

// In-memory D1 stand-in. It answers only the exact statements src/lanes.js is allowed to issue; an unknown
// statement throws, so the tests also catch SQL drift. Binds are positional, as in D1.
function fakeDb(data) {
  const calls = [];
  const rows = (name) => data[name] || [];
  const laneItems = (lane) => new Set(rows("lane_items").filter((i) => i.lane === lane).map((i) => i.item));
  function run(sql, args) {
    const t = sql.replace(/\s+/g, " ").trim();
    if (/FROM anchors WHERE stream = \? ORDER BY seq DESC/.test(t)) {
      return rows("anchors").filter((a) => a.stream === args[0]).sort((a, b) => b.seq - a.seq).slice(0, 5).map(({ seq, count, root, block, tx, at }) => ({ seq, count, root, block, tx, at }));
    }
    if (/FROM anchors WHERE stream = \?/.test(t)) {
      const m = rows("anchors").filter((a) => a.stream === args[0]);
      return [{ n: m.length, fp: m.reduce((s, a) => s + a.count, 0) }];
    }
    if (/FROM lane_items WHERE lane = \? AND active = 1 GROUP BY kind/.test(t)) {
      const m = new Map();
      for (const i of rows("lane_items")) if (i.lane === args[0] && i.active === 1) m.set(i.kind, (m.get(i.kind) || 0) + 1);
      return [...m].map(([kind, n]) => ({ kind, n }));
    }
    if (/FROM agreements a JOIN lane_items i ON i.item = a.item WHERE i.lane = \? GROUP BY a.status/.test(t)) {
      const lane = laneItems(args[0]);
      const m = new Map();
      for (const a of rows("agreements")) if (lane.has(a.item)) m.set(a.status, (m.get(a.status) || 0) + 1);
      return [...m].map(([status, n]) => ({ status, n }));
    }
    if (/sum\(a\.consents\)/.test(t)) {
      const lane = laneItems(args[0]);
      return [{ n: rows("agreements").filter((a) => lane.has(a.item)).reduce((s, a) => s + a.consents, 0) }];
    }
    if (/FROM lane_events e JOIN lane_items i ON i.item = e.item WHERE i.lane = \? AND e.kind = 'sale'/.test(t)) {
      const lane = laneItems(args[0]);
      return [{ n: rows("lane_events").filter((e) => e.kind === "sale" && lane.has(e.item)).length }];
    }
    if (/FROM lane_items WHERE lane = \? ORDER BY block DESC/.test(t)) {
      return rows("lane_items").filter((i) => i.lane === args[0]).sort((a, b) => b.block - a.block).slice(0, 10).map(({ item, kind, block, tx }) => ({ item, kind, block, tx }));
    }
    if (/FROM lane_items WHERE item = \?/.test(t)) return rows("lane_items").filter((i) => i.item === args[0]);
    if (/FROM agreements WHERE item = \?/.test(t)) return rows("agreements").filter((a) => a.item === args[0]);
    if (/FROM lane_events WHERE item = \? ORDER BY id/.test(t)) return rows("lane_events").filter((e) => e.item === args[0]);
    throw new Error("unexpected SQL: " + t);
  }
  return {
    calls,
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...a) { args = a; return stmt; },
        async first() { calls.push({ sql, args }); return run(sql, args)[0] ?? null; },
        async all() { calls.push({ sql, args }); return { results: run(sql, args) }; },
      };
      return stmt;
    },
  };
}

const T1 = H("a1"), T2 = H("a2"), T3 = H("a3"), A1 = H("b1"), A2 = H("b2"), A3 = H("b3");
const item = (id, kind, block, over = {}) => ({ item: id, lane: "legal-x", kind, owner: "5Fowner", content_hash: H("c" + kind), metadata_hash: H("d" + kind), parent: null, block, tx: H("e" + (block % 10)), active: 1, at: "2026-11-01T00:00:00Z", ...over });
const agr = (id, status, over = {}) => ({ item: id, template: T1, status, parties: 2, consents: 2, jurisdiction: "USWY", block: 50, tx: H("f1"), at: "2026-11-02T00:00:00Z", ...over });
const seeded = () => ({
  lane_items: [item(T1, 1, 10), item(T2, 1, 12), item(T3, 1, 8, { active: 0 }), item(A1, 2, 20, { parent: T1 }), item(A2, 2, 22, { parent: T1 }), item(A3, 2, 25, { parent: T2 }), item(H("99"), 1, 30, { lane: "other" })],
  agreements: [agr(A1, "executed"), agr(A2, "draft", { consents: 1 }), agr(A3, "executed", { consents: 3, parties: 3 })],
  lane_events: [
    { id: 1, item: A1, kind: "open", detail: "draft opened", block: 20, tx: H("e0"), at: "2026-11-01T01:00:00Z" },
    { id: 2, item: A1, kind: "consent", detail: "party 0 voice", block: 21, tx: H("e1"), at: "2026-11-01T02:00:00Z" },
    { id: 3, item: T1, kind: "sale", detail: "card", block: 40, tx: H("e2"), at: "2026-11-03T00:00:00Z" },
    { id: 4, item: A2, kind: "sale", detail: "fee", block: 41, tx: H("e3"), at: "2026-11-03T01:00:00Z" },
  ],
  anchors: [],
});

test("laneSummary counts by status", async () => {
  const db = fakeDb(seeded());
  const s = await laneSummary({ DB: db }, "legal-x");
  assert.equal(s.lane, "legal-x");
  assert.equal(s.templates, 2); // retired template (active = 0) and other lanes are not counted
  assert.deepEqual(s.agreements, { draft: 1, consented: 0, executed: 2, performed: 0, disputed: 0, closed: 0, revoked: 0, terminated: 0 });
  assert.equal(s.consents, 6);
  assert.equal(s.sales, 2);
  assert.deepEqual(s.newest.map((n) => n.item), [A3, A2, A1, T2, T1, T3]);
  assert.deepEqual(Object.keys(s.newest[0]).sort(), ["block", "item", "kind", "tx"]);
  assert.equal(s.label, "REGISTERED (items)");
  assert.equal(s.home, "Legal-X catalog: 2 templates registered");
  assert.equal(s.anchors, 0);
});

test("laneSummary empty lane returns zeros", async () => {
  const s = await laneSummary({ DB: fakeDb({}) }, "legal-x");
  assert.deepEqual(s, {
    lane: "legal-x", templates: 0,
    agreements: { draft: 0, consented: 0, executed: 0, performed: 0, disputed: 0, closed: 0, revoked: 0, terminated: 0 },
    consents: 0, sales: 0, newest: [], anchors: 0, fingerprints: 0, batches: [], label: "EMPTY", home: null,
  });
});

test("laneSummary uses only bound parameters", async () => {
  const db = fakeDb(seeded());
  await laneSummary({ DB: db }, "legal-x");
  assert.ok(db.calls.length >= 6);
  for (const c of db.calls) { assert.doesNotMatch(c.sql, /legal-x/); assert.ok(c.args.length >= 1); }
  assert.ok(db.calls.some((c) => c.args[0] === "uny:legal-x"));
});

test("laneSummary before items exist reports anchored fingerprints", async () => {
  const data = { anchors: [
    { stream: "uny:legal-x", seq: 1, root: H("11"), prev_root: H("00"), count: 4, first_ref: 1, last_ref: 4, tx: H("12"), block: 900, chain_id: 1, contract: "", at: "2026-10-30T00:00:00Z" },
    { stream: "uny:legal-x", seq: 2, root: H("21"), prev_root: H("11"), count: 5, first_ref: 5, last_ref: 9, tx: H("22"), block: 950, chain_id: 1, contract: "", at: "2026-10-31T00:00:00Z" },
    { stream: "uny:rail", seq: 1, root: H("31"), prev_root: H("00"), count: 99, first_ref: 1, last_ref: 99, tx: H("32"), block: 1, chain_id: 1, contract: "", at: "2026-10-31T00:00:00Z" },
  ] };
  const s = await laneSummary({ DB: fakeDb(data) }, "legal-x");
  assert.equal(s.templates, 0);
  assert.equal(s.anchors, 2);
  assert.equal(s.fingerprints, 9);
  assert.equal(s.label, "ANCHORED (fingerprints)");
  assert.deepEqual(s.batches.map((b) => [b.seq, b.count, b.block]), [[2, 5, 950], [1, 4, 900]]);
  assert.equal(homeLine(s), "Legal-X catalog: 9 fingerprints anchored");
  assert.equal(s.home, homeLine(s));
});

test("itemView returns agreement and events", async () => {
  const v = await itemView({ DB: fakeDb(seeded()) }, A1);
  assert.equal(v.item, A1);
  assert.equal(v.lane, "legal-x");
  assert.equal(v.kind, 2);
  assert.equal(v.parent, T1);
  for (const k of ["owner", "content_hash", "metadata_hash", "block", "tx"]) assert.ok(k in v, k);
  assert.equal(v.agreement.status, "executed");
  assert.equal(v.agreement.template, T1);
  assert.equal(v.agreement.jurisdiction, "USWY");
  assert.deepEqual(v.events.map((e) => e.kind), ["open", "consent"]);
  assert.equal(v.verify.rpc, "https://rpc.unykorn.org/uny-beta");
  assert.match(v.verify.storage_key, /^0x[0-9a-f]{160}$/);
  const t = await itemView({ DB: fakeDb(seeded()) }, T1);
  assert.equal(t.agreement, null); // a template has no agreement record
  assert.deepEqual(t.events.map((e) => e.kind), ["sale"]);
});

test("itemView unknown item is null", async () => {
  assert.equal(await itemView({ DB: fakeDb(seeded()) }, H("77")), null);
});

test("itemView refuses anything but a 32-byte lowercase hex id before touching D1", async () => {
  const db = fakeDb(seeded());
  for (const bad of ["", "0x1", A1.toUpperCase(), A1.slice(2), A1 + "00", "0x" + "g".repeat(64), "x' OR 1=1 --", null, undefined]) {
    assert.equal(await itemView({ DB: db }, bad), null, String(bad));
  }
  assert.equal(db.calls.length, 0);
  assert.ok(ITEM_RE.test(A1));
});

test("itemView storage key is deterministic", async () => {
  const id = "0x" + "01".repeat(32);
  // twox128("Registry") ++ twox128("Items") ++ blake2_128(item) ++ item, computed once with
  // @polkadot/util-crypto 13.5.6 (xxhashAsU8a(name, 128), blake2AsU8a(item, 128)) outside this repo.
  const want = "0x8a493ef65ff3987a1fbc9979200ad1af778864718b26621b3bb0d5f62124f657c035f853fcd0f0589e30c9e2dc1a0f570101010101010101010101010101010101010101010101010101010101010101";
  assert.equal(storageKeyFor(id), want);
  assert.equal(storageKeyFor(id), want);
  const data = { lane_items: [item(id, 1, 5)] };
  assert.equal((await itemView({ DB: fakeDb(data) }, id)).verify.storage_key, want);
});

test("stream label and verify list include uny:legal-x", () => {
  assert.equal(STREAM_LABEL["uny:legal-x"], "Legal-X catalog (template fingerprints)");
  assert.ok(PUBLIC_VERIFY_STREAMS.includes("uny:legal-x"));
});

test("home line says fingerprints when no items", () => {
  assert.equal(homeLine({ templates: 0, anchors: 3, fingerprints: 12 }), "Legal-X catalog: 12 fingerprints anchored");
  assert.equal(homeLine({ templates: 5, anchors: 3, fingerprints: 12 }), "Legal-X catalog: 5 templates registered");
  assert.equal(homeLine({ templates: 1, anchors: 0, fingerprints: 0 }), "Legal-X catalog: 1 template registered");
  assert.equal(homeLine({ templates: 0, anchors: 0, fingerprints: 0 }), null);
  assert.equal(homeLine(null), null);
});

// Routing through the Worker itself (no network: D1 and ASSETS are stubs).
import worker from "../src/worker.js";
const call = async (path, data = seeded()) => {
  const assets = [];
  const env = { DB: fakeDb(data), ASSETS: { fetch: async (req) => { assets.push(new URL(req.url).pathname); return new Response("<html>shell</html>", { headers: { "content-type": "text/html" } }); } } };
  const res = await worker.fetch(new Request("https://chain.unykorn.ai" + path), env, { waitUntil() {} });
  return { res, assets, db: env.DB };
};

test("worker serves /api/lane/<name> and /api/item/<hex> as JSON", async () => {
  const lane = await call("/api/lane/legal-x");
  assert.equal(lane.res.status, 200);
  assert.equal((await lane.res.json()).templates, 2);
  const it = await call("/api/item/" + A1);
  assert.equal(it.res.status, 200);
  assert.equal((await it.res.json()).agreement.status, "executed");
});

test("worker answers 404 for an unknown item and never queries D1 for a malformed id or lane name", async () => {
  assert.equal((await call("/api/item/" + H("77"))).res.status, 404);
  for (const p of ["/api/item/nothex", "/api/item/" + A1.toUpperCase(), "/api/lane/Bad_Name", "/api/lane/" + "a".repeat(40), "/item/nothex", "/lane/Bad_Name"]) {
    const r = await call(p);
    assert.equal(r.res.status, 404, p);
    assert.equal(r.db.calls.length, 0, p);
    assert.equal(r.assets.length, 0, p);
  }
});

test("worker serves the static shells for /lane/<name> and /item/<hex>", async () => {
  const lane = await call("/lane/legal-x");
  assert.equal(lane.res.status, 200);
  assert.deepEqual(lane.assets, ["/lane"]);
  const it = await call("/item/" + A1);
  assert.equal(it.res.status, 200);
  assert.deepEqual(it.assets, ["/item"]);
  assert.equal(it.db.calls.length, 0); // the shell itself reads nothing; the page script calls the API
});
