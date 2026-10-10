import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeSvg, OWN, EXTERNAL, textWidth } from "../src/badges.js";

test("badge is a well-formed SVG with escaped text", () => {
  const s = badgeSvg("a<b", 'x&"y');
  assert.match(s, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.ok(!s.includes("a<b") && s.includes("a&lt;b") && s.includes("x&amp;&quot;y"));
  assert.ok(s.endsWith("</svg>"));
});

test("wider text makes a wider badge", () => {
  const w = (s) => Number(s.match(/width="(\d+)"/)[1]);
  assert.ok(w(badgeSvg("paid calls", "1,083")) < w(badgeSvg("paid calls settled on Base", "1,083,000")));
  assert.ok(textWidth("MMM") > textWidth("iii"));
});

test("own badges read live figures and degrade to n/a", () => {
  const s = { rail: { services_live: 370, paid_calls: 1083, outside_calls: 713, mcp_requests: 42746, monitored_since: "2026-09-27T11:33:36Z" }, agents_on_base: 22, chain: { ok: true, height: 9467 }, uny: { ok: true, finalized: 468 } };
  assert.deepEqual(OWN["paid-calls"](s).slice(0, 2), ["paid calls settled", "1,083"]);
  assert.equal(OWN["unykorn-chain"](s)[1], "finalized 468");
  assert.equal(OWN["monitored"](s)[1], "2026-09-27");
  assert.equal(OWN["paid-calls"]({})[1], "n/a");
  assert.equal(OWN["record-chain"]({ chain: { ok: false } })[1], "check");
});

test("external badges come only from known https sources", () => {
  for (const [k, v] of Object.entries(EXTERNAL)) assert.match(v, /^https:\/\/(img\.shields\.io|glama\.ai)\//, k);
});
