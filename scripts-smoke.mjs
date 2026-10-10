// Live checks against the deployed sites. Exit 1 on any failure.
const checks = [];
const ok = (name, cond, detail = "") => checks.push({ name, pass: !!cond, detail });
async function get(url) { const r = await fetch(url, { redirect: "manual" }); return { r, text: await r.text() }; }

for (const host of ["https://chain.unykorn.ai", "https://proof.unykorn.org"]) {
  const { r, text } = await get(host + "/");
  ok(`${host} page 200`, r.status === 200, r.status);
  ok(`${host} CSP header`, (r.headers.get("content-security-policy") || "").includes("default-src 'self'"));
  ok(`${host} no Google fonts`, !/fonts\.googleapis/.test(text));
  ok(`${host} brand mark`, /mark\.svg/.test(text));
}
const site = await get("https://chain.unykorn.ai/");
ok("chain.unykorn.ai serves the investor page", /Payment rails for AI agents/.test(site.text));
ok("chain.unykorn.ai has not-an-offer statement", /not an offer to sell/.test(site.text));
const api = JSON.parse((await get("https://chain.unykorn.ai/api/site")).text);
ok("api/site rail live", api.rail && api.rail.rail_up === true, JSON.stringify(api.rail).slice(0, 120));
ok("api/site paid calls >= 1083", api.rail.paid_calls >= 1083, api.rail.paid_calls);
ok("api/site agents = 22", api.agents_on_base === 22, api.agents_on_base);
ok("api/site chain healthy", api.chain && api.chain.ok === true, api.chain && api.chain.reason);
ok("api/site has a Base checkpoint", api.latest_checkpoint && /^0x[0-9a-f]{64}$/.test(api.latest_checkpoint.base_tx));
ok("api/site carries no money or private fields", !/gross|usd|payer|author|text|email/i.test(JSON.stringify(api)));
const v = JSON.parse((await get("https://chain.unykorn.ai/api/verify?ref=g402-22fd3c6e1963d1e5")).text);
ok("verify finds a real receipt", v.found === true && v.anchor && v.anchor.stream === "rail");
const hidden = JSON.parse((await get("https://chain.unykorn.ai/api/verify?ref=PLUG-1@2026-10-10T10:30:00Z")).text);
ok("desk records hidden from public verify", hidden.found === false);
const post = await fetch("https://chain.unykorn.ai/api/verify", { method: "POST" });
ok("writes refused", post.status === 405, post.status);
ok("api/site UnyKorn Chain Beta answering", api.uny && api.uny.ok === true && api.uny.chain === "UnyKorn Chain Beta", JSON.stringify(api.uny));
ok("UnyKorn Chain finalizing", api.uny && api.uny.finalized > 0, api.uny && api.uny.finalized);
const rpcRead = await fetch("https://chain.unykorn.ai/api/uny", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "system_properties", params: [] }) }).then((r) => r.json());
ok("public RPC read works (UNY)", rpcRead.result && rpcRead.result.tokenSymbol === "UNY", JSON.stringify(rpcRead).slice(0, 120));
const rpcWrite = await fetch("https://chain.unykorn.ai/api/uny", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "author_submitExtrinsic", params: ["0x00"] }) });
ok("public RPC refuses transactions", rpcWrite.status === 403, rpcWrite.status);
for (const c of checks) console.log((c.pass ? "PASS " : "FAIL ") + c.name + (c.pass ? "" : "  -> " + c.detail));
const failed = checks.filter((c) => !c.pass).length;
console.log(`${checks.length - failed}/${checks.length} live checks passed`);
process.exit(failed ? 1 : 0);
