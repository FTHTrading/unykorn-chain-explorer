// UnyKorn-branded status badges (SVG) built from live figures, plus official third-party badges served from our own
// origin so the site CSP stays 'self'-only. Badges are embeddable in READMEs, decks and partner sites.
const INK = "#0e1621", ORANGE = "#d9631f", OK = "#128a66", VOLT = "#2f7bff", MUTED = "#56637a";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Approximate text width for 11px sans: narrow glyphs count less.
export function textWidth(s) {
  let w = 0;
  for (const ch of String(s)) w += /[il.,:;|!' ]/.test(ch) ? 3.4 : /[mwMW@]/.test(ch) ? 9.5 : /[A-Z0-9#$%&]/.test(ch) ? 7.4 : 6.4;
  return Math.ceil(w);
}

export function badgeSvg(label, value, color = OK) {
  const l = String(label), v = String(value);
  const lw = textWidth(l) + 30, vw = textWidth(v) + 16, w = lw + vw;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${esc(l)}: ${esc(v)}"><title>${esc(l)}: ${esc(v)}</title>` +
    `<clipPath id="r"><rect width="${w}" height="20" rx="4"/></clipPath><g clip-path="url(#r)">` +
    `<rect width="${lw}" height="20" fill="${INK}"/><rect x="${lw}" width="${vw}" height="20" fill="${color}"/></g>` +
    // Gate Mark chevron
    `<path d="M7 6 L11 10 L7 14" fill="none" stroke="${ORANGE}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<g fill="#fff" font-family="IBM Plex Sans,Segoe UI,Verdana,sans-serif" font-size="11">` +
    `<text x="${18 + (lw - 22) / 2}" y="14" text-anchor="middle">${esc(l)}</text>` +
    `<text x="${lw + vw / 2}" y="14" text-anchor="middle" font-weight="600">${esc(v)}</text></g></svg>`;
}

const n = (x) => (x == null ? "n/a" : Number(x).toLocaleString("en-US"));

// Our own badges, from the same live figures the site shows.
export const OWN = {
  "services":      (s) => ["live paid services", n(s.rail && s.rail.services_live), OK],
  "paid-calls":    (s) => ["paid calls settled", n(s.rail && s.rail.paid_calls), OK],
  "outside-calls": (s) => ["calls from outside wallets", n(s.rail && s.rail.outside_calls), OK],
  "mcp-requests":  (s) => ["MCP messages since restart", n(s.rail && s.rail.mcp_requests), VOLT],
  "agents":        (s) => ["ERC-8004 agents on Base", n(s.agents_on_base), VOLT],
  "x402":          ()  => ["x402", "USDC on Base", VOLT],
  "record-chain":  (s) => ["record chain", s.chain && s.chain.ok ? "block " + n(s.chain.height) : "check", s.chain && s.chain.ok ? OK : MUTED],
  "unykorn-chain": (s) => ["UnyKorn Chain Beta", s.uny && s.uny.ok ? "finalized " + n(s.uny.finalized) : "check", s.uny && s.uny.ok ? OK : MUTED],
  "monitored":     (s) => ["monitored since", s.rail && s.rail.monitored_since ? String(s.rail.monitored_since).slice(0, 10) : "n/a", MUTED],
};

// Official badges from the listing sites themselves.
export const EXTERNAL = {
  "npm-version":   "https://img.shields.io/npm/v/genesis402-mcp?label=npm&color=d9631f",
  "npm-downloads": "https://img.shields.io/npm/dm/genesis402-mcp?label=downloads&color=128a66",
  "license":       "https://img.shields.io/github/license/FTHTrading/genesis402-agent-kit?color=26324a",
  "glama-score":   "https://glama.ai/mcp/servers/FTHTrading/genesis402-agent-kit/badges/score.svg",
  "mcp-registry":  "https://img.shields.io/badge/MCP%20Registry-listed-128a66",
};

export const BADGE_HEADERS = {
  "content-type": "image/svg+xml; charset=utf-8",
  "cache-control": "public, max-age=300",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
  "x-content-type-options": "nosniff",
  "access-control-allow-origin": "*",
};
