// proof.unykorn.org — public, read-only view of UnyKorn Chain records. No logins, no writes, no personal data.
import { chainHealthOf } from "./health.js";
import { cleanRef, publicBatch, publicCheckpoint, verifyAllowed, STREAM_LABEL } from "./queries.js";
import { fetchRail } from "./rail.js";
import { screen, UNY_ORIGIN } from "./unyrpc.js";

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

async function overview(env) {
  const [hb, stats, batches, checkpoints] = await Promise.all([
    kv(env, "chain_heartbeat"),
    // Records = distinct items (a few receipts were written twice during setup; count each once).
    env.DB.prepare("SELECT a.stream, a.batches, a.last_block, a.last_at, COALESCE(l.records, a.total) AS records FROM (SELECT stream, count(*) AS batches, sum(count) AS total, max(block) AS last_block, max(at) AS last_at FROM anchors GROUP BY stream) a LEFT JOIN (SELECT stream, count(DISTINCT ref_id) AS records FROM anchor_leaves WHERE ref_id <> 'undefined' GROUP BY stream) l ON l.stream = a.stream").all(),
    env.DB.prepare("SELECT stream, seq, root, prev_root, count, first_ref, last_ref, tx, block, at FROM anchors ORDER BY block DESC LIMIT 40").all(),
    env.DB.prepare("SELECT block, block_hash, digest, summary, base_tx, base_block, at FROM checkpoints ORDER BY block DESC LIMIT 30").all(),
  ]);
  const health = chainHealthOf(hb, Date.now());
  return json({
    chain: { name: "UnyKorn Chain", chain_id: 37332, consensus: "QBFT, 4 validators", registry: "0x81d1a818140b91B59542F822C9cD9b3eBD4dCF46", checkpoint_wallet: "0x1615Aa2A098f1CcdFeEb1b75e3B60960f20Eb75B" },
    health: { ok: health.ok, reason: health.reason, height: health.height ?? null },
    streams: stats.results.map((s) => ({ stream: s.stream, label: STREAM_LABEL[s.stream] || s.stream, batches: s.batches, records: s.records, last_block: s.last_block, last_at: s.last_at })),
    batches: batches.results.map(publicBatch),
    checkpoints: checkpoints.results.map(publicCheckpoint),
  });
}

async function verify(env, url) {
  const ref = cleanRef(url.searchParams.get("ref"));
  if (!ref) return json({ error: "Enter a receipt id such as g402-22fd3c6e1963d1e5." }, 400);
  const leaf = await env.DB.prepare("SELECT leaf, stream, seq, ref_type, ref_id, idx FROM anchor_leaves WHERE ref_id = ? AND stream IN ('rail', 'agents') ORDER BY seq DESC LIMIT 1").bind(ref).first();
  if (!verifyAllowed(leaf)) return json({ found: false });
  const [anchor, leaves] = await Promise.all([
    env.DB.prepare("SELECT stream, seq, root, prev_root, count, first_ref, last_ref, tx, block, at FROM anchors WHERE stream = ? AND seq = ?").bind(leaf.stream, leaf.seq).first(),
    env.DB.prepare("SELECT leaf FROM anchor_leaves WHERE stream = ? AND seq = ? ORDER BY idx").bind(leaf.stream, leaf.seq).all(),
  ]);
  const list = leaves.results.map((r) => r.leaf);
  return json({ found: true, ref_id: leaf.ref_id, ref_type: leaf.ref_type, leaf: leaf.leaf, index: leaf.idx, anchor: anchor && publicBatch(anchor), leaves: anchor && list.length === anchor.count ? list : null });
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

// Combined live figures for the investor site (chain.unykorn.ai): rail + chain. Cached 60 s at the edge.
async function site(env, ctx) {
  const cache = caches.default;
  const key = new Request("https://chain.unykorn.ai/api/site-cache-v2");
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/uny" && request.method === "POST") {
      try { return await unyGateway(request); } catch { return json({ error: "UnyKorn Chain did not answer" }, 502, 0); }
    }
    if (url.pathname === "/api/uny" && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" } });
    }
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "read only" }, 405, 0);
    try {
      if (url.pathname === "/api/overview") return await overview(env);
      if (url.pathname === "/api/site") return await site(env, ctx);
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
