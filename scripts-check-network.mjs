// Served check for the 2026-11-10 network-registry fix. Read-only GETs against the live site (or a base URL given as
// the first argument). Exit 1 on any failure. Run after a deploy; "repo green" is not "live green".
//   node scripts-check-network.mjs                      -> https://chain.unykorn.ai
//   node scripts-check-network.mjs http://127.0.0.1:8796
const base = (process.argv[2] || "https://chain.unykorn.ai").replace(/\/$/, "");
const checks = [];
const ok = (name, cond, detail = "") => checks.push({ name, pass: !!cond, detail: String(detail).slice(0, 200) });
const get = async (path) => { const r = await fetch(base + path, { redirect: "manual" }); return { status: r.status, text: await r.text() }; };

const net = JSON.parse((await get("/api/network")).text);
const nodes = net.nodes || [];
ok("feed: UnyKorn Chain Beta answering", net.chain && net.chain.ok === true, JSON.stringify(net.chain).slice(0, 80));
ok("feed: UNY validators read live", net.validators.uny.source === "live" && net.validators.uny.validators === (net.chain.authorities || []).length, JSON.stringify(net.validators.uny));
ok("feed: every live UNY authority is matched to a node", nodes.filter((n) => n.uny_role === "validator").length === net.validators.uny.validators && !nodes.some((n) => n.region_key === "unmatched"), nodes.map((n) => n.name).join(","));
ok("feed: no 'unknown' or 'unregistered' anywhere in the node rows", !/"unknown"|unregistered/i.test(JSON.stringify(nodes)));
ok("feed: every matched key is the key checked on the host", nodes.filter((n) => n.uny_role === "validator").every((n) => n.uny_key_current === true), nodes.filter((n) => n.uny_key_current !== true).map((n) => n.name).join(","));
ok("feed: EVM validators read live", net.validators.evm.source === "live" && net.validators.evm.validators >= 4, JSON.stringify(net.validators.evm) + " " + (net.record_chain.evm_reason || ""));
ok("feed: EVM validator rows = live count, each with blocks in the window", nodes.filter((n) => n.evm_role === "validator" && n.evm_source === "live").length === net.validators.evm.validators && nodes.filter((n) => n.evm_role === "validator").reduce((a, n) => a + (n.evm_blocks || 0), 0) === net.record_chain.evm_window, "window " + net.record_chain.evm_window);
ok("feed: documented figures carry the 2026-11-10 check date", net.validators.uny.documented === 8 && net.validators.evm.documented_as_of === "2026-11-10");
ok("feed: places counted (3 regions, 2 providers, 5 machines, 2 areas)", [net.validators.regions, net.validators.providers, net.validators.machines, net.validators.areas].join("/") === "3/2/5/2");
ok("feed: no internal configuration words", !/EVM_RPC|EVM_ORIGIN|gateway secret/i.test(JSON.stringify(net)));

const page = await get("/network");
ok("network page 200", page.status === 200, page.status);
ok("network page: payment verifier link fixed", page.text.includes('href="/developers#verify"') && !page.text.includes('href="/#verify"'));
ok("network page: five machines, one Oracle machine, operated by UnyKorn", /five machines/.test(page.text) && /one Oracle Cloud machine/.test(page.text) && /all operated by UnyKorn today/.test(page.text));
const js = await get("/network.js");
ok("network script: new labels served", /Not yet matched to a host/.test(js.text) && !/"Unregistered"/.test(js.text));

const site = JSON.parse((await get("/api/site")).text);
const r = site.rail || {};
ok("home feed: outside calls split closes", r.outside_other_calls == null || r.outside_other_calls + r.outside_automated_calls + r.outside_own_agent_calls === r.outside_calls, JSON.stringify({ o: r.outside_calls, a: r.outside_automated_calls, own: r.outside_own_agent_calls, other: r.outside_other_calls }));
ok("home feed: split present (else the tile shows the rail's figure with its label)", r.outside_other_calls != null, "split unavailable right now");
const home = await get("/");
ok("home page: listing links", home.text.includes('href="https://www.x402scan.com/server/twin.unykorn.org"') && home.text.includes('href="/developers#ecosystem"') && !home.text.includes("x402/discovery/resources"));
const dev = await get("/developers");
ok("developers page has the verifier and the listings section", /id="verify"/.test(dev.text) && /id="ecosystem"/.test(dev.text));

let failed = 0;
for (const c of checks) { if (!c.pass) failed++; console.log((c.pass ? "PASS " : "FAIL ") + c.name + (c.pass ? "" : "  <- " + c.detail)); }
console.log(`${checks.length - failed}/${checks.length} passed against ${base}`);
process.exit(failed ? 1 : 0);
