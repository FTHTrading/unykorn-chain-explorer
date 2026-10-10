// Where UnyKorn / Genesis402 is listed across the AI-agent ecosystem, with live figures from each source's public API.
export const LINKS = {
  npm: "https://www.npmjs.com/package/genesis402-mcp",
  mcpRegistry: "https://registry.modelcontextprotocol.io/v0/servers?search=io.github.FTHTrading/genesis402-mcp",
  smithery: "https://smithery.ai/servers/kevanbtc/genesis402-mcp",
  glama: "https://glama.ai/mcp/servers/FTHTrading/genesis402-agent-kit",
  payapi: "https://payapi.market/api/genesis402-address-check",
  github: "https://github.com/FTHTrading/genesis402-agent-kit",
  plugins: "https://github.com/FTHTrading/genesis402-plugins",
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

// A listing page counts as live only when it answers 200 right now.
async function alive(fetchFn, url, timeout = 8000) {
  try { const r = await fetchFn(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(timeout), headers: { "user-agent": "Mozilla/5.0 (compatible; unykorn-site/1)" } }); return r.status === 200; } catch { return false; }
}

export async function fetchListings(fetchFn = fetch) {
  const get = async (url, timeout = 8000) => {
    try { const r = await fetchFn(url, { signal: AbortSignal.timeout(timeout), headers: { "user-agent": "unykorn-site/1" } }); return r.ok ? await r.json() : null; } catch { return null; }
  };
  const [latest, week, month, registry, status, smithery, kit, plugins, glamaUp, x402scanUp, scan8004Up, payapiUp] = await Promise.all([
    get("https://registry.npmjs.org/genesis402-mcp/latest"),
    get("https://api.npmjs.org/downloads/point/last-week/genesis402-mcp"),
    get("https://api.npmjs.org/downloads/point/last-month/genesis402-mcp"),
    get("https://registry.modelcontextprotocol.io/v0/servers/io.github.FTHTrading%2Fgenesis402-mcp/versions", 10000).then((r) => r || get("https://registry.modelcontextprotocol.io/v0/servers/io.github.FTHTrading%2Fgenesis402-mcp/versions", 10000)),
    get("https://twin.unykorn.org/status"),
    get("https://registry.smithery.ai/servers/kevanbtc/genesis402-mcp"),
    get("https://api.github.com/repos/FTHTrading/genesis402-agent-kit"),
    get("https://api.github.com/repos/FTHTrading/genesis402-plugins"),
    alive(fetchFn, LINKS.glama),
    alive(fetchFn, LINKS.x402scan),
    alive(fetchFn, LINKS.scan8004),
    alive(fetchFn, LINKS.payapi),
  ]);
  const regVersions = ((registry && registry.servers) || []).map((s) => (s.server || s).version);
  const ms = status && status.market_standing;
  const repo = (r) => r && r.html_url ? { listed: true, license: (r.license && r.license.spdx_id) || null, pushed_at: r.pushed_at || null } : { listed: false, license: null, pushed_at: null };
  return {
    npm: { version: latest && latest.version || null, downloads_week: week && Number.isFinite(week.downloads) ? week.downloads : null, downloads_month: month && Number.isFinite(month.downloads) ? month.downloads : null },
    mcp_registry: { listed: regVersions.length > 0, latest_version: maxVersion(regVersions) },
    smithery: { listed: !!(smithery && smithery.qualifiedName), tools: smithery && Array.isArray(smithery.tools) ? smithery.tools.length : null, remote: smithery ? !!smithery.remote : null },
    glama: { listed: glamaUp },
    github: { agent_kit: repo(kit), plugins: repo(plugins) },
    x402scan: { listed: x402scanUp },
    scan8004: { listed: scan8004Up },
    payapi: { listed: payapiUp },
    bazaar: ms ? { our_listed: ms.our_listed ?? null, total_resources: ms.total_resources ?? null, total_sellers: ms.total_sellers ?? null, measured_at: ms.measured_at || null } : null,
    links: LINKS,
  };
}
