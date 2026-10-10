// Live rail figures for the public site, read from the rail's own public endpoints. Only counts and states leave here.
export const RAIL = "https://twin.unykorn.org";

export function shapeRail({ health, status, receipts, mcp }) {
  const st = (receipts && receipts.stats) || {};
  const ep = (status && status.endpoints) || {};
  return {
    rail_up: !!(health && health.status === "ok"),
    monitor_healthy: !!(status && status.healthy === true),
    services_live: Number.isFinite(ep.payable) ? ep.payable : null,
    services_listed: Number.isFinite(ep.advertised) ? ep.advertised : null,
    paid_calls: Number.isFinite(st.receipts) ? st.receipts : null,
    outside_calls: Number.isFinite(st.external_receipts) ? st.external_receipts : null,
    mcp_requests: mcp && Number.isFinite(mcp.calls) ? mcp.calls : null,
    mcp_version: mcp && typeof mcp.version === "string" ? mcp.version.slice(0, 20) : null,
    monitored_since: status && typeof status.watching_since === "string" ? status.watching_since.slice(0, 30) : null,
    checked_at: status && typeof status.checked_at === "string" ? status.checked_at.slice(0, 30) : null,
  };
}

export async function fetchRail(fetchFn = fetch) {
  const get = async (path) => {
    try {
      const r = await fetchFn(RAIL + path, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "unykorn-site/1" } });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  };
  const [health, status, receipts, mcp] = await Promise.all([get("/health"), get("/status"), get("/receipts?limit=1"), get("/mcp")]);
  return shapeRail({ health, status, receipts, mcp });
}
