// chain.unykorn.ai home tiles: a failed or missing read is shown as "unavailable" (or the last good value
// labelled "last verified"), never as 0 and never as a bare dash. Paid calls use the two-number form
// (outside / all, including our own test calls) with an "as of" time. 2026-11-10 sites audit, C-1 / C-2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blockTile, callsTile, servicesTile, UNAVAILABLE } from "../public/home.js";

const AT = "2026-11-10T03:53:53.634Z";
const RAIL = { services_live: 380, paid_calls: 1452, outside_calls: 795, checked_at: AT };

test("block tile shows the live head and finality", () => {
  const t = blockTile({ uny: { best: 433123, finalized: 433121 } }, null, AT);
  assert.equal(t.value, "#433,123");
  assert.match(t.sub, /finalized #433,121/);
});

test("block tile: failed read with no earlier value says unavailable", () => {
  for (const live of [null, {}, { uny: null }, { uny: { best: null } }]) {
    const t = blockTile(live, null, AT);
    assert.equal(t.value, UNAVAILABLE);
    assert.notEqual(t.value, "0");
  }
});

test("block tile: failed read keeps the last good value, labelled last verified", () => {
  const t = blockTile(null, { best: 433000, at: "2026-11-10T03:50:00.000Z" }, AT);
  assert.equal(t.value, "#433,000");
  assert.match(t.sub, /last verified 2026-11-10 03:50 UTC/);
});

test("paid calls tile shows outside and all-including-our-own-test-calls, with an as-of time", () => {
  const t = callsTile({ rail: RAIL });
  assert.equal(t.value, "795");
  assert.match(t.sub, /outside/);
  assert.match(t.sub, /all, including our own test calls 1,452/);
  assert.match(t.sub, /as of 2026-11-10 03:53 UTC/);
});

test("paid calls tile: missing figures are unavailable, never zero", () => {
  for (const site of [null, {}, { rail: null }, { rail: { paid_calls: null, outside_calls: null } }]) {
    const t = callsTile(site);
    assert.equal(t.value, UNAVAILABLE);
    assert.doesNotMatch(t.sub, /\b0\b/);
  }
  const half = callsTile({ rail: { outside_calls: 795, paid_calls: null, checked_at: AT } });
  assert.equal(half.value, "795");
  assert.match(half.sub, /all, including our own test calls unavailable/);
});

test("services tile: live count with as-of, unavailable when missing", () => {
  assert.equal(servicesTile({ rail: RAIL }).value, "380");
  assert.match(servicesTile({ rail: RAIL }).sub, /as of 2026-11-10 03:53 UTC/);
  assert.equal(servicesTile({ rail: { services_live: null } }).value, UNAVAILABLE);
  assert.equal(servicesTile(null).value, UNAVAILABLE);
});

test("home page no longer calls every paid call a paid check", () => {
  const html = readFileSync(new URL("../public/site.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /Paid checks settled/);
  assert.doesNotMatch(html, /each with a signed receipt/);
  assert.match(html, /<script type="module" src="\/home\.js"><\/script>/);
});
