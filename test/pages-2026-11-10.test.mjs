// Copy and link gates for the two public pages fixed on 2026-11-10: chain.unykorn.ai/ (public/site.html) and /network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const pub = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const src = (f) => readFileSync(new URL("../src/" + f, import.meta.url), "utf8");
const ids = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const hrefs = (html) => [...html.matchAll(/\shref="([^"]+)"/g)].map((m) => m[1]);
// Clean URLs: /developers is public/developers.html, / on chain.unykorn.ai is public/site.html.
const pageFile = (path) => (path === "/" || path === "" ? "site.html" : path.replace(/^\//, "") + ".html");

test("every in-site link and anchor on the home and network pages lands on something that exists", () => {
  const files = new Set(readdirSync(new URL("../public/", import.meta.url)));
  for (const page of ["site.html", "network.html"]) {
    const html = pub(page);
    for (const h of hrefs(html)) {
      if (/^(https?:|mailto:)/.test(h)) continue;
      const [path, hash] = h.split("#");
      const file = path === "" ? page : pageFile(path);
      const isAsset = /\.[a-z0-9]+$/i.test(path);
      assert.ok(files.has(isAsset ? path.replace(/^\//, "") : file), `${page}: ${h} -> ${file} is missing`);
      if (hash) assert.ok(ids(pub(file)).has(hash), `${page}: ${h} has no id="${hash}" in ${file}`);
    }
  }
});

test("'Verify a real payment' goes to the page that has the payment verifier", () => {
  const html = pub("network.html");
  assert.doesNotMatch(html, /href="\/#verify"/);
  assert.match(html, /<a class="btn ghost" href="\/developers#verify">Verify a real payment<\/a>/);
  assert.match(pub("developers.html"), /id="verify"[\s\S]{0,200}id="verifyForm"/);
});

test("network page: places and operators are described as they are", () => {
  const html = pub("network.html");
  assert.match(html, /all operated by UnyKorn today/);
  assert.match(html, /three cloud regions across two providers/);
  assert.match(html, /two metro areas/i);
  assert.match(html, /four Oracle nodes are four processes on one Oracle Cloud machine/);
  assert.match(html, /five machines/);
  // The old notes described a guess; every authority is now matched from the host and the chain.
  assert.doesNotMatch(html, /not visible from outside the host/);
  assert.doesNotMatch(html, /in Aura order/);
  assert.doesNotMatch(html, /no public EVM RPC/i);
  // A plan is called a plan.
  assert.doesNotMatch(html, /The next milestone admits/);
  assert.match(html, /Planned, not live:/);
  // Batches are written when there is something new; the job runs every 15 minutes.
  assert.doesNotMatch(html, /<span class="mini">every 15 minutes<\/span>/);
  assert.match(html, /checked every 15 minutes/);
});

test("network script: no 'Unregistered' or 'Unknown' labels; honest words for what could not be read", () => {
  const js = pub("network.js");
  assert.doesNotMatch(js, /"Unregistered"/);
  assert.doesNotMatch(js, /"Unknown"/);
  assert.match(js, /Not yet matched to a host/);
  assert.match(js, /Could not be read/);
  assert.match(js, /documented /);
  assert.doesNotMatch(js, /no public EVM RPC/i);
  assert.match(js, /truth-ledger-v1/, "the witness-ledger stream has a plain name");
  // Authorities are joined to nodes by account, not by position.
  assert.match(js, /n\.uny_role === "validator" && n\.uny_account && n\.uny_index === i/);
});

test("the public feed never names internal configuration", () => {
  for (const f of ["worker.js", "evmread.js", "nodes.js"]) {
    const text = src(f);
    assert.doesNotMatch(text, /no public EVM RPC configured/);
    assert.doesNotMatch(text, /reason: String\(e\.message/);
  }
});

test("home page: every 'Listed on' link shows our listing; the paid-calls tile says what it counts", () => {
  const html = pub("site.html");
  const row = html.match(/<div class="lrow">([\s\S]*?)<\/div>/)[1];
  const links = [...row.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[2], m[1]]);
  const by = Object.fromEntries(links);
  // The raw Bazaar index is 33,000 other people's endpoints; ours are not on the page a visitor lands on.
  assert.ok(!links.some(([, href]) => href === "https://api.cdp.coinbase.com/platform/v2/x402/discovery/resources"));
  assert.equal(by["Coinbase x402 Bazaar"], "/developers#ecosystem");
  assert.equal(by["x402scan"], "https://www.x402scan.com/server/twin.unykorn.org");
  assert.equal(by["PayAPI Market"], "https://payapi.market/api/genesis402-address-check");
  assert.equal(by["Glama"], "https://glama.ai/mcp/servers/FTHTrading/genesis402-agent-kit");
  assert.equal(by["npm"], "https://www.npmjs.com/package/genesis402-mcp");
  assert.match(by["MCP Registry"], /^https:\/\/registry\.modelcontextprotocol\.io\//);
  assert.match(pub("developers.html"), /id="ecosystem"/);
  assert.match(html, /id="hCallsSub">from outside wallets · crawlers and our own test calls counted separately</);
});

test("wording rules hold on every page, script and feed module", () => {
  const banned = [/decentrali[sz]ed/i, /trustless/i, /censorship[- ]resistan/i, /\bMPC\b/, /\bthreshold\b/i, /bitgo/i, /fireblocks/i, /anchorage/i, /\binsured\b/i, /\bguaranteed\b/i, /zero-knowledge/i, /UNYKORN 7777/i, /2549008J7LUHSQ73SI26/];
  const hits = [];
  const scan = (name, text) => { for (const re of banned) { const m = text.match(re); if (m) hits.push(name + ': "' + m[0] + '"'); } };
  for (const f of readdirSync(new URL("../public/", import.meta.url))) if (/\.(html|js)$/.test(f)) scan("public/" + f, pub(f));
  for (const f of readdirSync(new URL("../src/", import.meta.url))) scan("src/" + f, src(f));
  assert.deepEqual(hits, []);
});
