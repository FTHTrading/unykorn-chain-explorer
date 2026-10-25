// T8 items 3, 5, 8, 10: the verifier page itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const html = readFileSync(join(PUBLIC, "index.html"), "utf8");

test("the page says what it does, in the briefed words", () => {
  assert.match(html, /Check that a UnyKorn record exists, unchanged, on two chains and on Base\./);
});

test("three one-click samples, each wired to a real record id (no placeholder buttons)", () => {
  const samples = [...html.matchAll(/<button type="button" class="btn ghost" data-sample="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(samples, ["g402-22fd3c6e1963d1e5", "genesis402@c542aab70c877c9d", "desk"]);
  const js = readFileSync(join(PUBLIC, "app.js"), "utf8");
  assert.match(js, /deskSample"\)\.dataset\.sample = "batch:desk:"/, "the desk sample is filled from the latest checkpointed desk batch");
});

test("pipeline diagram: inline SVG with a title, theme colours from tokens, Bitcoin marked as on request", () => {
  const svg = html.slice(html.indexOf("<svg"), html.indexOf("</svg>"));
  assert.ok(svg.includes("<title"), "accessible title");
  assert.doesNotMatch(svg, /#[0-9a-f]{3,6}\b/i, "no fixed colours: both themes come from CSS tokens");
  assert.match(html, /<b>Bitcoin<\/b> <span class="pill st-BUILD">On request<\/span>/);
  assert.equal((html.match(/<span class="pill st-OK">Running<\/span>/g) || []).length, 4);
});

test("high-stakes receipt types are listed first, in the briefed order, linked to the catalog", () => {
  const order = [...html.matchAll(/catalog#([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ["screen-sanctions", "token-brief", "sec-financials", "prove"]);
  assert.ok(html.indexOf('id="types"') < html.indexOf('id="status"'));
});

test("copy: no superlative or exclusivity claims, no approval or licence claims", () => {
  const BAD = [/\bunbeatable\b/i, /\bthe only\b/i, /\bfirst[- ]of[- ]its[- ]kind\b/i, /\bthe first\b/i, /\bbest[- ]in[- ]class\b/i, /\bapproved by\b/i, /\bcertified\b/i, /\blicensed\b/i, /\bcompliant\b/i, /\bcannot be (changed|altered|rewritten)\b/i];
  const hits = [];
  for (const f of readdirSync(PUBLIC).filter((x) => /\.(html|js)$/.test(x))) {
    const t = readFileSync(join(PUBLIC, f), "utf8");
    for (const re of BAD) { const m = t.match(re); if (m) hits.push(f + ': "' + m[0] + '"'); }
  }
  assert.deepEqual(hits, []);
});

test("CSP lets the browser read only the rail and a public Base node", () => {
  const h = readFileSync(join(PUBLIC, "_headers"), "utf8");
  assert.match(h, /connect-src 'self' https:\/\/twin\.unykorn\.org https:\/\/mainnet\.base\.org;/);
  assert.match(h, /script-src 'self';/);
});
