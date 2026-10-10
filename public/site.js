(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const LABEL = { desk: "Desk records", rail: "Payments (x402 + MPP)", agents: "Agent IDs (ERC-8004)" };
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  const num = (n) => (n == null ? "–" : Number(n).toLocaleString());
  function when(iso) { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
  function day(iso) { if (!iso) return "–"; const d = new Date(iso); return isNaN(d) ? "–" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
  function short(h) { return h ? h.slice(0, 10) + "…" + h.slice(-6) : ""; }
  function link(href, text) { const a = el("a", "mono", text); a.href = href; a.rel = "noopener"; a.target = "_blank"; return a; }

  async function load() {
    let o;
    try { o = await (await fetch("/api/site", { cache: "no-store" })).json(); } catch (e) { $("livePill").textContent = "Live figures unavailable right now"; return; }
    const r = o.rail || {};
    const allUp = r.rail_up && r.monitor_healthy && o.chain && o.chain.ok;
    const lp = $("livePill"); lp.className = "pill " + (allUp ? "st-OK" : "st-WARN"); lp.textContent = allUp ? "All systems live" : "Some systems need attention";
    $("sServices").textContent = r.services_live != null ? num(r.services_live) : "–";
    $("sServicesSrc").textContent = r.services_listed != null ? "of " + num(r.services_listed) + " listed, checked " + when(r.checked_at) : "";
    $("sCalls").textContent = num(r.paid_calls);
    $("sOutside").textContent = num(r.outside_calls);
    $("sAgents").textContent = num(o.agents_on_base);
    $("sMcp").textContent = num(r.mcp_requests);
    $("sSince").textContent = day(r.monitored_since);

    const cp = $("chainPill"); cp.className = "pill " + (o.chain.ok ? "st-OK" : "st-WARN"); cp.textContent = o.chain.ok ? "Live" : "Needs attention";
    const kv = $("chainKv"); kv.textContent = "";
    const rows = [["Status", o.chain.reason], ["Current block", num(o.chain.height)], ["Batches written", num(o.chain.batches)]];
    if (o.latest_checkpoint) rows.push(["Latest Base checkpoint", link("https://basescan.org/tx/" + o.latest_checkpoint.base_tx, short(o.latest_checkpoint.base_tx))]);
    rows.forEach(([k, v]) => { kv.appendChild(el("dt", null, k)); const dd = el("dd", "mono"); if (typeof v === "string") dd.textContent = v; else dd.appendChild(v); kv.appendChild(dd); });

    const u = o.uny || {};
    const up = $("unyPill"); up.className = "pill " + (u.ok ? "st-OK" : "st-WARN"); up.textContent = u.ok ? "Beta · live" : "Beta · not answering";
    const ukv = $("unyKv"); ukv.textContent = "";
    if (u.ok) [["Network", u.chain], ["Latest block", num(u.best)], ["Finalized block", num(u.finalized)], ["Connected peers", num(u.peers)], ["Fee coin", u.token], ["Runtime", u.runtime + " v" + u.spec_version], ["Genesis", short(u.genesis)]]
      .forEach(([k, v]) => { ukv.appendChild(el("dt", null, k)); ukv.appendChild(el("dd", "mono", String(v))); });
  }

  async function sha256Hex(bytes) { const d = await crypto.subtle.digest("SHA-256", bytes); return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join(""); }
  function hexBytes(h) { const out = new Uint8Array(h.length / 2); for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16); return out; }
  async function merkleRoot(leaves) {
    let level = leaves.slice();
    while (level.length > 1) {
      const next = [];
      for (let i = 0; i < level.length; i += 2) { const c = new Uint8Array(64); c.set(hexBytes(level[i])); c.set(hexBytes(level[i + 1] || level[i]), 32); next.push(await sha256Hex(c)); }
      level = next;
    }
    return level[0];
  }

  $("verifyForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const out = $("verifyOut"); out.textContent = "";
    const ref = $("ref").value.trim();
    if (!ref) { out.appendChild(el("span", "bad", "Enter a receipt id first.")); return; }
    out.appendChild(el("span", null, "Checking…"));
    try {
      const r = await (await fetch("/api/verify?ref=" + encodeURIComponent(ref))).json();
      out.textContent = "";
      if (r.error) { out.appendChild(el("span", "bad", r.error)); return; }
      if (!r.found) { out.appendChild(el("span", "bad", "Not found. New payments are recorded within 15 minutes; check the id and try again.")); return; }
      const a = r.anchor;
      const where = (LABEL[a.stream] || a.stream) + " batch #" + a.seq + " (" + a.count + " records), block " + num(a.block) + ", " + when(a.at) + ".";
      if (!r.leaves) { out.appendChild(el("span", "ok", "Recorded")); out.appendChild(el("span", null, where)); return; }
      const root = await merkleRoot(r.leaves);
      const ok = root === a.root && r.leaves[r.index] === r.leaf;
      out.appendChild(el("span", ok ? "ok" : "bad", ok ? "Verified: this payment is part of the batch written to UnyKorn Chain." : "Mismatch: the rebuilt fingerprint does not match the batch."));
      out.appendChild(el("span", null, where));
      if (r.ref_type === "receipt" && /^g402-/.test(r.ref_id)) { const p = el("span"); p.appendChild(document.createTextNode("The signed receipt itself: ")); p.appendChild(link("https://twin.unykorn.org/receipts/" + encodeURIComponent(r.ref_id), r.ref_id)); out.appendChild(p); }
    } catch (err) { out.textContent = ""; out.appendChild(el("span", "bad", "The check could not run just now. Try again in a minute.")); }
  });

  load();
  setInterval(load, 60000);
})();
