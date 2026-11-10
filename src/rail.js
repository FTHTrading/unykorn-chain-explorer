// Live rail figures for the public site, read from the rail's own public endpoints. Only counts and states leave here.
import { isCrawler } from "./live.js";

export const RAIL = "https://twin.unykorn.org";

// The rail calls a receipt "external" when its payer is not on the rail's list of operator wallets. Two kinds of payer
// pass that test without being a customer:
//   - catalog crawlers that pay every endpoint once to index it (CRAWLERS in live.js; revenue forensics 2026-10-10);
//   - our own three desk-agent wallets, which each paid their own endpoint once on 2026-10-11 (agents #99541, #99542,
//     #99505; war-room X402-REVENUE-TRUTH-2026-10-29 section 1). Matched on the feed's shortened "0xabcd…wxyz" form.
export const OWN_AGENT_PAYERS = [["0x1d58", "f8ab"], ["0xb98d", "b172"], ["0xc4b8", "6294"]];
const isOwnAgent = (payer) => { const p = String(payer || "").toLowerCase(); return OWN_AGENT_PAYERS.some(([pre, suf]) => p.startsWith(pre) && p.endsWith(suf)); };

// Split the rail's "external" receipts. The three parts always sum to total.
export function splitOutside(receipts) {
  const out = { total: 0, automated: 0, own_agents: 0, other: 0 };
  for (const r of receipts || []) {
    out.total++;
    const payer = r && r.payer;
    if (isOwnAgent(payer)) out.own_agents++;
    else if (isCrawler(payer)) out.automated++;
    else out.other++;
  }
  return out;
}

// Read every "external" receipt from the rail's public feed and split it. Returns null unless the whole feed was read
// (every page answered, every receipt has its own id, the distinct receipts read equal the total the rail states), so a
// partial or double-counted number is never published.
export async function fetchOutsideSplit(fetchFn = fetch, { pageSize = 500, maxPages = 10 } = {}) {
  try {
    const rows = [];
    const seen = new Set();
    let total = null;
    for (let page = 0; page < maxPages; page++) {
      const r = await fetchFn(`${RAIL}/receipts?format=json&class=external&limit=${pageSize}&offset=${rows.length}`, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "unykorn-site/1" } });
      if (!r.ok) return null;
      const j = await r.json();
      const got = j && Array.isArray(j.receipts) ? j.receipts : null;
      const stated = j && j.page && Number.isFinite(j.page.total) ? j.page.total : null;
      if (!got || stated == null || (j.page.class && j.page.class !== "external")) return null;
      total = stated;
      for (const x of got) {
        const id = x && typeof x.receipt_id === "string" ? x.receipt_id : null;
        if (!id || seen.has(id)) return null; // no id, or the same receipt again (a feed that ignored the offset)
        seen.add(id); rows.push({ payer: x.payer });
      }
      if (rows.length >= total || !got.length) break;
    }
    if (total == null || rows.length !== total) return null;
    return splitOutside(rows);
  } catch { return null; }
}

export function shapeRail({ health, status, receipts, mcp, split }) {
  const st = (receipts && receipts.stats) || {};
  const ep = (status && status.endpoints) || {};
  const sp = split && [split.total, split.automated, split.own_agents, split.other].every(Number.isFinite) && split.automated + split.own_agents + split.other === split.total ? split : null;
  return {
    rail_up: !!(health && health.status === "ok"),
    monitor_healthy: !!(status && status.healthy === true),
    services_live: Number.isFinite(ep.payable) ? ep.payable : null,
    services_listed: Number.isFinite(ep.advertised) ? ep.advertised : null,
    paid_calls: Number.isFinite(st.receipts) ? st.receipts : null,
    // "Outside" as the rail counts it (payer is not an operator wallet). When the split was read, its own total is used so
    // the three parts below always sum to this figure.
    outside_calls: sp ? sp.total : Number.isFinite(st.external_receipts) ? st.external_receipts : null,
    outside_automated_calls: sp ? sp.automated : null,
    outside_own_agent_calls: sp ? sp.own_agents : null,
    outside_other_calls: sp ? sp.other : null,
    mcp_requests: mcp && Number.isFinite(mcp.calls) ? mcp.calls : null,
    mcp_version: mcp && typeof mcp.version === "string" ? mcp.version.slice(0, 20) : null,
    monitored_since: status && typeof status.watching_since === "string" ? status.watching_since.slice(0, 30) : null,
    checked_at: status && typeof status.checked_at === "string" ? status.checked_at.slice(0, 30) : null,
  };
}

export async function fetchRail(fetchFn = fetch, split = null) {
  const get = async (path) => {
    try {
      const r = await fetchFn(RAIL + path, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "unykorn-site/1" } });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  };
  const [health, status, receipts, mcp] = await Promise.all([get("/health"), get("/status"), get("/receipts?limit=1"), get("/mcp")]);
  return shapeRail({ health, status, receipts, mcp, split });
}
