// Live strip for chain.unykorn.ai: chain heads, latest fingerprints on chain and the latest paid receipts.
// Receipts are labelled honestly: anything the rail classes as internal is shown as "UnyKorn test", never as a customer.
// Wallets that pay every seller on the market once to map it (revenue forensics 2026-10-10). Matched on the feed's
// shortened form "0xabcd…wxyz" by prefix (and suffix where known). They are shown as automated buyers, not customers.
export const CRAWLERS = [["0xec2a", "d034"], ["0xc9c7", "1670"], ["0x4c29", "9499"], ["0x6a0b", null]];
export function isCrawler(payer) {
  const p = String(payer || "").toLowerCase();
  return CRAWLERS.some(([pre, suf]) => p.startsWith(pre) && (!suf || p.endsWith(suf)));
}
export function classOf(payerClass, payer) {
  const c = String(payerClass || "").toLowerCase();
  if (!c) return "unknown";
  if (c.startsWith("internal") || c.includes("tester") || c.includes("operator")) return "test";
  if (isCrawler(payer)) return "automated";
  return "outside";
}

export function shapeReceipts(feed, limit = 6) {
  const rows = (feed && Array.isArray(feed.receipts) ? feed.receipts : []).slice(0, limit);
  return rows.map((r) => ({
    at: typeof r.at === "string" ? r.at.slice(0, 30) : null,
    service: typeof r.task === "string" ? r.task.slice(0, 40) : null,
    amount_usd: Number.isFinite(r.amount_usd) ? r.amount_usd : null,
    rail: typeof r.rail === "string" ? r.rail.slice(0, 20) : null,
    tx: typeof r.tx_hash === "string" && /^0x[0-9a-f]{64}$/i.test(r.tx_hash) ? r.tx_hash : null,
    class: classOf(r.payer_class, r.payer),
    receipt_id: typeof r.receipt_id === "string" ? r.receipt_id.slice(0, 40) : null,
  }));
}

export function shapeAnchors(rows) {
  return (rows || []).map((a) => ({
    stream: a.stream, seq: a.seq, count: a.count, at: a.at,
    chain: String(a.stream || "").startsWith("uny:") ? "UnyKorn Chain" : "Record chain",
    tx: a.tx,
  }));
}
