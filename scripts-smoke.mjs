// Live checks against the deployed sites. Exit 1 on any failure.
const checks = [];
const ok = (name, cond, detail = "") => checks.push({ name, pass: !!cond, detail });
async function get(url) { const r = await fetch(url, { redirect: "manual" }); return { r, text: await r.text() }; }

for (const host of ["https://chain.unykorn.ai", "https://proof.unykorn.org"]) {
  const { r, text } = await get(host + "/");
  ok(`${host} page 200`, r.status === 200, r.status);
  ok(`${host} CSP header`, (r.headers.get("content-security-policy") || "").includes("default-src 'self'"));
  ok(`${host} no Google fonts`, !/fonts\.googleapis/.test(text));
  ok(`${host} brand mark`, /mark\.png/.test(text) && /alt="UnyKorn Gate Mark"/.test(text));
  // T8: the served header mark is the canonical Gate Mark, byte for byte (png/mark-color-128.png, ring + chevron).
  const svg = new Uint8Array(await (await fetch(host + "/mark.png")).arrayBuffer());
  const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", svg))].map((b) => b.toString(16).padStart(2, "0")).join("");
  ok(`${host} mark.png is the canonical Gate Mark`, hex === "b6a38613d1671b16965dc944f153838eacaff665ab134494ac1aa24d56481995", hex);
}
const proofPage = await get("https://proof.unykorn.org/");
ok("proof page says what it does", /Check that a UnyKorn record exists, unchanged, on two chains and on Base/.test(proofPage.text));
const can = await fetch("https://proof.unykorn.org/api/canary").then(async (r) => ({ status: r.status, j: await r.json() }));
ok("canary answers with every check", can.j && ["record_job", "uny_chain", "rail", "desk", "agents", "validators", "checkpoint"].every((k) => can.j.checks.some((c) => c.key === k)), JSON.stringify(can.j).slice(0, 200));
ok("canary green", can.status === 200 && can.j.ok === true, JSON.stringify(can.j.checks && can.j.checks.filter((c) => c.state !== "green")));
const vcp = JSON.parse((await get("https://proof.unykorn.org/api/verify?ref=g402-22fd3c6e1963d1e5")).text);
ok("verify links the record chain batch to a Base checkpoint", vcp.records.some((r) => r.to_checkpoint && r.to_checkpoint.covered && r.to_checkpoint.chain.length >= 1), JSON.stringify(vcp.records.map((r) => r.to_checkpoint && r.to_checkpoint.covered)));
const site = await get("https://chain.unykorn.ai/");
ok("chain.unykorn.ai serves the new homepage", /Check any crypto wallet, offer or message before you send money/.test(site.text));
const dev = await get("https://chain.unykorn.ai/developers");
ok("developers page served", dev.r.status === 200 && /Payment rails for AI agents/.test(dev.text), String(dev.r.status));
ok("chain.unykorn.ai has not-an-offer statement", /not an offer to sell/.test(site.text));
const api = JSON.parse((await get("https://chain.unykorn.ai/api/site")).text);
ok("api/site rail live", api.rail && api.rail.rail_up === true, JSON.stringify(api.rail).slice(0, 120));
ok("api/site paid calls >= 1083", api.rail.paid_calls >= 1083, api.rail.paid_calls);
ok("api/site agents = 22", api.agents_on_base === 22, api.agents_on_base);
ok("api/site chain healthy", api.chain && api.chain.ok === true, api.chain && api.chain.reason);
ok("api/site has a Base checkpoint", api.latest_checkpoint && /^0x[0-9a-f]{64}$/.test(api.latest_checkpoint.base_tx));
ok("api/site carries no money or private fields", !/gross|usd|payer|author|text|email/i.test(JSON.stringify(api)));
const v = JSON.parse((await get("https://chain.unykorn.ai/api/verify?ref=g402-22fd3c6e1963d1e5")).text);
ok("verify finds a real receipt on both chains", v.found === true && v.records && v.records.some((r) => r.chain === "UnyKorn Chain") && v.records.some((r) => r.chain === "Record chain"), JSON.stringify(v).slice(0, 160));
ok("verify returns a proof path, not the whole batch", v.records && v.records.every((r) => Array.isArray(r.path)) && !("leaves" in v));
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
const lst = JSON.parse((await get("https://chain.unykorn.ai/api/listings")).text);
ok("listings: npm version and downloads live", lst.npm && /^\d+\.\d+\.\d+$/.test(lst.npm.version || "") && lst.npm.downloads_month > 0, JSON.stringify(lst.npm));
ok("listings: MCP Registry entry found", lst.mcp_registry && lst.mcp_registry.listed === true, JSON.stringify(lst.mcp_registry));
ok("listings: Smithery listed with tools", lst.smithery && lst.smithery.listed && lst.smithery.tools > 0, JSON.stringify(lst.smithery));
ok("listings: Glama listing answers", lst.glama && lst.glama.listed === true, JSON.stringify(lst.glama));
ok("listings: both GitHub repos public", lst.github && lst.github.agent_kit.listed && lst.github.plugins.listed, JSON.stringify(lst.github));
ok("listings: x402scan and 8004scan answer", lst.x402scan.listed && lst.scan8004.listed, JSON.stringify([lst.x402scan, lst.scan8004]));
ok("listings: Bazaar standing live", lst.bazaar && lst.bazaar.our_listed > 0, JSON.stringify(lst.bazaar));
const net = JSON.parse((await get("https://chain.unykorn.ai/api/network")).text);
ok("network: UnyKorn Chain answering with 12 recent blocks", net.chain && net.chain.ok && net.chain.blocks.length === 12, JSON.stringify({ ok: net.chain && net.chain.ok }));
ok("network: finality within 5 blocks of the head", net.chain && net.chain.lag <= 5, String(net.chain && net.chain.lag));
ok("network: every recent block has a time and an authority index within the live set", net.chain && net.chain.blocks.every((b) => b.time && b.validator >= 1 && b.validator <= net.chain.validators), "");
ok("network: UNY validator count is read live (5 today)", net.validators && net.validators.uny.source === "live" && net.validators.uny.validators >= 5, JSON.stringify(net.validators && net.validators.uny));
ok("network: nodes array covers both chains in 3 regions", Array.isArray(net.nodes) && net.nodes.length >= 8 && new Set(net.nodes.map((n) => n.region_key)).size >= 3 && net.nodes.filter((n) => n.uny_role === "validator").length === net.chain.validators, JSON.stringify(net.nodes && net.nodes.map((n) => [n.name, n.evm_role, n.uny_role, n.status])));
ok("network: no node is green without a block of its own in the window", Array.isArray(net.nodes) && net.nodes.every((n) => n.status !== "proposing" || (n.evm_blocks > 0 || n.uny_blocks > 0)), "");
ok("network: EVM validator figure is live or honestly unavailable", net.validators && (net.validators.evm.source === "live" ? net.validators.evm.validators >= 4 : net.validators.evm.validators === null), JSON.stringify(net.validators && net.validators.evm));
ok("network: record batches and Base checkpoints listed", net.batches.length > 0 && net.checkpoints.length > 0, JSON.stringify([net.batches.length, net.checkpoints.length]));
const netPage = await get("https://chain.unykorn.ai/network");
ok("network page served", netPage.r.status === 200 && netPage.text.includes("Network explorer"), String(netPage.r.status));
for (const u of ["https://twin.unykorn.org/status", "https://twin.unykorn.org/receipts", "https://twin.unykorn.org/agents", "https://twin.unykorn.org/mcp", "https://8004scan.io/agents/base/95721", "https://www.x402scan.com/server/twin.unykorn.org", "https://github.com/FTHTrading/genesis402-agent-kit", "https://smithery.ai/servers/kevanbtc/genesis402-mcp"]) {
  const r = await fetch(u, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 unykorn-smoke" } }).catch(() => ({ status: 0 }));
  ok("link opens: " + u, r.status === 200, r.status);
}
for (const [path, needle] of [["/investors", "Payment rails for AI agents"], ["/faq", "Investor FAQ"], ["/demo", "2-Minute Live Demo"]]) {
  const r = await get("https://chain.unykorn.ai" + path);
  ok("page " + path + " live", r.r.status === 200 && r.text.includes(needle) && /not an offer to sell/.test(r.text), r.r.status);
}
for (const c of checks) console.log((c.pass ? "PASS " : "FAIL ") + c.name + (c.pass ? "" : "  -> " + c.detail));
const failed = checks.filter((c) => !c.pass).length;
console.log(`${checks.length - failed}/${checks.length} live checks passed`);
process.exit(failed ? 1 : 0);
