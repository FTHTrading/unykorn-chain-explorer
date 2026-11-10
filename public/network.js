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
  // Status word -> pill. Only a block of the node's own in the window earns the green.
  function statusPill(s) {
    const cls = s === "proposing" ? "fin" : s === "unknown" || s === "not in set" ? "unk" : "pend";
    return el("span", "st " + cls, s === "proposing" ? "Proposing" : s === "unknown" ? "Could not be read" : s === "not in set" ? "Not a validator" : "In set · no block in window");
  }
  function rolePill(role, source) {
    const span = el("span", "role " + role, role === "validator" ? "Validator" : role === "follower" ? "Follower" : "–");
    if (source === "documented" && role !== "none") span.title = "Live read failed; this is the role at the last check";
    if (source === "documented" && role !== "none") span.append(document.createTextNode(" · documented"));
    return span;
  }

  let seenTop = null;
  function renderChain(c, counts) {
    pill("netPill", c && c.ok, "Live · producing and finalizing", "Network not answering");
    if (counts) {
      const u = counts.uny, e = counts.evm;
      $("sVal").textContent = u.validators != null ? num(u.validators) : num(u.documented);
      $("sValSrc").textContent = u.validators != null ? "read live · Aura + GRANDPA" : "documented " + u.documented_as_of + " · could not be read live just now";
      $("sEvmVal").textContent = e.validators != null ? num(e.validators) : num(e.documented);
      $("sEvmValSrc").textContent = e.validators != null ? "read live · Besu QBFT, chain 37332" : "documented " + e.documented_as_of + " · could not be read live just now";
    }
    if (!c || !c.ok) return;
    setTick("sBest", "#" + num(c.best));
    $("sBestAge").textContent = c.blocks && c.blocks[0] ? "produced " + ago(c.blocks[0].time) : "";
    setTick("sFin", "#" + num(c.finalized));
    $("sLag").textContent = c.lag === 0 ? "in step with the latest block" : c.lag + " block" + (c.lag === 1 ? "" : "s") + " behind the latest";
    $("sTime").textContent = c.avg_block_s != null ? c.avg_block_s + " s" : "–";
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
      const v = el("td"); v.append(el("span", "vdot v" + b.validator)); v.append(document.createTextNode(b.validator ? "Authority " + b.validator : "–")); tr.append(v);
      tr.append(cell(num(b.extrinsics), "r mono"));
      const s = el("td"); s.append(el("span", "st " + (b.finalized ? "fin" : "pend"), b.finalized ? "Finalized" : "Pending")); tr.append(s);
      body.append(tr);
    }
    if (c.blocks && c.blocks[0]) seenTop = c.blocks[0].number;
    $("blocksAt").textContent = "updated " + new Date().toLocaleTimeString();
  }

  // UNY authorities table: one row per live Aura authority, joined to the node that holds its account.
  function renderAuthorities(c, nodes) {
    const vb = $("valRows"); vb.replaceChildren();
    if (!c || !c.ok || !Array.isArray(c.authorities)) { const tr = el("tr"); const td = cell("Authorities could not be read.", "mini"); td.colSpan = 6; tr.append(td); vb.append(tr); return; }
    // Without a live session list the feed cannot say which account sits at which position; say that, not "unmatched".
    const sessionRead = (nodes || []).some((n) => n.uny_source === "live");
    for (let i = 0; i < c.authorities.length; i++) {
      const mine = (c.blocks || []).filter((b) => b.validator === i + 1);
      // The feed matches each node to its session account and gives the node that account's live index.
      const node = (nodes || []).find((n) => n.uny_role === "validator" && n.uny_account && n.uny_index === i) || null;
      const tr = el("tr");
      const n = el("td"); n.append(el("span", "vdot v" + (i + 1))); n.append(document.createTextNode("Authority " + (i + 1))); tr.append(n);
      const acct = node && node.uny_account ? node.uny_account : c.authorities[i];
      const a = cell(short(acct, 8, 6), "mono"); a.title = acct; tr.append(a);
      const matched = !!node && node.region_key !== "unmatched";
      const where = cell(matched ? node.label + " · " + node.provider : sessionRead ? "Not yet matched to a host" : "Could not be read just now"); if (node && node.host) where.title = node.host; tr.append(where);
      const pair = cell(!matched ? (sessionRead ? "not yet matched" : "could not be read just now") : node.uny_key_current ? "Yes · " + String(node.uny_pairing || "").split(" (")[0] : "Key changed since the last check"); if (node && node.uny_pairing) pair.title = node.uny_pairing; tr.append(pair);
      tr.append(cell(num(mine.length), "r mono"));
      tr.append(cell(mine[0] ? "#" + num(mine[0].number) + " · " + ago(mine[0].time) : "–"));
      vb.append(tr);
    }
  }

  // Nodes table grouped by region. Everything here comes from /api/network's nodes array.
  function renderNodes(nodes, regions, counts) {
    const body = $("nodeRows"); body.replaceChildren();
    const groups = (regions || []).concat([{ key: "unmatched", label: "Not yet matched to a host" }]);
    for (const g of groups) {
      const rows = (nodes || []).filter((n) => n.region_key === g.key);
      if (!rows.length) continue;
      const head = el("tr", "region"); const td = cell(g.label + " · " + rows.length + " node" + (rows.length === 1 ? "" : "s")); td.colSpan = 7; head.append(td); body.append(head);
      for (const n of rows) {
        const tr = el("tr");
        const name = cell(n.label || n.name); name.title = n.host || n.name; tr.append(name);
        tr.append(cell(n.provider + " · " + n.region));
        const er = el("td"); er.append(rolePill(n.evm_role, n.evm_source)); if (n.evm_blocks != null) er.append(document.createTextNode(" " + n.evm_blocks + " blk")); tr.append(er);
        const ea = cell(n.evm_address ? short(n.evm_address, 8, 6) : "–", "mono"); ea.title = n.evm_address || ""; tr.append(ea);
        const ur = el("td"); ur.append(rolePill(n.uny_role, n.uny_source)); if (n.uny_blocks != null) ur.append(document.createTextNode(" " + n.uny_blocks + " blk")); tr.append(ur);
        const ua = cell(n.uny_account ? short(n.uny_account, 8, 6) : "–", "mono"); ua.title = n.uny_account || ""; tr.append(ua);
        const st = el("td"); st.append(statusPill(n.status)); tr.append(st);
        body.append(tr);
      }
    }
    if (!body.children.length) { const tr = el("tr"); const td = cell("No node data.", "mini"); td.colSpan = 7; tr.append(td); body.append(tr); }
    const src = (c) => (c.source === "live" ? "live" : "documented " + c.documented_as_of);
    if (counts) $("nodesSrc").textContent = (nodes || []).length + " nodes" + (counts.machines ? " on " + counts.machines + " machines" : "") + " · EVM set " + src(counts.evm) + " · UNY set " + src(counts.uny);
  }

  function renderBatches(rows) {
    const body = $("batchRows"); body.replaceChildren();
    for (const r of rows || []) {
      const tr = el("tr");
      const STREAM = { rail: "Payments (x402 + MPP)", agents: "Agent IDs (ERC-8004)", desk: "Desk records", "truth-ledger-v1": "Witness ledger (genesis402)" };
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
    $("rVal").textContent = r ? "QBFT · " + (r.validators != null ? r.validators + " validators (read live, head #" + num(r.evm_head) + ")" : "validator set could not be read live just now") : "–";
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
      renderChain(d.chain, d.validators);
      renderAuthorities(d.chain, d.nodes);
      renderNodes(d.nodes, d.regions, d.validators);
      renderBatches(d.batches);
      renderRecord(d.record_chain, d.checkpoints);
    } catch (e) {
      pill("netPill", false, "", "Reconnecting…");
    }
  }
  load();
  setInterval(load, 6000);
})();
