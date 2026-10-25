// proof.unykorn.org: the record verifier. Every check below runs in this browser (public/proof-lib.js); the
// server only hands over the batch data. Receipts, agent cards and keys are read from the rail itself, and the
// checkpoint transaction from a public Base node.
import {
  receiptLeafRow, publicReceiptView, agentLeafRow, leafOf, rootFromPath, checkpointDigest, decodeCheckpointCalldata,
  linkToCheckpoint, verifyReceiptSignature,
} from "/proof-lib.js";

const $ = (id) => document.getElementById(id);
const RAIL = "https://twin.unykorn.org";
const BASE_RPC = "https://mainnet.base.org";
const BASESCAN = "https://basescan.org/tx/";
const LABEL = { desk: "Desk records · record chain", rail: "Payments · record chain", agents: "Agent records · record chain", "uny:desk": "Desk records · UnyKorn Chain", "uny:rail": "Payments · UnyKorn Chain", "uny:agents": "Agent records · UnyKorn Chain" };

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function when(iso) { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
const num = (n) => (n == null ? "–" : Number(n).toLocaleString());
const short = (h, a = 10, b = 6) => (h ? String(h).slice(0, a) + "…" + String(h).slice(-b) : "");
function pill(cls, text) { return el("span", "pill " + cls, text); }
function link(href, text) { const a = el("a", "mono", text); a.href = href; a.rel = "noopener"; a.target = "_blank"; return a; }
async function getJson(url, opts) { const r = await fetch(url, { cache: "no-store", ...(opts || {}) }); if (!r.ok && r.status !== 503) throw new Error(url + " answered " + r.status); return r.json(); }

// ---------- Base: read a checkpoint transaction in the browser and compare it with the digest computed here ----------
async function baseCheck(cp) {
  const out = { tx: cp.base_tx, read: false };
  try {
    const j = await getJson(BASE_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionByHash", params: [cp.base_tx] }) });
    if (!j.result) return { ...out, reason: "Base did not return the transaction" };
    const d = decodeCheckpointCalldata(j.result.input);
    const mine = checkpointDigest(cp.summary);
    out.read = true; out.decoded = d; out.computed_digest = mine; out.base_block = parseInt(j.result.blockNumber, 16);
    out.match = d.ok && d.digest === mine && d.block === Number(cp.block);
    out.reason = !d.ok ? d.reason : out.match ? "match" : d.digest !== mine ? "the digest on Base differs from the one computed from the summary" : "the block number on Base differs";
  } catch (e) { out.reason = "Base could not be reached from this browser"; }
  return out;
}
function baseResultNode(r) {
  const p = el("span", r.match ? "ok" : "bad");
  p.textContent = r.match
    ? "Match on Base: block " + num(r.base_block) + " carries UNYKORN1 + " + short(r.decoded.digest) + " + record chain block " + num(r.decoded.block) + ", equal to the digest computed in this browser."
    : "No match: " + r.reason + ".";
  return p;
}

// ---------- Overview, checkpoints, batches ----------
let lastOverview = null, lastCanary = null;
async function load() {
  let o;
  try { o = await getJson("/api/overview"); } catch (e) { $("healthReason").textContent = "The record could not be loaded just now. Try again in a minute."; return; }
  lastOverview = o;
  const hp = $("healthPill"); hp.textContent = "";
  hp.appendChild(pill(o.health.ok ? "st-OK" : "st-DOWN", o.health.ok ? "Recording" : "Needs attention"));
  $("height").textContent = o.health.height != null ? "record chain block " + o.health.height.toLocaleString() : "";
  $("healthReason").textContent = "Status: " + o.health.reason + ". Record contract " + short(o.chain.registry) + ".";
  $("cpWallet").textContent = "checkpoint wallet " + short(o.chain.checkpoint_wallet);
  // Desk sample: the newest desk batch the latest Base checkpoint covers.
  try { const s = JSON.parse(o.checkpoints[0].summary); $("deskSample").dataset.sample = "batch:desk:" + s.streams.desk.seq; } catch (e) { /* keep default */ }
  renderStreams();

  const cps = $("checkpoints"); cps.textContent = "";
  if (!o.checkpoints.length) cps.appendChild(el("div", "empty", "Checkpoints appear here after the daily run."));
  o.checkpoints.slice(0, 6).forEach((c) => {
    const card = el("div", "card");
    const r = el("div", "row spread"); r.appendChild(el("h3", null, "Record chain block " + num(c.block))); r.appendChild(pill("st-OK", "On Base")); card.appendChild(r);
    const dl = el("dl", "kvs");
    [["Base transaction", link(BASESCAN + c.base_tx, short(c.base_tx))], ["Base block", num(c.base_block)], ["Digest", c.digest], ["Written", when(c.at)]].forEach(([k, v]) => {
      dl.appendChild(el("dt", null, k)); const dd = el("dd", "mono"); if (typeof v === "string") dd.textContent = v; else dd.appendChild(v); dl.appendChild(dd);
    });
    card.appendChild(dl);
    const local = checkpointDigest(c.summary) === c.digest;
    card.appendChild(el("span", local ? "ok" : "bad", local ? "The summary below hashes to this digest (computed in this browser)." : "The summary below does not hash to this digest."));
    const row = el("div", "row"); const b = el("button", "btn ghost", "Check on Base"); b.type = "button";
    const res = el("div", "verify"); b.addEventListener("click", async () => { b.disabled = true; res.textContent = "Reading Base…"; const r2 = await baseCheck(c); res.textContent = ""; res.appendChild(baseResultNode(r2)); b.disabled = false; });
    row.appendChild(b); card.appendChild(row); card.appendChild(res);
    const det = el("details"); det.appendChild(el("summary", null, "Show the summary that was hashed")); det.appendChild(el("pre", "summary", c.summary)); card.appendChild(det);
    cps.appendChild(card);
  });

  const tb = $("batches"); tb.textContent = "";
  o.batches.forEach((b) => {
    const tr = el("tr");
    [LABEL[b.stream] || b.stream, "#" + b.seq, String(b.count), num(b.block), short(b.root), when(b.at)].forEach((v, i) => tr.appendChild(el("td", i >= 1 && i <= 4 ? "mono" : null, v)));
    tb.appendChild(tr);
  });
}

function renderStreams() {
  const o = lastOverview; if (!o) return;
  const st = $("streams"); st.textContent = "";
  const agentCheck = lastCanary && lastCanary.checks.find((c) => c.key === "agents");
  ["uny:rail", "uny:agents", "uny:desk", "rail", "agents", "desk"].forEach((k) => {
    const s = o.streams.find((x) => x.stream === k); if (!s) return;
    const t = el("div", "tile");
    t.appendChild(el("span", "name", LABEL[k] || k));
    t.appendChild(el("b", "mono big", Number(s.records).toLocaleString()));
    t.appendChild(el("span", "note", s.batches + " batches · last at block " + num(s.last_block) + " · " + when(s.last_at)));
    if (/agents$/.test(k)) t.appendChild(el("span", "note", agentCheck && agentCheck.state === "green" ? agentCheck.detail.replace(/^no new/, "No new") + "." : "Agent cards are recorded when one is added or changes."));
    st.appendChild(t);
  });
}

async function loadCanary() {
  let c;
  try { c = await getJson("/api/canary"); } catch (e) { $("canaryPill").className = "pill st-BUILD"; $("canaryPill").textContent = "Not readable"; return; }
  lastCanary = c;
  $("canaryPill").className = "pill " + (c.ok ? "st-OK" : "st-DOWN");
  $("canaryPill").textContent = c.ok ? "All advancing" : "Needs attention";
  const box = $("canary"); box.textContent = "";
  for (const k of c.checks) {
    const t = el("div", "tile canary-" + k.state);
    const r = el("div", "row spread"); r.appendChild(el("span", "name", k.label)); r.appendChild(pill(k.state === "green" ? "st-OK" : k.state === "red" ? "st-DOWN" : "st-BUILD", k.state === "green" ? "OK" : k.state === "red" ? "Late" : "Not read"));
    t.appendChild(r); t.appendChild(el("span", "note", k.detail)); box.appendChild(t);
  }
  renderStreams();
}

// ---------- Verify ----------
function check(list, ok, text) { list.push({ ok, text }); }
function fieldRows(dl, pairs) { for (const [k, v] of pairs) { dl.appendChild(el("dt", null, k)); const dd = el("dd", "mono"); if (v instanceof Node) dd.appendChild(v); else dd.textContent = v == null || v === "" ? "–" : String(v); dl.appendChild(dd); } }

async function runVerify(ref) {
  const out = $("verifyOut"); out.textContent = ""; out.appendChild(el("span", null, "Checking…"));
  let r;
  try { r = await getJson("/api/verify?ref=" + encodeURIComponent(ref)); } catch (e) { out.textContent = ""; out.appendChild(el("span", "bad", "The check could not run just now. Try again in a minute.")); return; }
  out.textContent = "";
  if (r.error) { out.appendChild(el("span", "bad", r.error)); return; }
  if (!r.found) { out.appendChild(el("span", "bad", "Not found. New payments are recorded within 15 minutes; check the id and try again.")); return; }

  const checks = [];
  const report = { verifier: "proof.unykorn.org", checked_at: new Date().toISOString(), ref: r.ref_id, ref_type: r.ref_type, receipt: null, checks, records: [], checkpoint: null, base: null, signature: null };
  const card = el("div", "card result"); card.id = "certificate";
  const head = el("div", "row spread"); head.appendChild(el("h3", null, r.ref_type === "receipt" ? "Payment receipt" : r.ref_type === "agent-card" ? "Agent record" : "Desk record batch")); card.appendChild(head);
  card.appendChild(el("p", "mono note", r.ref_id));

  // 1. Rebuild the leaf from the record itself.
  let leaf = r.records[0].leaf, receipt = null, verdict = null, keys = null;
  if (r.ref_type === "receipt") {
    const [rc, vd, ks] = await Promise.all([
      getJson(RAIL + "/receipts/" + encodeURIComponent(r.ref_id)).catch(() => null),
      getJson(RAIL + "/receipts/" + encodeURIComponent(r.ref_id) + "/verify").catch(() => null),
      getJson(RAIL + "/prove/keys").catch(() => null),
    ]);
    receipt = rc && rc.receipt ? rc.receipt : null; verdict = vd; keys = Array.isArray(ks) ? ks : null;
    if (receipt) {
      const v = publicReceiptView(receipt); report.receipt = v;
      const dl = el("dl", "kvs");
      const tx = v.tx_hash ? (/^base/.test(v.rail || "") ? link(BASESCAN + v.tx_hash, short(v.tx_hash, 12, 8)) : short(v.tx_hash, 12, 8)) : null;
      fieldRows(dl, [["Task", v.task], ["Rail", v.rail], ["Amount", v.amount_usd != null ? "$" + v.amount_usd + " USD" : null], ["Payment tx", tx], ["Result SHA-256", v.result_sha256], ["Signature key", v.signature_key_id], ["Time", when(v.at) + " (" + v.at + ")"], ["Payer class", v.payer_class]]);
      card.appendChild(dl);
      const mine = await leafOf("receipt", receiptLeafRow(receipt));
      check(checks, mine === leaf, mine === leaf ? "The receipt above hashes to the recorded fingerprint " + short(leaf) + " (computed in this browser)." : "The receipt above does not hash to the recorded fingerprint.");
    } else check(checks, null, "The rail's public receipt could not be read, so the fingerprint was not rebuilt here.");
  } else if (r.ref_type === "agent-card") {
    const [name, fp] = r.ref_id.split("@");
    const cardJson = await getJson(RAIL + "/agents/" + encodeURIComponent(name) + "/registration.json").catch(() => null);
    if (cardJson) {
      const row = await agentLeafRow(name, cardJson);
      const dl = el("dl", "kvs"); fieldRows(dl, [["Agent", cardJson.name || name], ["Card fingerprint", row.card_sha256]]); card.appendChild(dl);
      if (row.card_sha256.slice(0, 16) !== fp) check(checks, null, "The agent's card has changed since this record; the live card is not the one recorded here.");
      else { const mine = await leafOf("agent-card", row); check(checks, mine === leaf, mine === leaf ? "The live agent card hashes to the recorded fingerprint " + short(leaf) + " (computed in this browser)." : "The live agent card does not hash to the recorded fingerprint."); }
    } else check(checks, null, "The agent card could not be read from the rail.");
  } else {
    check(checks, null, "Desk records stay private. This shows the batch fingerprint and its link to Base; the records in it are checked on the desk.");
  }

  // 2. Merkle path to each chain's batch root.
  for (const rec of r.records) {
    const a = rec.anchor;
    const where = rec.chain + " batch #" + a.seq + " (" + a.count + " records), block " + num(a.block) + ", " + when(a.at);
    const entry = { chain: rec.chain, stream: a.stream, seq: a.seq, root: a.root, tx: a.tx, block: a.block, at: a.at, leaf: rec.leaf, index: rec.index, path: rec.path };
    report.records.push(entry);
    if (rec.path) {
      const steps = []; const root = await rootFromPath(rec.leaf, rec.path, steps);
      entry.path_ok = root === a.root;
      check(checks, entry.path_ok, (entry.path_ok ? "Merkle path checked: " : "Merkle path does not reach the root: ") + where + ".");
      const det = el("details"); det.appendChild(el("summary", null, "Merkle path on " + rec.chain + " (" + rec.path.length + " steps)"));
      const ol = el("ol", "mpath mono"); ol.appendChild(el("li", null, "leaf " + rec.leaf));
      rec.path.forEach((s, i) => ol.appendChild(el("li", null, "+ " + s.side + " " + s.hash + " → " + steps[i])));
      ol.appendChild(el("li", null, "batch root " + a.root + (entry.path_ok ? " ✓" : " ✗")));
      det.appendChild(ol); card.appendChild(det);
    } else if (r.ref_type === "batch") {
      check(checks, true, "Batch on file: " + where + ", root " + short(a.root) + ".");
    } else check(checks, null, "Recorded on " + where + " (this setup-time batch has no full leaf list, so no path).");
    const tline = el("p", "note"); tline.appendChild(document.createTextNode(rec.chain + " transaction ")); tline.appendChild(el("span", "mono", short(a.tx, 12, 8))); card.appendChild(tline);

    // 3. Record chain batch -> daily Base checkpoint.
    const link2 = rec.to_checkpoint;
    if (rec.chain === "Record chain" && link2) {
      if (!link2.covered) check(checks, null, link2.note);
      else {
        const cp = link2.checkpoint; report.checkpoint = cp;
        let summary = null; try { summary = JSON.parse(cp.summary); } catch (e) { /* bad summary */ }
        const l = summary && link2.chain ? linkToCheckpoint({ stream: a.stream, root: a.root, seq: a.seq }, link2.chain, summary) : { ok: false, reason: "no chain" };
        entry.link_ok = l.ok;
        check(checks, l.ok, l.ok ? "Hash chain checked: batch #" + a.seq + " leads through " + l.steps + " later batch" + (l.steps === 1 ? "" : "es") + " to the root in the Base checkpoint of " + when(cp.at) + "." : "Hash chain to the checkpoint failed: " + l.reason + ".");
        const dOk = checkpointDigest(cp.summary) === cp.digest;
        check(checks, dOk, dOk ? "That checkpoint's summary hashes to its digest " + short(cp.digest) + " (keccak-256, computed in this browser)." : "That checkpoint's summary does not hash to its digest.");
        const row = el("div", "row"); const b = el("button", "btn ghost", "Check this checkpoint on Base now"); b.type = "button";
        const res = el("div", "verify");
        b.addEventListener("click", async () => { b.disabled = true; res.textContent = "Reading Base…"; const br = await baseCheck(cp); report.base = br; res.textContent = ""; res.appendChild(baseResultNode(br)); b.disabled = false; });
        row.appendChild(b); row.appendChild(link(BASESCAN + cp.base_tx, "Base transaction " + short(cp.base_tx))); card.appendChild(row); card.appendChild(res);
      }
    }
  }

  // 4. Signature: the rail's own check, and an in-browser check of the buyer's full copy.
  if (r.ref_type === "receipt") {
    const sig = el("div", "sigbox");
    sig.appendChild(el("h4", null, "Signature"));
    if (verdict) { report.signature = { rail_check: { valid: verdict.valid, key_id: verdict.key_id, reason: verdict.reason || null } }; sig.appendChild(el("p", verdict.valid ? "ok" : "bad", (verdict.valid ? "Valid" : "Not valid") + " by the rail's own check (on its server), key " + (verdict.key_id || "–") + ".")); }
    sig.appendChild(el("p", "note", "The public copy leaves out the signature and the payer's full address, so the signature itself is checked on the full copy the buyer received with the paid call. Paste it here; your browser checks it against the key the rail publishes at twin.unykorn.org/prove/keys. Nothing you paste leaves this page."));
    const ta = el("textarea"); ta.placeholder = '{"receipt_id":"g402-…","signature":{"alg":"ed25519",…}}'; ta.setAttribute("aria-label", "Full receipt JSON"); sig.appendChild(ta);
    const b = el("button", "btn ghost", "Check signature in this browser"); b.type = "button"; const res = el("p");
    b.addEventListener("click", async () => {
      res.className = ""; res.textContent = "Checking…";
      let full; try { full = JSON.parse(ta.value); if (full && full.receipt) full = full.receipt; } catch (e) { res.className = "bad"; res.textContent = "That is not valid JSON."; return; }
      const key = keys && full && full.signature ? keys.find((k) => k.keyId === full.signature.key_id) : null;
      if (!key) { res.className = "bad"; res.textContent = "No published key matches this receipt's key id."; return; }
      const v = await verifyReceiptSignature(full, key.publicKeyHex);
      const same = full.receipt_id === r.ref_id;
      res.className = v.valid && same ? "ok" : "bad";
      res.textContent = v.valid ? (same ? "Pass: Ed25519 signature valid for this receipt, key " + v.key_id + "." : "The signature is valid, but for receipt " + full.receipt_id + ", not this one.") : "Fail: " + v.reason + ".";
      report.signature = { ...(report.signature || {}), browser_check: { valid: v.valid && same, key_id: key.keyId } };
    });
    sig.appendChild(b); sig.appendChild(res); card.appendChild(sig);
  }

  // Summary line, checks list, export.
  const fails = checks.filter((c) => c.ok === false).length, passes = checks.filter((c) => c.ok === true).length;
  head.appendChild(pill(fails ? "st-DOWN" : "st-OK", fails ? "Mismatch" : "Verified"));
  const ul = el("ul", "checks"); for (const c of checks) ul.appendChild(el("li", c.ok === true ? "ok" : c.ok === false ? "bad" : "info", c.text));
  card.insertBefore(ul, card.children[2] || null);
  card.insertBefore(el("p", fails ? "bad" : "ok", fails ? fails + " check(s) failed." : passes + " checks passed in this browser."), ul);
  const actions = el("div", "row noprint");
  const ex = el("button", "btn", "Export JSON"); ex.type = "button";
  ex.addEventListener("click", () => { const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "unykorn-proof-" + r.ref_id.replace(/[^A-Za-z0-9_-]/g, "_") + ".json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  const pr = el("button", "btn ghost", "Print"); pr.type = "button"; pr.addEventListener("click", () => window.print());
  actions.appendChild(ex); actions.appendChild(pr); card.appendChild(actions);
  out.appendChild(card);
}

$("verifyForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const ref = $("ref").value.trim();
  if (!ref) { const out = $("verifyOut"); out.textContent = ""; out.appendChild(el("span", "bad", "Enter a record id first, or pick a sample.")); return; }
  runVerify(ref);
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-sample]"); if (!b) return;
  const ref = b.dataset.sample === "desk" ? "" : b.dataset.sample; if (!ref) return;
  $("ref").value = ref; $("verify").scrollIntoView({ behavior: "smooth", block: "start" }); runVerify(ref);
});
const initial = new URLSearchParams(location.search).get("ref");
if (initial) { $("ref").value = initial; runVerify(initial); }

load().then(loadCanary);
setInterval(load, 60000);
setInterval(loadCanary, 120000);
