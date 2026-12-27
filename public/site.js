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


  async function verifyPath(leaf, path) {
    let h = leaf;
    for (const step of path) { const c = new Uint8Array(64); if (step.side === "right") { c.set(hexBytes(h)); c.set(hexBytes(step.hash), 32); } else { c.set(hexBytes(step.hash)); c.set(hexBytes(h), 32); } h = await sha256Hex(c); }
    return h;
  }
  async function renderVerify(out, r) {
    out.textContent = "";
    if (r.error) { out.appendChild(el("span", "bad", r.error)); return; }
    if (!r.found) { out.appendChild(el("span", "bad", "Not found. New payments are recorded within 15 minutes; check the id and try again.")); return; }
    let allOk = true;
    const lines = [];
    for (const rec of r.records) {
      const a = rec.anchor;
      const where = rec.chain + ": batch #" + a.seq + " (" + a.count + " records), block " + num(a.block) + ", " + when(a.at);
      if (!rec.path) { lines.push(["ok", "Recorded on " + where]); continue; }
      const ok = (await verifyPath(rec.leaf, rec.path)) === a.root;
      allOk = allOk && ok;
      lines.push([ok ? "ok" : "bad", (ok ? "Verified on " : "Mismatch on ") + where]);
    }
    out.appendChild(el("span", allOk ? "ok" : "bad", allOk ? "Verified: this record's fingerprint is part of the batches written to " + r.records.map((x) => x.chain).join(" and ") + "." : "Mismatch: a rebuilt fingerprint does not match its batch."));
    lines.forEach(([cls, t]) => out.appendChild(el("span", null, t)));
    if (r.ref_type === "receipt" && /^g402-/.test(r.ref_id)) { const p = el("span"); p.appendChild(document.createTextNode("The signed receipt itself: ")); p.appendChild(link("https://twin.unykorn.org/receipts/" + encodeURIComponent(r.ref_id), r.ref_id)); out.appendChild(p); }
  }
  $("verifyForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const out = $("verifyOut"); out.textContent = "";
    const ref = $("ref").value.trim();
    if (!ref) { out.appendChild(el("span", "bad", "Enter a receipt id first.")); return; }
    out.appendChild(el("span", null, "Checking…"));
    try { await renderVerify(out, await (await fetch("/api/verify?ref=" + encodeURIComponent(ref), { cache: "no-store" })).json()); }
    catch (err) { out.textContent = ""; out.appendChild(el("span", "bad", "The check could not run just now. Try again in a minute.")); }
  });

  async function loadListings() {
    try {
      const l = await (await fetch("/api/listings", { cache: "no-store" })).json();
      if (l.npm) { $("npmV").textContent = l.npm.version ? "v" + l.npm.version : "npm"; $("npmMonth").textContent = num(l.npm.downloads_month); $("npmWeek").textContent = num(l.npm.downloads_week); }
      if (l.mcp_registry) { $("regV").textContent = l.mcp_registry.listed ? "Listed" + (l.mcp_registry.latest_version ? " · v" + l.mcp_registry.latest_version : "") : "Checking"; }
      const badge = (id, ok, text) => { const e = $(id); if (!e) return; e.textContent = ok ? (text || "Listed") : "Link"; e.className = "pill " + (ok ? "st-OK" : "st-BUILD"); };
      if (l.smithery) { badge("smV", l.smithery.listed, l.smithery.remote ? "Listed · hosted" : "Listed"); $("smTools").textContent = num(l.smithery.tools); }
      if (l.glama) badge("glV", l.glama.listed);
      if (l.github) { const k = l.github.agent_kit || {}, p = l.github.plugins || {}; badge("ghV", k.listed && p.listed, "Public"); if (k.license && k.license !== "NOASSERTION") $("ghLic").textContent = k.license; }
      if (l.x402scan) badge("xsV", l.x402scan.listed);
      if (l.scan8004) badge("esV", l.scan8004.listed);
      if (l.payapi) badge("paV", l.payapi.listed, "Listed · verified");
      if (l.bazaar) { $("bzOurs").textContent = num(l.bazaar.our_listed); $("bzAll").textContent = num(l.bazaar.total_resources); $("bzSellers").textContent = num(l.bazaar.total_sellers); $("bzWhen").textContent = l.bazaar.measured_at ? "Measured by our monitor " + when(l.bazaar.measured_at) + "." : ""; }
    } catch (e) {}
  }

  function ago(iso) { if (!iso) return ""; const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)); return s < 90 ? s + " s ago" : s < 5400 ? Math.round(s / 60) + " min ago" : Math.round(s / 3600) + " h ago"; }
  let lastUny = null;
  async function loadLive() {
    try {
      const l = await (await fetch("/api/live", { cache: "no-store" })).json();
      const up = l.uny && Number.isFinite(l.uny.best);
      $("lvDot").className = "dot" + (up ? " on" : "");
      $("lvAt").textContent = "updated " + new Date(l.generated_at).toLocaleTimeString();
      if (up) {
        const b = $("lvUny"); b.textContent = "#" + num(l.uny.best);
        if (lastUny != null && l.uny.best > lastUny) { b.classList.add("tick"); setTimeout(() => b.classList.remove("tick"), 1200); }
        lastUny = l.uny.best; $("lvUnyFin").textContent = "finalized #" + num(l.uny.finalized) + " · new block every ~6 s";
      } else { $("lvUny").textContent = "–"; $("lvUnyFin").textContent = "not answering"; }
      if (l.record) { $("lvRec").textContent = l.record.height != null ? "#" + num(l.record.height) : "–"; $("lvRecAt").textContent = l.record.reported_at ? "reported " + ago(l.record.reported_at) + " · every 15 min" : ""; }
      const a = (l.anchors || [])[0];
      if (a) { $("lvAnc").textContent = a.count + " records → " + a.chain; $("lvAncAt").textContent = a.stream + " #" + a.seq + " · " + ago(a.at); }
      const ul = $("lvFeed"); ul.replaceChildren();
      for (const r of l.receipts || []) {
        const li = el("li");
        li.append(el("span", r.class === "outside" ? "tago" : "tagt", r.class === "outside" ? "outside wallet" : r.class === "test" ? "UnyKorn test" : r.class === "automated" ? "automated buyer" : "unlabelled"));
        li.append(el("b", "mono", r.service || "call"));
        li.append(el("span", "mono", r.amount_usd != null ? "$" + r.amount_usd : ""));
        li.append(el("span", "mini", ago(r.at)));
        if (r.tx && /^base/.test(r.rail || "")) li.append(link("https://basescan.org/tx/" + r.tx, "on Base ↗")); else if (r.tx && /^polygon/.test(r.rail || "")) li.append(link("https://polygonscan.com/tx/" + r.tx, "on Polygon ↗"));
        ul.append(li);
      }
      if (!ul.children.length) ul.append(el("li", "mini", "No recent paid calls to show."));
    } catch (e) { $("lvDot").className = "dot"; $("lvAt").textContent = "reconnecting…"; }
  }

  loadLive();
  setInterval(loadLive, 6000);
  load();
  loadListings();
  setInterval(load, 60000);
  setInterval(loadListings, 600000);
})();
