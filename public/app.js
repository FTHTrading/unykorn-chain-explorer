(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const LABEL = { desk: "Desk records · record chain", rail: "Payments · record chain", agents: "Agent IDs · record chain", "uny:desk": "Desk records · UnyKorn Chain", "uny:rail": "Payments · UnyKorn Chain", "uny:agents": "Agent IDs · UnyKorn Chain", "uny:keys": "Signing keys · UnyKorn Chain", keys: "Signing keys · record chain" };
  const BASE_TX = "https://basescan.org/tx/";
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function when(iso) { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
  const num = (n) => (n == null ? "–" : Number(n).toLocaleString());
  function short(h) { return h ? h.slice(0, 10) + "…" + h.slice(-6) : ""; }
  function pill(cls, text) { return el("span", "pill " + cls, text); }
  function link(href, text) { const a = el("a", "mono", text); a.href = href; a.rel = "noopener"; a.target = "_blank"; return a; }

  async function load() {
    let o;
    try { const r = await fetch("/api/overview", { cache: "no-store" }); o = await r.json(); } catch (e) { $("healthReason").textContent = "The record could not be loaded just now. Try again in a minute."; return; }
    const hp = $("healthPill"); hp.textContent = "";
    hp.appendChild(pill(o.health.ok ? "st-OK" : "st-DOWN", o.health.ok ? "Producing blocks" : "Needs attention"));
    $("height").textContent = o.health.height != null ? "block " + o.health.height.toLocaleString() : "";
    $("healthReason").textContent = "Status: " + o.health.reason + ". Consensus: " + o.chain.consensus + ". Record contract " + short(o.chain.registry) + ".";
    $("cpWallet").textContent = "checkpoint wallet " + short(o.chain.checkpoint_wallet);

    const st = $("streams"); st.textContent = "";
    ["uny:rail", "uny:agents", "uny:desk", "rail", "agents", "desk"].forEach((k) => {
      const s = o.streams.find((x) => x.stream === k); if (!s) return;
      const t = el("div", "tile");
      t.appendChild(el("span", "name", LABEL[k] || k));
      t.appendChild(el("b", "mono big", Number(s.records).toLocaleString()));
      t.appendChild(el("span", "note", s.batches + " batches · last at block " + Number(s.last_block).toLocaleString() + " · " + when(s.last_at)));
      st.appendChild(t);
    });

    const cps = $("checkpoints"); cps.textContent = "";
    if (!o.checkpoints.length) cps.appendChild(el("div", "empty", "Checkpoints appear here after the daily run."));
    o.checkpoints.forEach((c) => {
      const card = el("div", "card");
      const r = el("div", "row spread"); r.appendChild(el("h3", null, "UnyKorn block " + Number(c.block).toLocaleString())); r.appendChild(pill("st-OK", "On Base"));
      card.appendChild(r);
      const dl = el("dl", "kvs");
      [["Base transaction", link(BASE_TX + c.base_tx, short(c.base_tx))], ["Base block", String(c.base_block)], ["Digest", c.digest], ["Written", when(c.at)]].forEach(([k, v]) => {
        dl.appendChild(el("dt", null, k)); const dd = el("dd", "mono"); if (typeof v === "string") dd.textContent = v; else dd.appendChild(v); dl.appendChild(dd);
      });
      card.appendChild(dl);
      const det = el("details"); det.appendChild(el("summary", null, "Show the summary that was hashed")); det.appendChild(el("pre", "summary", c.summary)); card.appendChild(det);
      cps.appendChild(card);
    });

    const tb = $("batches"); tb.textContent = "";
    o.batches.forEach((b) => {
      const tr = el("tr");
      [LABEL[b.stream] || b.stream, "#" + b.seq, String(b.count), Number(b.block).toLocaleString(), short(b.root), when(b.at)].forEach((v, i) => tr.appendChild(el("td", i >= 1 && i <= 4 ? "mono" : null, v)));
      tb.appendChild(tr);
    });
  }

  const KEY_PILL = { active: "st-OK", retired: "st-BUILD", pending: "st-WARN", revoked: "st-DOWN", invalid: "st-DOWN" };
  function leafText(l) { return l ? "batch #" + l.seq + " · block " + num(l.block) + " · " + when(l.at) : "not yet written"; }
  async function loadKeys() {
    const tb = $("keys");
    const msg = (t) => { tb.textContent = ""; const tr = el("tr"); const td = el("td", "note", t); td.colSpan = 7; tr.appendChild(td); tb.appendChild(tr); };
    let k;
    try { const r = await fetch("/api/keys", { cache: "no-store" }); k = await r.json(); if (!r.ok || !Array.isArray(k.keys)) throw new Error("keys"); } catch (e) { msg("The key list could not be loaded just now. Try again in a minute."); return; }
    tb.textContent = "";
    k.keys.forEach((key) => {
      const tr = el("tr");
      const id = el("td", "mono", key.keyId); id.title = key.keyId; tr.appendChild(id);
      tr.appendChild(el("td", null, key.role || "–"));
      const st = el("td"); st.appendChild(pill(KEY_PILL[key.status] || "st-BUILD", key.status || "unknown")); tr.appendChild(st);
      tr.appendChild(el("td", "mono", when(key.valid_from) || "–"));
      tr.appendChild(el("td", "mono", key.valid_to ? when(key.valid_to) : "open"));
      const en = el("td", "mono", leafText(key.enrolled_leaf)); if (key.enrolled_leaf && key.enrolled_leaf.tx) en.title = "UnyKorn Chain transaction " + key.enrolled_leaf.tx; tr.appendChild(en);
      const rv = el("td", "mono", key.revoked ? "effective " + when(key.revoked.effective) + " · " + leafText(key.revoked.leaf) : "–");
      if (key.revoked && key.revoked.leaf && key.revoked.leaf.tx) rv.title = "UnyKorn Chain transaction " + key.revoked.leaf.tx;
      tr.appendChild(rv);
      tb.appendChild(tr);
    });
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
    if (!r.found && r.pending_anchor) {
      out.appendChild(el("span", null, "Pending anchor: this receipt is not in a written batch yet. Batches are written every 15 minutes; check again then."));
      if (r.signing_key && r.signing_key.line) out.appendChild(el("span", null, r.signing_key.line));
      return;
    }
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
    const sk = r.signing_key;
    const keyBad = !!sk && (sk.state === "invalid" || sk.state === "unknown");
    if (allOk && keyBad) {
      out.appendChild(el("span", "bad", "Not verified: the batch fingerprint matches, but the signing key was not valid when the batch was written."));
    } else out.appendChild(el("span", allOk ? "ok" : "bad", allOk ? "Verified: this record's fingerprint is part of the batches written to " + r.records.map((x) => x.chain).join(" and ") + "." : "Mismatch: a rebuilt fingerprint does not match its batch."));
    lines.forEach(([cls, t]) => out.appendChild(el("span", null, t)));
    if (sk && sk.line) out.appendChild(el("span", sk.state === "valid" ? "ok" : keyBad ? "bad" : null, sk.line));
    else if (r.ref_type === "receipt" && /^g402-/.test(r.ref_id)) out.appendChild(el("span", null, "The signing key could not be checked just now."));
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

  load();
  loadKeys();
  setInterval(load, 60000);
  setInterval(loadKeys, 60000);
})();
