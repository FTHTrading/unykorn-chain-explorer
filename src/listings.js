// Where UnyKorn / Genesis402 is listed across the AI-agent ecosystem, with live figures from each source's public API.
export const LINKS = {
  npm: "https://www.npmjs.com/package/genesis402-mcp",
  mcpRegistry: "https://registry.modelcontextprotocol.io/v0/servers?search=io.github.FTHTrading/genesis402-mcp",
  smithery: "https://smithery.ai/servers/kevanbtc/genesis402-mcp",
  github: "https://github.com/FTHTrading/genesis402-agent-kit",
  mcpEndpoint: "https://twin.unykorn.org/mcp",
  bazaar: "https://api.cdp.coinbase.com/platform/v2/x402/discovery/resources",
  x402scan: "https://www.x402scan.com/server/twin.unykorn.org",
  agents: "https://twin.unykorn.org/agents",
  scan8004: "https://8004scan.io/agents/base/95721",
  catalog: "https://twin.unykorn.org/catalog",
  x402: "https://twin.unykorn.org/.well-known/x402",
};

// Highest semantic version in a list of "a.b.c" strings.
export function maxVersion(versions) {
  const parse = (v) => String(v).split(".").map((n) => parseInt(n, 10) || 0);
  return versions.filter(Boolean).sort((a, b) => {
    const x = parse(a), y = parse(b);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  }).pop() || null;
}

export async function fetchListings(fetchFn = fetch) {
  const get = async (url, timeout = 8000) => {
    try { const r = await fetchFn(url, { signal: AbortSignal.timeout(timeout), headers: { "user-agent": "unykorn-site/1" } }); return r.ok ? await r.json() : null; } catch { return null; }
  };
  const [latest, week, month, registry, status] = await Promise.all([
    get("https://registry.npmjs.org/genesis402-mcp/latest"),
    get("https://api.npmjs.org/downloads/point/last-week/genesis402-mcp"),
    get("https://api.npmjs.org/downloads/point/last-month/genesis402-mcp"),
    get("https://registry.modelcontextprotocol.io/v0/servers?search=io.github.FTHTrading/genesis402-mcp", 15000),
    get("https://twin.unykorn.org/status"),
  ]);
  const regVersions = ((registry && registry.servers) || []).map((s) => (s.server || s).version);
  const ms = status && status.market_standing;
  return {
    npm: { version: latest && latest.version || null, downloads_week: week && Number.isFinite(week.downloads) ? week.downloads : null, downloads_month: month && Number.isFinite(month.downloads) ? month.downloads : null },
    mcp_registry: { listed: regVersions.length > 0, latest_version: maxVersion(regVersions) },
    bazaar: ms ? { our_listed: ms.our_listed ?? null, total_resources: ms.total_resources ?? null, total_sellers: ms.total_sellers ?? null, measured_at: ms.measured_at || null } : null,
    links: LINKS,
  };
}
