(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const num = (n) => (n == null ? "–" : Number(n).toLocaleString());
  const short = (h, a = 10, b = 6) => (h ? h.slice(0, a) + "…" + h.slice(-b) : "–");
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function ago(iso) {
    if (!iso) return "–";
    const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    return s < 60 ? s + " s ago" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 172800 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " d ago";
  }
  function cell(text, cls) { return el("td", cls, text); }
  function linkCell(href, text, cls) { const td = el("td", cls); const a = el("a", "mono", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; td.append(a); return td; }
  function pill(id, ok, okText, badText) { const p = $(id); p.textContent = ok ? okText : badText; p.className = "pill " + (ok ? "st-OK" : "st-DOWN"); }
  function setTick(id, text) { const b = $(id); if (b.textContent !== text && b.textContent !== "–") { b.classList.add("tick"); setTimeout(() => b.classList.remove("tick"), 1200); } b.textContent = text; }

  let seenTop = null;
  function renderChain(c) {
    pill("netPill", c && c.ok, "Live · producing and finalizing", "Network not answering");
    if (!c || !c.ok) return;
    setTick("sBest", "#" + num(c.best));
    $("sBestAge").textContent = c.blocks && c.blocks[0] ? "produced " + ago(c.blocks[0].time) : "";
    setTick("sFin", "#" + num(c.finalized));
    $("sLag").textContent = c.lag === 0 ? "in step with the latest block" : c.lag + " block" + (c.lag === 1 ? "" : "s") + " behind the latest";
    $("sTime").textContent = c.avg_block_s != null ? c.avg_block_s + " s" : "–";
    $("sVal").textContent = num(c.validators);
    $("sPeers").textContent = num(c.peers);
    $("sRt").textContent = c.runtime + " v" + c.spec_version;
    $("sTok").textContent = "native coin " + c.token + " · " + c.decimals + " decimals";
    $("dName").textContent = c.name;
    $("dTok").textContent = c.token + " (" + c.decimals + " decimals)";
    $("dGen").textContent = short(c.genesis, 12, 8);
    $("dGen").title = c.genesis;

    const body = $("blockRows"); body.replaceChildren();
    for (const b of c.blocks || []) {
      const tr = el("tr");
      if (seenTop != null && b.number > seenTop) tr.className = "fresh";
      tr.append(cell("#" + num(b.number), "mono"));
      const h = cell(short(b.hash), "mono"); h.title = b.hash; tr.append(h);
      tr.append(cell(ago(b.time)));
      const v = el("td"); v.append(el("span", "vdot v" + b.validator)); v.append(document.createTextNode(b.validator ? "Validator " + b.validator : "–")); tr.append(v);
      tr.append(cell(num(b.extrinsics), "r mono"));
      const s = el("td"); s.append(el("span", "st " + (b.finalized ? "fin" : "pend"), b.finalized ? "Finalized" : "Pending")); tr.append(s);
      body.append(tr);
    }
    if (c.blocks && c.blocks[0]) seenTop = c.blocks[0].number;
    $("blocksAt").textContent = "updated " + new Date().toLocaleTimeString();

    const vb = $("valRows"); vb.replaceChildren();
    for (let i = 1; i <= c.validators; i++) {
      const mine = (c.blocks || []).filter((b) => b.validator === i);
      const tr = el("tr");
      const n = el("td"); n.append(el("span", "vdot v" + i)); n.append(document.createTextNode("Validator " + i)); tr.append(n);
      tr.append(cell("Block producer and finality voter"));
      tr.append(cell("UnyKorn LLC"));
      tr.append(cell(num(mine.length), "r mono"));
      tr.append(cell(mine[0] ? "#" + num(mine[0].number) + " · " + ago(mine[0].time) : "–"));
      vb.append(tr);
    }
  }

  function renderBatches(rows) {
    const body = $("batchRows"); body.replaceChildren();
    for (const r of rows || []) {
      const tr = el("tr");
      const STREAM = { rail: "Payments (x402 + MPP)", agents: "Agent IDs (ERC-8004)", desk: "Desk records" };
      const key = String(r.stream).replace(/^uny:/, "");
      tr.append(cell(STREAM[key] || key));
      tr.append(cell("#" + num(r.seq), "r mono"));
      tr.append(cell(num(r.count), "r mono"));
      tr.append(cell(r.block != null ? "#" + num(r.block) : "–", "r mono"));
      const x = cell(short(r.tx), "mono"); x.title = r.tx || ""; tr.append(x);
      tr.append(cell(ago(r.at)));
      body.append(tr);
    }
    if (!body.children.length) { const tr = el("tr"); const td = cell("No batches yet.", "mini"); td.colSpan = 6; tr.append(td); body.append(tr); }
  }

  function renderRecord(r, cps) {
    pill("recPill", r && r.ok, "Recording", r && r.reason ? r.reason : "Not reporting");
    $("rHeight").textContent = r && r.height != null ? "#" + num(r.height) + (r.reported_at ? " · reported " + ago(r.reported_at) : "") : "–";
    $("rReg").textContent = r && r.registry ? r.registry : "–";
    const body = $("cpRows"); body.replaceChildren();
    for (const c of cps || []) {
      const tr = el("tr");
      tr.append(cell("#" + num(c.block), "r mono"));
      tr.append(linkCell("https://basescan.org/tx/" + c.base_tx, short(c.base_tx) + " ↗"));
      tr.append(cell("#" + num(c.base_block), "r mono"));
      tr.append(cell(ago(c.at)));
      body.append(tr);
    }
    if (!body.children.length) { const tr = el("tr"); const td = cell("No checkpoints yet.", "mini"); td.colSpan = 4; tr.append(td); body.append(tr); }
  }

  async function load() {
    try {
      const d = await (await fetch("/api/network", { cache: "no-store" })).json();
      renderChain(d.chain);
      renderBatches(d.batches);
      renderRecord(d.record_chain, d.checkpoints);
    } catch (e) {
      pill("netPill", false, "", "Reconnecting…");
    }
  }
  load();
  setInterval(load, 6000);
})();
