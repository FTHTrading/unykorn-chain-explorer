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
    const cls = s === "proposing" ? "fin" : s === "unknown" ? "unk" : "pend";
    return el("span", "st " + cls, s === "proposing" ? "Proposing" : s === "unknown" ? "Unknown" : "In set · no block in window");
  }
  function rolePill(role, source) {
    const span = el("span", "role " + role, role === "validator" ? "Validator" : role === "follower" ? "Follower" : "–");
    if (source === "documented" && role !== "none") span.title = "From the last verified operations note, not a live read";
    if (source === "documented" && role !== "none") span.append(document.createTextNode(" ·doc"));
    return span;
  }
  const STREAM = { rail: "Payments (x402 + MPP)", agents: "Agent IDs (ERC-8004)", desk: "Desk records", brokers: "Introducer network" };
  const streamName = (s) => STREAM[String(s).replace(/^uny:/, "")] || String(s).replace(/^uny:/, "");
  const chainName = (s) => (String(s).startsWith("uny:") ? "UnyKorn Chain" : "Record chain");

  // Record layer first: totals, latest batch, latest Base checkpoint.
  function renderRecords(r, cps, rc) {
    if (r && r.record_chain && r.uny) {
      setTick("rRecords", num(r.record_chain.records));
      $("rRecordsSrc").textContent = "on the record chain, counted once each · " + num(r.uny.records) + " on UnyKorn Chain";
      setTick("rBatches", num(r.batches_total));
      $("rBatchesSrc").textContent = num(r.record_chain.batches) + " record chain · " + num(r.uny.batches) + " UnyKorn Chain" + (r.first_batch_at ? " · since " + new Date(r.first_batch_at).toISOString().slice(0, 10) : "");
      $("rLast").textContent = r.last_batch_at ? ago(r.last_batch_at) : "–";
      const sb = $("streamRows"); sb.replaceChildren();
      for (const s of (r.streams || []).slice().sort((a, b) => (a.chain > b.chain ? 1 : a.chain < b.chain ? -1 : a.stream > b.stream ? 1 : -1))) {
        const tr = el("tr");
        tr.append(cell(streamName(s.stream))); tr.append(cell(s.chain)); tr.append(cell(num(s.batches), "r mono")); tr.append(cell(num(s.records), "r mono")); tr.append(cell(s.last_at ? ago(s.last_at) + " · block #" + num(s.last_block) : "–"));
        sb.append(tr);
      }
    }
    const cp = cps && cps[0];
    if (cp) {
      $("rCp").textContent = "#" + num(cp.block);
      $("rCpSrc").textContent = "written " + ago(cp.at) + " · Base block #" + num(cp.base_block);
      const a = $("cpLatestLink"); a.href = "https://basescan.org/tx/" + cp.base_tx; a.textContent = "Latest Base checkpoint ↗"; a.title = cp.base_tx;
    }
    if (rc) {
      $("rHeight").textContent = rc.height != null ? "#" + num(rc.height) : "–";
      $("rHeightSrc").textContent = "Besu QBFT, chain ID 37332" + (rc.reported_at ? " · reported " + ago(rc.reported_at) : "");
    }
  }

  let seenTop = null;
  function renderChain(c, counts) {
    pill("netPill", c && c.ok, "Live · producing and finalizing", "Network not answering");
    if (counts) {
      const u = counts.uny, e = counts.evm;
      $("sVal").textContent = u.validators != null ? num(u.validators) : num(u.documented);
      $("sValSrc").textContent = u.validators != null ? "read live · Aura + GRANDPA" : "documented " + u.documented_as_of + " · live read unavailable";
      $("sEvmVal").textContent = e.validators != null ? num(e.validators) : num(e.documented);
      $("sEvmValSrc").textContent = e.validators != null ? "read live · Besu QBFT, chain 37332" : "documented " + e.documented_as_of + " · public EVM gateway not yet served";
      $("valSrc").textContent = "UNY set " + (u.source === "live" ? "live" : "documented") + " · EVM set " + (e.source === "live" ? "live" : "documented") + " · operator " + counts.operator;
      $("evmRpcPill").textContent = e.source === "live" ? "live" : "documented";
      $("evmRpcPill").className = "st " + (e.source === "live" ? "fin" : "pend");
    }
    if (!c || !c.ok) return;
    setTick("sBest", "#" + num(c.best));
    $("sBestAge").textContent = c.blocks && c.blocks[0] ? "UnyKorn Chain Beta · produced " + ago(c.blocks[0].time) : "UnyKorn Chain Beta";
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
    if (!c || !c.ok || !Array.isArray(c.authorities)) { const tr = el("tr"); const td = cell("Authorities could not be read.", "mini"); td.colSpan = 5; tr.append(td); vb.append(tr); return; }
    for (let i = 0; i < c.authorities.length; i++) {
      const mine = (c.blocks || []).filter((b) => b.validator === i + 1);
      const node = (nodes || []).find((n) => n.uny_index === i) || null;
      const tr = el("tr");
      const n = el("td"); n.append(el("span", "vdot v" + (i + 1))); n.append(document.createTextNode("Authority " + (i + 1))); tr.append(n);
      const acct = node && node.uny_account ? node.uny_account : c.authorities[i];
      const a = cell(short(acct, 8, 6), "mono"); a.title = acct; tr.append(a);
      tr.append(cell(node ? node.label + " · " + node.provider : "not in the node registry"));
      tr.append(cell(num(mine.length), "r mono"));
      tr.append(cell(mine[0] ? "#" + num(mine[0].number) + " · " + ago(mine[0].time) : "–"));
      vb.append(tr);
    }
  }

  // Nodes table grouped by region. Everything here comes from /api/network's nodes array.
  function renderNodes(nodes, regions, counts) {
    const body = $("nodeRows"); body.replaceChildren();
    const groups = (regions || []).concat([{ key: "unknown", label: "Not in the node registry" }]);
    for (const g of groups) {
      const rows = (nodes || []).filter((n) => n.region_key === g.key);
      if (!rows.length) continue;
      const head = el("tr", "region"); const td = cell(g.label + " · " + rows.length + " node" + (rows.length === 1 ? "" : "s")); td.colSpan = 7; head.append(td); body.append(head);
      for (const n of rows) {
        const tr = el("tr");
        const name = cell(n.label || n.name); name.title = n.name; tr.append(name);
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
    if (counts) $("nodesSrc").textContent = (nodes || []).length + " nodes · EVM set " + (counts.evm.source === "live" ? "live" : "documented") + " · UNY set " + (counts.uny.source === "live" ? "live" : "documented");
  }

  // Latest batches of both chains, newest first.
  function renderBatches(uny, evm) {
    const body = $("batchRows"); body.replaceChildren();
    const rows = [...(uny || []), ...(evm || [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 12);
    for (const r of rows) {
      const tr = el("tr");
      tr.append(cell(chainName(r.stream)));
      tr.append(cell(streamName(r.stream)));
      tr.append(cell("#" + num(r.seq), "r mono"));
      tr.append(cell(num(r.count), "r mono"));
      tr.append(cell(r.block != null ? "#" + num(r.block) : "–", "r mono"));
      const x = cell(short(r.tx), "mono"); x.title = r.tx || ""; tr.append(x);
      tr.append(cell(ago(r.at)));
      body.append(tr);
    }
    if (!body.children.length) { const tr = el("tr"); const td = cell("No batches yet.", "mini"); td.colSpan = 7; tr.append(td); body.append(tr); }
    $("batchesSrc").textContent = "both chains · newest " + rows.length + " of all batches";
  }

  function renderCheckpoints(r, cps) {
    pill("recPill", r && r.ok, "Recording", r && r.reason ? r.reason : "Not reporting");
    $("rVal").textContent = r ? "QBFT · " + (r.validators != null ? r.validators + " validators (live, head #" + num(r.evm_head) + ")" : "validator set not readable from the edge yet") : "–";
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

  // Verify a record in place: /api/verify returns the leaf, its batch and the sibling path for each chain it was recorded on.
  async function verify(ref) {
    const out = $("verifyOut");
    out.textContent = "Checking…";
    try {
      const r = await fetch("/api/verify?ref=" + encodeURIComponent(ref), { cache: "no-store" });
      const d = await r.json();
      if (d.error) { out.textContent = d.error; return; }
      if (!d.found) { out.textContent = "No public record with that id. Desk records are internal and are verified on the desk; payment receipts and agent cards are public."; return; }
      out.replaceChildren();
      out.append(el("div", null, "Record " + d.ref_id + " (" + d.ref_type + ") is in " + d.records.length + " batch" + (d.records.length === 1 ? "" : "es") + ":"));
      for (const rec of d.records) {
        const a = rec.anchor || {};
        const line = el("div", "mono");
        line.textContent = rec.chain + " · stream " + streamName(a.stream) + " · batch #" + num(a.seq) + " of " + num(a.count) + " records · block #" + num(a.block) + " · leaf " + short(rec.leaf, 10, 8) + " · root " + short(a.root, 10, 8) + (rec.path ? " · path of " + rec.path.length : " · full leaf list not on file, root only");
        line.title = "tx " + (a.tx || "");
        out.append(line);
      }
      out.append(el("div", null, "Recompute: sha256(left ‖ right) up the path from the leaf; the result must equal the root, and the root must be the one in the chain transaction."));
    } catch { out.textContent = "The explorer could not check that just now."; }
  }
  $("verifyForm").addEventListener("submit", (e) => { e.preventDefault(); const v = $("verifyRef").value.trim(); if (v) verify(v); });
  const qs = new URLSearchParams(location.search).get("ref"); if (qs) { $("verifyRef").value = qs; verify(qs); }

  async function load() {
    try {
      const d = await (await fetch("/api/network", { cache: "no-store" })).json();
      // Each section renders on its own, so one missing field never blanks the rest of the page.
      const steps = [
        () => renderRecords(d.records, d.checkpoints, d.record_chain),
        () => renderChain(d.chain, d.validators),
        () => renderAuthorities(d.chain, d.nodes),
        () => renderNodes(d.nodes, d.regions, d.validators),
        () => renderBatches(d.batches, d.record_chain && d.record_chain.batches),
        () => renderCheckpoints(d.record_chain, d.checkpoints),
      ];
      for (const s of steps) { try { s(); } catch (e) { /* section stays at its last good state */ } }
    } catch (e) {
      pill("netPill", false, "", "Reconnecting…");
    }
  }
  load();
  setInterval(load, 6000);
})();
