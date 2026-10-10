import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { shapeRail } from "../src/rail.js";

const PUBLIC = new URL("../public/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

test("rail figures are shaped from the rail's own endpoints", () => {
  const r = shapeRail({
    health: { status: "ok" },
    status: { healthy: true, endpoints: { advertised: 370, payable: 370 }, watching_since: "2026-09-27T11:33:36Z", checked_at: "2026-10-10T12:00:00Z" },
    receipts: { stats: { receipts: 1083, external_receipts: 713, gross_external_usd: "2.79" } },
    mcp: { calls: 41936, version: "0.3.10" },
  });
  assert.equal(r.rail_up, true);
  assert.equal(r.services_live, 370);
  assert.equal(r.paid_calls, 1083);
  assert.equal(r.outside_calls, 713);
  assert.equal(r.mcp_requests, 41936);
  assert.equal("gross_external_usd" in r, false, "no money figures on the public site");
});

test("missing or failed endpoints show as unknown, never zero", () => {
  const r = shapeRail({ health: null, status: null, receipts: null, mcp: null });
  assert.equal(r.rail_up, false);
  assert.equal(r.paid_calls, null);
  assert.equal(r.services_live, null);
});

// Claims gate: wording that must not appear on any public page (FORGE claims, ADR-0002/0003, brand rules).
const FORBIDDEN = [
  /\bdecentrali[sz]ed\b/i, /\btrustless\b/i, /\bimmutable\b/i, /tamper[- ]?proof/i, /\bguarantee[ds]?\b/i,
  /\brisk[- ]free\b/i, /\bAPY\b/, /\bAPR\b/, /\byield\b/i, /\binsured\b/i, /\bFDIC\b/, /\bSIPC\b/, /SEC[- ]approved/i,
  /\blicensed\b/i, /\bcustodian\b/i, /\bBitGo\b/i, /UNYKORN 7777/i, /\bTROPTIONS\b/i, /2549008J7LUHSQ73SI26/, /\bUBEC\b/,
  /invest(ing)? now/i, /\bpre-?sale\b/i, /token sale/i, /\bairdrop\b/i, /(investment|guaranteed|expected) returns?/i,
  /\bprofits?\b/i, /\bStage [012]\b/, /\bthe first\b/i, /\bfirst[- ]ever\b/i, /\bpermissionless\b/i, /\bUnicorn\b/,
];

test("no forbidden claims on any public page or script", () => {
  const files = readdirSync(PUBLIC).filter((f) => /\.(html|js)$/.test(f));
  assert.ok(files.includes("site.html") && files.includes("index.html"));
  const hits = [];
  for (const f of files) {
    const text = readFileSync(join(PUBLIC, f), "utf8");
    for (const re of FORBIDDEN) { const m = text.match(re); if (m) hits.push(`${f}: "${m[0]}"`); }
  }
  assert.deepEqual(hits, []);
});

test("investor site carries the not-an-offer statement and the company name", () => {
  const html = readFileSync(join(PUBLIC, "site.html"), "utf8");
  assert.match(html, /not an offer to sell, or a solicitation of an offer to buy, any security or token/);
  assert.match(html, /UnyKorn LLC, Wyoming/);
  assert.match(html, /mark\.svg/);
  assert.doesNotMatch(html, /https?:\/\/fonts\.googleapis/);
});
