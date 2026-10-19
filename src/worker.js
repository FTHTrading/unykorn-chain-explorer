// proof.unykorn.org — public, read-only view of UnyKorn Chain records. No logins, no writes, no personal data.
import { chainHealthOf } from "./health.js";
import { cleanRef, publicBatch, publicCheckpoint, verifyAllowed, STREAM_LABEL, chainOf, PUBLIC_VERIFY_STREAMS, registryOf } from "./queries.js";
import { fetchRail } from "./rail.js";
import { screen, UNY_ORIGIN } from "./unyrpc.js";
import { screenEvm, clientKey, originHeaders, relayable, EVM_CHAIN_ID, MAX_BODY_BYTES } from "./evmrpc.js";
import { fetchListings } from "./listings.js";
import { badgeSvg, OWN, EXTERNAL, BADGE_HEADERS } from "./badges.js";
import { shapeReceipts, shapeAnchors } from "./live.js";
import { shapeBlock, avgBlockSeconds, producedByAuthority } from "./network.js";
import { decodeKeyList, storageKey } from "./scale.js";
import { buildNodes, validatorCounts, REGIONS, DOCUMENTED } from "./nodes.js";

function json(data, status = 200, maxAge = 60) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${maxAge}`, "x-content-type-options": "nosniff", "access-control-allow-origin": "*" },
  });
}

async function kv(env, k) {
  const row = await env.DB.prepare("SELECT v, at FROM kv WHERE k = ?").bind(k).first();
  if (!row) return null;
  try { return { value: JSON.parse(row.v), at: row.at }; } catch { return null; }
}

// Cached 5 s at the edge: without the cache every anonymous GET would cost the EVM origin three calls outside the rate limit.
async function overview(env, ctx) {
  const cache = caches.default;
  const key = new Request("https://chain.unykorn.ai/api/overview-cache-v1");
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await overviewUncached(env);
  if (ctx) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
async function overviewUncached(env) {
  const [hb, stats, batches, checkpoints, evmHead] = await Promise.all([
    kv(env, "chain_heartbeat"),
    // Records = distinct items (a few receipts were written twice during setup; count each once).
    env.DB.prepare("SELECT a.stream, a.batches, a.last_block, a.last_at, COALESCE(l.records, a.total) AS records FROM (SELECT stream, count(*) AS batches, sum(count) AS total, max(block) AS last_block, max(at) AS last_at FROM anchors GROUP BY stream) a LEFT JOIN (SELECT stream, count(DISTINCT ref_id) AS records FROM anchor_leaves WHERE ref_id <> 'undefined' GROUP BY stream) l ON l.stream = a.stream").all(),
    env.DB.prepare("SELECT stream, seq, root, prev_root, count, first_ref, last_ref, tx, block, at FROM anchors ORDER BY block DESC LIMIT 40").all(),
    env.DB.prepare("SELECT block, block_hash, digest, summary, base_tx, base_block, at FROM checkpoints ORDER BY block DESC LIMIT 30").all(),
    env.DB.prepare("SELECT contract FROM anchors WHERE contract LIKE '0x%' ORDER BY block DESC LIMIT 1").first(),
  ]);
  const health = chainHealthOf(hb, Date.now());
  const reg = registryOf(evmHead);
  const evm = await evmRead(env, 0);
  return json({
    chain: { name: "UnyKorn Chain", chain_id: 37332, consensus: "QBFT", validators: evm.ok ? evm.set.length : null, validators_source: evm.ok ? "live" : "unavailable", validators_documented: DOCUMENTED.evm_validators, validators_documented_as_of: DOCUMENTED.as_of, regions: REGIONS.length, registry: reg.registry, previous_registries: reg.previous, checkpoint_wallet: "0x1615Aa2A098f1CcdFeEb1b75e3B60960f20Eb75B" },
    health: { ok: health.ok, reason: health.reason, height: health.height ?? null },
    streams: stats.results.map((s) => ({ stream: s.stream, label: STREAM_LABEL[s.stream] || s.stream, batches: s.batches, records: s.records, last_block: s.last_block, last_at: s.last_at })),
    batches: batches.results.map(publicBatch),
    checkpoints: checkpoints.results.map(publicCheckpoint),
  }, 200, 5);
}

async function sha256Pair(a, b) {
  const buf = new Uint8Array(64);
  for (let k = 0; k < 32; k++) { buf[k] = parseInt(a.substr(k * 2, 2), 16); buf[32 + k] = parseInt(b.substr(k * 2, 2), 16); }
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Sibling path leaf -> root (pairwise SHA-256, odd node duplicated; same tree as the anchor jobs).
async function merklePath(leaves, index) {
  const path = [];
  let level = leaves.slice(), i = index;
  while (level.length > 1) {
    const isRight = i % 2 === 1;
    path.push({ side: isRight ? "left" : "right", hash: isRight ? level[i - 1] : (level[i + 1] || level[i]) });
    const next = [];
    for (let k = 0; k < level.length; k += 2) next.push(await sha256Pair(level[k], level[k + 1] || level[k]));
    level = next; i = Math.floor(i / 2);
  }
  return path;
}

// A payment receipt or agent card is recorded on both chains; return a proof for each.
async function verify(env, url) {
  const ref = cleanRef(url.searchParams.get("ref"));
  if (!ref) return json({ error: "Enter a receipt id such as g402-22fd3c6e1963d1e5." }, 400);
  const marks = PUBLIC_VERIFY_STREAMS.map(() => "?").join(",");
  const rows = (await env.DB.prepare(`SELECT leaf, stream, seq, ref_type, ref_id, idx FROM anchor_leaves WHERE ref_id = ? AND stream IN (${marks}) ORDER BY stream, seq DESC`).bind(ref, ...PUBLIC_VERIFY_STREAMS).all()).results;
  // Per stream, prefer the newest batch whose full leaf list is on file (a few setup-time batches are incomplete).
  const byStream = new Map();
  for (const r of rows) if (verifyAllowed(r)) { if (!byStream.has(r.stream)) byStream.set(r.stream, []); byStream.get(r.stream).push(r); }
  if (!byStream.size) return json({ found: false });
  const records = [];
  for (const candidates of byStream.values()) {
    let chosen = null;
    for (const leaf of candidates.slice(0, 5)) {
      const [anchor, leaves] = await Promise.all([
        env.DB.prepare("SELECT stream, seq, root, prev_root, count, first_ref, last_ref, tx, block, at FROM anchors WHERE stream = ? AND seq = ?").bind(leaf.stream, leaf.seq).first(),
        env.DB.prepare("SELECT leaf FROM anchor_leaves WHERE stream = ? AND seq = ? ORDER BY idx").bind(leaf.stream, leaf.seq).all(),
      ]);
      const list = leaves.results.map((r) => r.leaf);
      const complete = anchor && list.length === anchor.count && list[leaf.idx] === leaf.leaf;
      const rec = { chain: chainOf(leaf.stream), leaf: leaf.leaf, index: leaf.idx, anchor: anchor && publicBatch(anchor), path: complete ? await merklePath(list, leaf.idx) : null };
      if (!chosen || (complete && !chosen.path)) chosen = rec;
      if (complete) break;
    }
    records.push(chosen);
  }
  const best = new Map([...byStream].map(([k, v]) => [k, v[0]]));
  records.sort((a, b) => (a.chain === "UnyKorn Chain" ? -1 : 1));
  const first = [...best.values()][0];
  return json({ found: true, ref_id: first.ref_id, ref_type: first.ref_type, records });
}

async function unyCall(method, params = []) {
  const r = await fetch(UNY_ORIGIN, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(6000) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

// Live UnyKorn Chain (Rust, Polkadot SDK) beta figures. Null fields when the chain does not answer.
async function unyStatus() {
  try {
    const [chain, health, head, fin, genesis, props, version] = await Promise.all([
      unyCall("system_chain"), unyCall("system_health"), unyCall("chain_getHeader"), unyCall("chain_getFinalizedHead"),
      unyCall("chain_getBlockHash", [0]), unyCall("system_properties"), unyCall("state_getRuntimeVersion"),
    ]);
    const finHeader = await unyCall("chain_getHeader", [fin]);
    return { ok: true, chain, peers: health.peers, best: parseInt(head.number, 16), finalized: parseInt(finHeader.number, 16), genesis, token: props.tokenSymbol, runtime: version.specName, spec_version: version.specVersion };
  } catch (e) {
    return { ok: false };
  }
}

// Public read-only JSON-RPC gateway to UnyKorn Chain Beta (allowlisted methods only).
async function unyGateway(request) {
  let body;
  try { body = JSON.parse(await request.text()); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }, 400, 0); }
  const ok = screen(body);
  if (!ok.ok) return json({ jsonrpc: "2.0", id: null, error: { code: -32601, message: ok.error } }, 403, 0);
  const r = await fetch(UNY_ORIGIN, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" } });
}

// Ecosystem listings (npm, MCP Registry, Smithery, Coinbase Bazaar, x402scan, 8004scan). Cached 1 hour at the edge.
// Batch read from UnyKorn Chain (max 20 calls per request, the gateway's own limit).
async function unyBatch(calls) {
  const out = [];
  for (let i = 0; i < calls.length; i += 20) {
    const chunk = calls.slice(i, i + 20).map((c, k) => ({ jsonrpc: "2.0", id: i + k, method: c[0], params: c[1] || [] }));
    const r = await fetch(UNY_ORIGIN, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(chunk), signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    const byId = new Map((Array.isArray(j) ? j : [j]).map((x) => [x.id, x]));
    for (let k = 0; k < chunk.length; k++) { const x = byId.get(i + k); if (!x || x.error) throw new Error((x && x.error && x.error.message) || "no answer"); out.push(x.result); }
  }
  return out;
}

// Public read-only JSON-RPC gateway to the EVM record chain (chain 37332). Allowlisted methods only (src/evmrpc.js), two rate
// limits (per client and for everyone together), and the origin is a Worker secret (EVM_RPC) that may sit behind Cloudflare
// Access (EVM_ACCESS_ID / EVM_ACCESS_SECRET). Fails closed: no origin or no limiter means 503, never an open proxy.
const rpcError = (code, message, status) => json({ jsonrpc: "2.0", id: null, error: { code, message } }, status, 0);
export async function evmGateway(request, env) {
  if (!env || !env.EVM_RPC) return rpcError(-32000, "the EVM record chain gateway is documented but not yet served", 503);
  if (!env.EVM_RL || !env.EVM_RL_ALL) return rpcError(-32000, "gateway rate limiter not configured", 503);
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) return rpcError(-32600, `request body larger than ${MAX_BODY_BYTES} bytes`, 413);
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return rpcError(-32600, `request body larger than ${MAX_BODY_BYTES} bytes`, 413);
  let body;
  try { body = JSON.parse(text); } catch { return rpcError(-32700, "parse error", 400); }
  const ok = screenEvm(body);
  if (!ok.ok) return rpcError(-32601, ok.error, 403);
  const [mine, all] = await Promise.all([env.EVM_RL.limit({ key: clientKey(request) }), env.EVM_RL_ALL.limit({ key: "all" })]);
  if (!mine.success || !all.success) return rpcError(-32005, "rate limit: try again in a minute", 429);
  let r;
  try { r = await fetch(env.EVM_RPC, { method: "POST", headers: originHeaders(env), body: JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(10000) }); } catch { r = null; }
  if (!relayable(r)) return rpcError(-32000, "the record chain origin is not answering", 502);
  return new Response(await r.text(), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" } });
}

// EVM record chain (Besu QBFT, chainId 37332) read: validator set and the proposers of the last `window` blocks.
// Besu's RPC is reachable only on the private network today; EVM_RPC (Worker secret) names the read origin when one exists.
// Without it, this returns { ok: false } and every EVM figure is reported as unavailable, never as a fixed number.
async function evmBatch(env, calls) {
  const body = calls.map((c, i) => ({ jsonrpc: "2.0", id: i, method: c[0], params: c[1] || [] }));
  const r = await fetch(env.EVM_RPC, { method: "POST", headers: originHeaders(env), body: JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(8000) });
  if (!relayable(r)) throw new Error("origin not answering");
  const j = await r.json();
  const byId = new Map((Array.isArray(j) ? j : [j]).map((x) => [x.id, x]));
  return body.map((c) => { const x = byId.get(c.id); if (!x || x.error) throw new Error((x && x.error && x.error.message) || "no answer"); return x.result; });
}
async function evmRead(env, window = 24) {
  if (!env || !env.EVM_RPC) return { ok: false, reason: "no public EVM RPC configured (EVM_RPC)" };
  try {
    const [chainId, headHex, set] = await evmBatch(env, [["eth_chainId"], ["eth_blockNumber"], ["qbft_getValidatorsByBlockNumber", ["latest"]]]);
    if (parseInt(chainId, 16) !== EVM_CHAIN_ID) throw new Error("unexpected chain id " + chainId);
    const head = parseInt(headHex, 16);
    const proposers = {};
    if (window > 0) {
      const nums = Array.from({ length: Math.min(window, head + 1) }, (_, i) => head - i);
      const blocks = await evmBatch(env, nums.map((n) => ["eth_getBlockByNumber", ["0x" + n.toString(16), false]]));
      for (const b of blocks) if (b && b.miner) { const m = b.miner.toLowerCase(); proposers[m] = (proposers[m] || 0) + 1; }
    }
    return { ok: true, head, set: set.map((a) => a.toLowerCase()), proposers, window };
  } catch (e) {
    // Fixed strings only: a raw error can name the private origin.
    return { ok: false, reason: /chain id/.test(String(e.message)) ? "origin answered for a different chain" : "record chain origin not answering" };
  }
}

// Network page (chain.unykorn.ai/network): latest blocks, finality, validators and nodes of both chains, record batches, Base checkpoints.
async function network(env, ctx) {
  const cache = caches.default;
  const key = new Request("https://chain.unykorn.ai/api/network-cache-v2");
  const hit = await cache.match(key);
  if (hit) return hit;
  const N = 12;
  let chain = null, uny = { ok: false };
  const evmPromise = evmRead(env, 24);
  try {
    const [head, finHash, health, version, props, genesis, name, auraHex, sessionHex] = await unyBatch([
      ["chain_getHeader"], ["chain_getFinalizedHead"], ["system_health"], ["state_getRuntimeVersion"], ["system_properties"], ["chain_getBlockHash", [0]], ["system_chain"],
      ["state_call", ["AuraApi_authorities", "0x"]], ["state_getStorage", [storageKey("Session", "Validators")]],
    ]);
    const aura = decodeKeyList(auraHex);
    const session = sessionHex ? decodeKeyList(sessionHex) : [];
    const best = parseInt(head.number, 16);
    const [finHeader] = await unyBatch([["chain_getHeader", [finHash]]]);
    const finalized = parseInt(finHeader.number, 16);
    const nums = Array.from({ length: Math.min(N, best + 1) }, (_, i) => best - i);
    const hashes = await unyBatch(nums.map((n) => ["chain_getBlockHash", [n]]));
    const blocks = await unyBatch(hashes.map((h) => ["chain_getBlock", [h]]));
    const rows = nums.map((n, i) => shapeBlock({ number: n, hash: hashes[i], header: blocks[i] && blocks[i].block.header, extrinsics: blocks[i] && blocks[i].block.extrinsics, finalized, authorities: aura.length }));
    uny = { ok: true, aura, session, produced: producedByAuthority(rows), window: rows.length };
    chain = { ok: true, name, best, finalized, lag: best - finalized, peers: health.peers, syncing: health.isSyncing, runtime: version.specName, spec_version: version.specVersion, token: props.tokenSymbol, decimals: props.tokenDecimals, genesis, validators: aura.length, validators_source: "live", authorities: aura, avg_block_s: avgBlockSeconds(rows), blocks: rows };
  } catch (e) { chain = { ok: false }; }
  const [batches, record, checkpoints, hb, evm, stats, span] = await Promise.all([
    env.DB.prepare("SELECT stream, seq, count, block, tx, at FROM anchors WHERE stream LIKE 'uny:%' ORDER BY at DESC LIMIT 8").all(),
    env.DB.prepare("SELECT stream, seq, count, block, tx, at, contract FROM anchors WHERE stream NOT LIKE 'uny:%' ORDER BY at DESC LIMIT 8").all(),
    env.DB.prepare("SELECT block, base_tx, base_block, at FROM checkpoints ORDER BY block DESC LIMIT 5").all(),
    kv(env, "chain_heartbeat"),
    evmPromise,
    // Records = distinct items per stream (a few receipts were written twice during setup; count each once), same rule as /api/overview.
    env.DB.prepare("SELECT a.stream, a.batches, a.last_block, a.last_at, COALESCE(l.records, a.total) AS records FROM (SELECT stream, count(*) AS batches, sum(count) AS total, max(block) AS last_block, max(at) AS last_at FROM anchors GROUP BY stream) a LEFT JOIN (SELECT stream, count(DISTINCT ref_id) AS records FROM anchor_leaves WHERE ref_id <> 'undefined' GROUP BY stream) l ON l.stream = a.stream").all(),
    env.DB.prepare("SELECT min(at) AS first_at, max(at) AS last_at, count(*) AS batches FROM anchors").first(),
  ]);
  const health = chainHealthOf(hb, Date.now());
  const counts = validatorCounts({ evm, uny });
  const streams = stats.results.map((s) => ({ stream: s.stream, label: STREAM_LABEL[s.stream] || s.stream, chain: chainOf(s.stream), batches: s.batches, records: s.records, last_block: s.last_block, last_at: s.last_at }));
  const sum = (list, k) => list.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const onRecordChain = streams.filter((s) => s.chain === "Record chain"), onUny = streams.filter((s) => s.chain === "UnyKorn Chain");
  const res = json({
    chain,
    validators: counts,
    nodes: buildNodes({ evm, uny }),
    regions: REGIONS,
    // The record layer, first: what is anchored, how often, and where it is checkpointed.
    records: {
      record_chain: { records: sum(onRecordChain, "records"), batches: sum(onRecordChain, "batches") },
      uny: { records: sum(onUny, "records"), batches: sum(onUny, "batches") },
      batches_total: span ? span.batches : sum(streams, "batches"),
      first_batch_at: span ? span.first_at : null,
      last_batch_at: span ? span.last_at : null,
      streams,
      cadence: "every 15 minutes when there is something new; once a day to Base",
    },
    batches: batches.results,
    record_chain: { ok: health.ok, reason: health.reason, height: health.height ?? null, reported_at: hb && hb.value ? hb.value.at : null, chain_id: 37332, consensus: "QBFT", validators: counts.evm.validators, validators_source: counts.evm.source, validator_set: evm.ok ? evm.set : null, evm_head: evm.ok ? evm.head : null, evm_window: evm.ok ? evm.window : null, evm_reason: evm.ok ? null : evm.reason, registry: (record.results[0] || {}).contract || null, batches: record.results },
    checkpoints: checkpoints.results,
    generated_at: new Date().toISOString(),
  }, 200, 4);
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

// Live strip (chain.unykorn.ai top of page): chain heads every few seconds, latest fingerprints, latest paid receipts.
async function live(env, ctx) {
  const cache = caches.default;
  const key = new Request("https://chain.unykorn.ai/api/live-cache-v1");
  const hit = await cache.match(key);
  if (hit) return hit;
  const feed = async () => { try { const r = await fetch("https://twin.unykorn.org/receipts?format=json&limit=6", { signal: AbortSignal.timeout(6000), headers: { "user-agent": "unykorn-site/1" } }); return r.ok ? await r.json() : null; } catch { return null; } };
  const head = async () => { try { const [h, f] = await Promise.all([unyCall("chain_getHeader"), unyCall("chain_getFinalizedHead")]); const fh = await unyCall("chain_getHeader", [f]); return { best: parseInt(h.number, 16), finalized: parseInt(fh.number, 16) }; } catch { return null; } };
  const [uny, hb, anchors, receipts] = await Promise.all([
    head(), kv(env, "chain_heartbeat"),
    env.DB.prepare("SELECT stream, seq, count, at, tx FROM anchors ORDER BY at DESC LIMIT 4").all(),
    feed(),
  ]);
  const health = chainHealthOf(hb, Date.now());
  const res = json({
    uny,
    record: { ok: health.ok, height: health.height ?? null, reported_at: hb && hb.value ? hb.value.at : null },
    anchors: shapeAnchors(anchors.results),
    receipts: shapeReceipts(receipts),
    generated_at: new Date().toISOString(),
  }, 200, 5);
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

async function listings(ctx) {
  const cache = caches.default;
  const key = new Request("https://chain.unykorn.ai/api/listings-cache-v5");
  const hit = await cache.match(key);
  if (hit) return hit;
  const data = await fetchListings();
  const res = json({ ...data, generated_at: new Date().toISOString() }, 200, 600);
  const complete = data.mcp_registry.listed && data.npm.version && data.smithery.listed && data.glama.listed;
  res.headers.set("cache-control", "public, max-age=" + (complete ? 3600 : 120));
  ctx.waitUntil(cache.put(key, res.clone()));
  res.headers.set("cache-control", "public, max-age=600");
  return res;
}

// Combined live figures for the investor site (chain.unykorn.ai): rail + chain. Cached 60 s at the edge.
async function site(env, ctx) {
  const cache = caches.default;
  const key = new Request("https://chain.unykorn.ai/api/site-cache-v3");
  const hit = await cache.match(key);
  if (hit) return hit;
  const [rail, hb, stats, cp, agents, uny] = await Promise.all([
    fetchRail(),
    kv(env, "chain_heartbeat"),
    env.DB.prepare("SELECT stream, count(*) AS batches FROM anchors GROUP BY stream").all(),
    env.DB.prepare("SELECT block, base_tx, base_block, at FROM checkpoints ORDER BY block DESC LIMIT 1").first(),
    env.DB.prepare("SELECT count(DISTINCT ref_id) AS n FROM anchor_leaves WHERE stream = 'agents'").first(),
    unyStatus(),
  ]);
  const health = chainHealthOf(hb, Date.now());
  const res = json({
    rail,
    agents_on_base: agents ? agents.n : null,
    chain: { ok: health.ok, reason: health.reason, height: health.height ?? null, batches: stats.results.reduce((a, r) => a + r.batches, 0) },
    latest_checkpoint: cp || null,
    uny,
    generated_at: new Date().toISOString(),
  });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

// /badge/<name>.svg (ours, live figures) and /badge/ext/<name>.svg (official third-party badges, cached here).
async function badge(env, ctx, url) {
  const m = url.pathname.match(/^\/badge\/(ext\/)?([a-z0-9-]+)\.svg$/);
  if (!m) return new Response("not found", { status: 404 });
  if (m[1]) {
    const src = EXTERNAL[m[2]];
    if (!src) return new Response("not found", { status: 404 });
    const cache = caches.default, key = new Request("https://chain.unykorn.ai/badge-cache-v1/" + m[2]);
    const hit = await cache.match(key);
    if (hit) return hit;
    let body;
    try { const r = await fetch(src, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "unykorn-site/1" } }); body = r.ok ? await r.text() : null; } catch { body = null; }
    if (!body || !body.trimStart().startsWith("<svg")) return new Response(badgeSvg(m[2].replace(/-/g, " "), "see listing", "#56637a"), { headers: { ...BADGE_HEADERS, "cache-control": "public, max-age=60" } });
    const res = new Response(body, { headers: { ...BADGE_HEADERS, "cache-control": "public, max-age=3600" } });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  }
  const make = OWN[m[2]];
  if (!make) return new Response("not found", { status: 404 });
  const s = await (await site(env, ctx)).json();
  const [label, value, color] = make(s);
  return new Response(badgeSvg(label, value, color), { headers: BADGE_HEADERS });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/uny" && request.method === "POST") {
      try { return await unyGateway(request); } catch { return json({ error: "UnyKorn Chain did not answer" }, 502, 0); }
    }
    if (url.pathname === "/api/evm" && request.method === "POST") {
      try { return await evmGateway(request, env); } catch { return rpcError(-32000, "the record chain origin is not answering", 502); }
    }
    if ((url.pathname === "/api/uny" || url.pathname === "/api/evm") && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" } });
    }
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "read only" }, 405, 0);
    try {
      if (url.pathname === "/api/overview") return await overview(env, ctx);
      if (url.pathname.startsWith("/badge/")) return await badge(env, ctx, url);
      if (url.pathname === "/api/site") return await site(env, ctx);
      if (url.pathname === "/api/listings") return await listings(ctx);
      if (url.pathname === "/api/live") return await live(env, ctx);
      if (url.pathname === "/api/network") return await network(env, ctx);
      if (url.pathname === "/api/uny-health") { const u = await unyStatus(); const ok = u.ok && u.finalized > 0 && u.peers >= 1; return json({ ok, reason: ok ? "producing and finalizing blocks" : "UnyKorn Chain not answering or not finalizing" }, ok ? 200 : 503, 30); }
      if (url.pathname === "/api/verify") return await verify(env, url);
      if (url.pathname === "/api/health") { const h = chainHealthOf(await kv(env, "chain_heartbeat"), Date.now()); return json({ ok: h.ok, reason: h.reason }, h.ok ? 200 : 503, 30); }
      if (url.pathname.startsWith("/api/")) return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: "The explorer could not read that just now." }, 500, 0);
    }
    // Two front doors on one Worker: chain.unykorn.ai serves the investor site, proof.unykorn.org the explorer.
    if (url.hostname === "chain.unykorn.ai" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return env.ASSETS.fetch(new Request(new URL("/site", url), request));
    }
    return env.ASSETS.fetch(request);
  },
};
