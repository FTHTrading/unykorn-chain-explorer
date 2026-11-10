// "Outside" on the home page. The rail's own "external" count is every payer that is not on its operator-wallet list.
// On 2026-11-10 that was 796 receipts: 707 from four catalog-crawler wallets, 3 from our own desk-agent wallets paying
// their own endpoints (2026-10-11), 86 from 28 other wallets. The tile shows the 86, and names the rest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitOutside, fetchOutsideSplit, shapeRail, OWN_AGENT_PAYERS } from "../src/rail.js";
import { isCrawler, classOf } from "../src/live.js";
import { callsTile } from "../public/home.js";

const AT = "2026-11-10T18:25:02.834Z";
let nextId = 0;
const row = (payer) => ({ receipt_id: "g402-test-" + nextId++, payer, payer_class: "external", amount_usd: 0.001 });
// The mix read from the public feed on 2026-11-10 (payer as the feed prints it, receipts).
const MIX = [["0xec2a…d034", 568], ["0x6A0B…4518", 112], ["0xc9c7…1670", 26], ["0xc4B8…6294", 1], ["0xB98D…b172", 1], ["0x1D58…f8Ab", 1], ["0x7706…4121", 12], ["0xA1d1…1978", 9], ["0x4C29…9494", 1], ["92xynu…1fDD", 1], ["0xother…0001", 64]];
const FEED = MIX.flatMap(([p, n]) => Array.from({ length: n }, () => row(p)));

test("the fourth crawler wallet is matched by its real suffix (9494)", () => {
  assert.equal(isCrawler("0x4C29…9494"), true);
  assert.equal(classOf("external", "0x4C29…9494"), "automated");
});

test("outside receipts split into crawlers, our own agent wallets and everyone else; the parts sum to the total", () => {
  assert.equal(FEED.length, 796);
  const s = splitOutside(FEED);
  assert.deepEqual(s, { total: 796, automated: 707, own_agents: 3, other: 86 });
  assert.equal(s.automated + s.own_agents + s.other, s.total);
  assert.equal(OWN_AGENT_PAYERS.length, 3);
  assert.deepEqual(splitOutside([]), { total: 0, automated: 0, own_agents: 0, other: 0 });
  assert.deepEqual(splitOutside([row(null), row(undefined), {}]), { total: 3, automated: 0, own_agents: 0, other: 3 });
});

function feedServer(rows, { failAt = -1, lieTotal = null } = {}) {
  const calls = [];
  const fetchFn = async (url) => {
    const u = new URL(url); calls.push(u.pathname + u.search);
    const limit = Number(u.searchParams.get("limit")), offset = Number(u.searchParams.get("offset") || 0);
    if (calls.length - 1 === failAt) return new Response("busy", { status: 503 });
    return new Response(JSON.stringify({ receipts: rows.slice(offset, offset + limit), page: { total: lieTotal ?? rows.length, limit, offset, class: "external" } }), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { fetchFn, calls };
}

test("the split pages the rail's public feed (class=external) until every receipt is read", async () => {
  const { fetchFn, calls } = feedServer(FEED);
  const s = await fetchOutsideSplit(fetchFn, { pageSize: 500, maxPages: 10 });
  assert.deepEqual(s, { total: 796, automated: 707, own_agents: 3, other: 86 });
  assert.equal(calls.length, 2);
  for (const c of calls) { assert.match(c, /^\/receipts\?/); assert.match(c, /class=external/); assert.match(c, /format=json/); }
});

test("an incomplete read gives no split at all (never a partial number)", async () => {
  assert.equal(await fetchOutsideSplit(feedServer(FEED, { failAt: 1 }).fetchFn, { pageSize: 500, maxPages: 10 }), null, "a page failed");
  assert.equal(await fetchOutsideSplit(feedServer(FEED).fetchFn, { pageSize: 100, maxPages: 3 }), null, "page cap reached before the end");
  assert.equal(await fetchOutsideSplit(feedServer(FEED, { lieTotal: 900 }).fetchFn, { pageSize: 500, maxPages: 10 }), null, "rows read do not match the stated total");
  assert.equal(await fetchOutsideSplit(async () => { throw new Error("down"); }), null);
});

test("rail figures carry the split only when it is complete", () => {
  const base = { health: { status: "ok" }, status: { healthy: true, endpoints: { payable: 380, advertised: 380 }, checked_at: AT }, receipts: { stats: { receipts: 1453, external_receipts: 796 } }, mcp: null };
  const withSplit = shapeRail({ ...base, split: { total: 796, automated: 707, own_agents: 3, other: 86 } });
  assert.equal(withSplit.outside_calls, 796);
  assert.equal(withSplit.outside_automated_calls, 707);
  assert.equal(withSplit.outside_own_agent_calls, 3);
  assert.equal(withSplit.outside_other_calls, 86);
  assert.equal(withSplit.outside_automated_calls + withSplit.outside_own_agent_calls + withSplit.outside_other_calls, withSplit.outside_calls);
  const none = shapeRail({ ...base, split: null });
  assert.equal(none.outside_calls, 796);
  assert.equal(none.outside_other_calls, null);
  assert.equal(none.outside_automated_calls, null);
  // A split read a moment later than the stats: the split's own total is used so the three parts still close.
  const later = shapeRail({ ...base, split: { total: 797, automated: 707, own_agents: 3, other: 87 } });
  assert.equal(later.outside_calls, 797);
  assert.equal(later.outside_automated_calls + later.outside_own_agent_calls + later.outside_other_calls, later.outside_calls);
});

test("home tile: outside wallets first, crawlers and our own calls named separately", () => {
  const t = callsTile({ rail: { paid_calls: 1453, outside_calls: 796, outside_other_calls: 86, outside_automated_calls: 707, outside_own_agent_calls: 3, checked_at: AT } });
  assert.equal(t.value, "86");
  assert.match(t.sub, /from outside wallets/);
  assert.match(t.sub, /707 more from automated catalog crawlers/);
  assert.match(t.sub, /1,453 in all, including our own test calls/);
  assert.match(t.sub, /as of 2026-11-10 18:25 UTC/);
});

test("home tile without a split: the rail's figure, with what it includes said plainly", () => {
  const t = callsTile({ rail: { paid_calls: 1453, outside_calls: 796, outside_other_calls: null, outside_automated_calls: null, checked_at: AT } });
  assert.equal(t.value, "796");
  assert.match(t.sub, /outside, automated catalog crawlers included/);
  assert.match(t.sub, /all, including our own test calls 1,453/);
});

// Review 2026-11-10 (M-4): a feed that repeats a page must not be counted twice.
test("a feed that ignores the offset (same receipts again) gives no split", async () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({ receipt_id: "g402-" + i, payer: i < 800 ? "0xec2a…d034" : "0xother…0001" }));
  const stuck = async (url) => { const u = new URL(url); const limit = Number(u.searchParams.get("limit")); return new Response(JSON.stringify({ receipts: rows.slice(0, limit), page: { total: 1000, limit, offset: 0, class: "external" } }), { status: 200 }); };
  assert.equal(await fetchOutsideSplit(stuck, { pageSize: 500, maxPages: 10 }), null);
  const honest = feedServer(rows);
  assert.deepEqual(await fetchOutsideSplit(honest.fetchFn, { pageSize: 500, maxPages: 10 }), { total: 1000, automated: 800, own_agents: 0, other: 200 });
});
