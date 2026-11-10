// chain.unykorn.ai home tiles. ES module: runs in the browser and under node:test (test/home.test.mjs).
// A failed or missing read is shown as "unavailable", or as the last good value labelled "last verified <time>";
// it is never shown as 0. Paid calls: the headline is calls from outside wallets that are neither catalog crawlers nor our
// own wallets; the crawler calls and the total including our own test calls are named beside it. When that split could
// not be read, the rail's own "outside" figure is shown and the label says it includes the crawlers.
export const UNAVAILABLE = "unavailable";

const fin = (n) => typeof n === "number" && Number.isFinite(n);
const num = (n) => (fin(n) ? n.toLocaleString("en-US") : UNAVAILABLE);
export function utc(iso) {
  const d = new Date(iso);
  return isNaN(d) ? null : d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

// live: /api/live body (or null on a failed read). last: { best, at } from the previous good read, or null.
export function blockTile(live, last, nowIso) {
  const u = live && live.uny;
  if (u && fin(u.best)) {
    const fz = fin(u.finalized) ? "finalized #" + num(u.finalized) + " · " : "";
    return { value: "#" + num(u.best), sub: fz + "every ~6 s", ok: true, best: u.best, at: nowIso };
  }
  if (last && fin(last.best)) return { value: "#" + num(last.best), sub: "last verified " + (utc(last.at) || UNAVAILABLE), ok: false };
  return { value: UNAVAILABLE, sub: "UnyKorn Chain did not answer this read", ok: false };
}

const asOf = (r) => (r && utc(r.checked_at) ? " · as of " + utc(r.checked_at) : "");

// site: /api/site body (or null on a failed read).
export function callsTile(site) {
  const r = site && site.rail;
  if (!r || (!fin(r.outside_calls) && !fin(r.paid_calls))) return { value: UNAVAILABLE, sub: "the rail did not answer this read" };
  if (fin(r.outside_other_calls) && fin(r.outside_automated_calls)) {
    return { value: num(r.outside_other_calls), sub: "from outside wallets · " + num(r.outside_automated_calls) + " more from automated catalog crawlers · " + num(r.paid_calls) + " in all, including our own test calls" + asOf(r) };
  }
  return { value: num(r.outside_calls), sub: "outside, automated catalog crawlers included · all, including our own test calls " + num(r.paid_calls) + asOf(r) };
}

export function servicesTile(site) {
  const r = site && site.rail;
  if (!r || !fin(r.services_live)) return { value: UNAVAILABLE, sub: "the rail did not answer this read" };
  return { value: num(r.services_live), sub: "for apps and AI agents" + asOf(r) };
}

function start(doc) {
  const $ = (id) => doc.getElementById(id);
  const put = (vId, sId, t) => { const v = $(vId), s = $(sId); if (v) v.textContent = t.value; if (s) s.textContent = t.sub; };
  const getJson = async (path) => { try { const r = await fetch(path, { cache: "no-store" }); return r.ok ? await r.json() : null; } catch { return null; } };
  let last = null;
  async function live() {
    const t = blockTile(await getJson("/api/live"), last, new Date().toISOString());
    const prev = last && last.best;
    put("hBlock", "hBlockSub", t);
    if (t.ok) {
      if (prev != null && t.best > prev) { const b = $("hBlock"); b.classList.add("tick"); setTimeout(() => b.classList.remove("tick"), 1200); }
      last = { best: t.best, at: t.at };
    }
  }
  async function site() {
    const s = await getJson("/api/site");
    put("hCalls", "hCallsSub", callsTile(s));
    put("hServices", "hServicesSub", servicesTile(s));
  }
  live(); site();
  setInterval(live, 6000);
  setInterval(site, 60000);
}

if (typeof document !== "undefined") start(document);
