(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const num = (n) => (n == null ? "–" : Number(n).toLocaleString());
  const short = (h, a = 10, b = 6) => (h ? h.slice(0, a) + "…" + h.slice(-b) : "–");
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function cell(text, cls) { return el("td", cls, text); }
  function empty(body, cols, text) { body.replaceChildren(); const tr = el("tr"); const td = cell(text, "mini"); td.colSpan = cols; tr.append(td); body.append(tr); }
  const KIND = { 1: "Template", 2: "Agreement", 3: "Clause" };
  const NAMES = { "legal-x": "Legal-X catalog" };

  const lane = decodeURIComponent(location.pathname.replace(/^\/lane\//, "").replace(/\/$/, ""));
  const title = NAMES[lane] || "Lane " + lane;
  document.title = "UnyKorn Chain · " + title;
  $("laneTitle").textContent = title;

  function itemLink(hex) { const td = el("td"); const a = el("a", "mono", short(hex, 12, 8)); a.href = "/item/" + hex; a.title = hex; td.append(a); return td; }

  function render(s) {
    const pill = $("laneState");
    pill.textContent = s.label;
    pill.className = "pill " + (s.label === "EMPTY" ? "st-BUILD" : "st-OK");
    $("laneLede").textContent = s.label === "REGISTERED (items)"
      ? "Items in this lane are registered on UnyKorn Chain. The counts below are read from the public ledger mirror; open any item to check it against the chain yourself."
      : s.label === "ANCHORED (fingerprints)"
        ? "The registry items are not live yet. Until they are, the catalog is visible as anchored batches of fingerprints: proof that these documents existed, not a registry of them."
        : "Nothing has been recorded in this lane yet.";

    const total = Object.values(s.agreements).reduce((a, b) => a + b, 0);
    $("cTemplates").textContent = num(s.templates);
    $("cAgreements").textContent = num(total);
    $("cExecuted").textContent = num(s.agreements.executed);
    $("cConsents").textContent = num(s.consents);
    $("cSales").textContent = num(s.sales);
    $("cAnchors").textContent = num(s.anchors);
    $("cFp").textContent = s.anchors ? num(s.fingerprints) + " fingerprints in total" : "none yet";

    const sb = $("statusRows"); sb.replaceChildren();
    for (const [k, n] of Object.entries(s.agreements)) {
      const tr = el("tr"); tr.append(cell(k.charAt(0).toUpperCase() + k.slice(1))); tr.append(cell(num(n), "r mono")); sb.append(tr);
    }
    $("statusAt").textContent = "read " + new Date().toLocaleTimeString();

    const ib = $("itemRows");
    if (!s.newest.length) empty(ib, 4, "No registered items yet.");
    else {
      ib.replaceChildren();
      for (const r of s.newest) {
        const tr = el("tr");
        tr.append(itemLink(r.item));
        tr.append(cell(KIND[r.kind] || "Kind " + r.kind));
        tr.append(cell("#" + num(r.block), "r mono"));
        const t = cell(short(r.tx), "mono"); t.title = r.tx; tr.append(t);
        ib.append(tr);
      }
    }

    const bb = $("batchRows");
    if (!s.batches.length) empty(bb, 6, "No anchored batches yet.");
    else {
      bb.replaceChildren();
      for (const b of s.batches) {
        const tr = el("tr");
        tr.append(cell("#" + num(b.seq), "r mono"));
        tr.append(cell(num(b.count), "r mono"));
        const root = cell(short(b.root), "mono"); root.title = b.root; tr.append(root);
        tr.append(cell("#" + num(b.block), "r mono"));
        const t = cell(short(b.tx), "mono"); t.title = b.tx; tr.append(t);
        tr.append(cell(b.at ? b.at.replace("T", " ").replace(/:\d\d(\.\d+)?Z?$/, " UTC") : "–"));
        bb.append(tr);
      }
    }
  }

  async function load() {
    try {
      const r = await fetch("/api/lane/" + encodeURIComponent(lane), { cache: "no-store" });
      if (!r.ok) throw new Error("status " + r.status);
      render(await r.json());
    } catch (e) {
      const pill = $("laneState"); pill.textContent = "Not available"; pill.className = "pill st-DOWN";
      $("laneLede").textContent = "The ledger mirror did not answer. Try again in a moment.";
    }
  }
  load();
  setInterval(load, 30000);
})();
