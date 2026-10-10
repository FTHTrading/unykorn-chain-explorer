import { test } from "node:test";
import assert from "node:assert/strict";
import { maxVersion, fetchListings, LINKS } from "../src/listings.js";

test("maxVersion picks the highest semantic version", () => {
  assert.equal(maxVersion(["0.2.0", "0.3.10", "0.3.9", "0.10.0"]), "0.10.0");
  assert.equal(maxVersion(["0.3.10", "0.3.9"]), "0.3.10");
  assert.equal(maxVersion([]), null);
});

test("listings are shaped from source APIs; failures show as unknown", async () => {
  const fake = async (url) => {
    const body = url.includes("registry.npmjs.org") ? { version: "0.3.10" }
      : url.includes("last-week") ? { downloads: 356 } : url.includes("last-month") ? { downloads: 1809 }
      : url.includes("modelcontextprotocol") ? { servers: [{ server: { version: "0.2.0" } }, { server: { version: "0.3.10" } }] }
      : url.includes("registry.smithery.ai") ? { qualifiedName: "kevanbtc/genesis402-mcp", remote: true, tools: new Array(22).fill({}) }
      : url.includes("api.github.com") ? { html_url: "https://github.com/x", license: { spdx_id: "MIT" }, pushed_at: "2026-10-07T00:00:00Z" }
      : { market_standing: { our_listed: 365, total_resources: 32265, total_sellers: 2189, measured_at: "x" } };
    return { ok: true, status: 200, json: async () => body };
  };
  const l = await fetchListings(fake);
  assert.equal(l.npm.version, "0.3.10");
  assert.equal(l.npm.downloads_month, 1809);
  assert.equal(l.mcp_registry.latest_version, "0.3.10");
  assert.equal(l.bazaar.our_listed, 365);
  assert.equal(l.smithery.tools, 22);
  assert.equal(l.glama.listed, true);
  assert.equal(l.github.agent_kit.license, "MIT");
  const down = await fetchListings(async () => { throw new Error("offline"); });
  assert.equal(down.npm.downloads_week, null);
  assert.equal(down.bazaar, null);
  assert.equal(down.glama.listed, false);
  assert.equal(down.smithery.listed, false);
  assert.equal(down.github.plugins.listed, false);
});

test("every listing link is https", () => {
  for (const [k, v] of Object.entries(LINKS)) assert.match(v, /^https:\/\//, k);
});

test("a listing that answers non-200 is not shown as live", async () => {
  const l = await fetchListings(async () => ({ ok: false, status: 403, json: async () => ({}) }));
  assert.equal(l.glama.listed, false);
  assert.equal(l.x402scan.listed, false);
});
