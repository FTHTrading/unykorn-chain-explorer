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
// The checkpoint is one zero-value transaction from this wallet to itself (hard-coded here, not taken from our server).
const CHECKPOINT_WALLET = "0x1615Aa2A098f1CcdFeEb1b75e3B60960f20Eb75B";
// state: "match" (ok), "mismatch" (Base answered and it does not prove the checkpoint), "unread" (not proven either way).
async function baseCheck(cp) {
  const out = { tx: cp.base_tx, read: false, match: false, state: "unread" };
  let j;
  try {
    j = await getJson(BASE_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionByHash", params: [cp.base_tx] }) });
  } catch (e) { return { ...out, reason: "Base could not be reached from this browser" }; }
  const t = j && j.result;
  if (!t || typeof t !== "object") return { ...out, reason: "Base did not return the transaction" };
  out.read = true;
  const d = decodeCheckpointCalldata(t.input);
  const mine = checkpointDigest(cp.summary);
  const wallet = CHECKPOINT_WALLET.toLowerCase();
  out.decoded = d; out.computed_digest = mine; out.from = t.from || null; out.to = t.to || null;
  out.base_block = t.blockNumber == null ? null : parseInt(t.blockNumber, 16);
  const fail = (state, reason) => ({ ...out, state, match: false, reason });
  if (!Number.isInteger(out.base_block)) return fail("unread", "the transaction is not in a mined Base block yet");
  if (typeof t.from !== "string") return fail("unread", "Base did not report who sent the transaction");
  if (t.from.toLowerCase() !== wallet) return fail("mismatch", "the transaction was sent by " + short(t.from) + ", not by the UnyKorn checkpoint wallet " + short(CHECKPOINT_WALLET));
  if (typeof t.to !== "string" || t.to.toLowerCase() !== wallet) return fail("mismatch", "the transaction was not sent to the checkpoint wallet itself");
  if (!d.ok) return fail("mismatch", d.reason);
  if (d.digest !== mine) return fail("mismatch", "the digest on Base differs from the one computed from the summary");
  if (d.block !== Number(cp.block)) return fail("mismatch", "the block number on Base differs");
  return { ...out, state: "match", match: true, reason: "match" };
}
function baseResultNode(r) {
  const p = el("span", r.match ? "ok" : "bad");
  p.textContent = r.match
    ? "Match on Base: block " + num(r.base_block) + " carries UNYKORN1 + " + short(r.decoded.digest) + " + record chain block " + num(r.decoded.block) + ", equal to the digest computed in this browser."
    : "No match: " + r.reason + ".";
  return p;
}

// ---------- UnyKorn Chain Beta: read Anchor::Anchors(stream_id, seq) through the public read gateway /api/uny ----------
// The storage key is computed here (twox128, blake2b-128 concat, twox64 concat), so the server cannot point the
// browser at a different record; the gateway only relays allowlisted read calls to the chain.
const P1 = 11400714785074694791n, P2 = 14029467366897019727n, P3 = 1609587929392839161n, P4 = 9650029242287828579n, P5 = 2870177450012600261n, M64 = (1n << 64n) - 1n;
const rotl = (x, r) => ((x << BigInt(r)) | (x >> BigInt(64 - r))) & M64;
const xround = (acc, inp) => (rotl((acc + inp * P2) & M64, 31) * P1) & M64;
const xmerge = (acc, v) => ((acc ^ xround(0n, v)) * P1 + P4) & M64;
function xxh64(buf, seed = 0n) {
  const n = buf.length; let i = 0, h;
  const rd = (o) => { let v = 0n; for (let k = 7; k >= 0; k--) v = (v << 8n) | BigInt(buf[o + k]); return v; };
  if (n >= 32) {
    let v1 = (seed + P1 + P2) & M64, v2 = (seed + P2) & M64, v3 = seed & M64, v4 = (seed - P1) & M64;
    for (; i + 32 <= n; i += 32) { v1 = xround(v1, rd(i)); v2 = xround(v2, rd(i + 8)); v3 = xround(v3, rd(i + 16)); v4 = xround(v4, rd(i + 24)); }
    h = (rotl(v1, 1) + rotl(v2, 7) + rotl(v3, 12) + rotl(v4, 18)) & M64;
    h = xmerge(h, v1); h = xmerge(h, v2); h = xmerge(h, v3); h = xmerge(h, v4);
  } else h = (seed + P5) & M64;
  h = (h + BigInt(n)) & M64;
  for (; i + 8 <= n; i += 8) { h ^= xround(0n, rd(i)); h = (rotl(h, 27) * P1 + P4) & M64; }
  if (i + 4 <= n) { let v = 0n; for (let k = 3; k >= 0; k--) v = (v << 8n) | BigInt(buf[i + k]); h ^= (v * P1) & M64; h = (rotl(h, 23) * P2 + P3) & M64; i += 4; }
  for (; i < n; i++) { h ^= (BigInt(buf[i]) * P5) & M64; h = (rotl(h, 11) * P1) & M64; }
  h ^= h >> 33n; h = (h * P2) & M64; h ^= h >> 29n; h = (h * P3) & M64; h ^= h >> 32n;
  return h;
}
const le64 = (v) => { let s = ""; for (let k = 0; k < 8; k++) s += ((v >> BigInt(8 * k)) & 255n).toString(16).padStart(2, "0"); return s; };
const twox128 = (s) => { const b = new TextEncoder().encode(s); return le64(xxh64(b, 0n)) + le64(xxh64(b, 1n)); };
const hexOf = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const IV32 = new Uint32Array([0xf3bcc908, 0x6a09e667, 0x84caa73b, 0xbb67ae85, 0xfe94f82b, 0x3c6ef372, 0x5f1d36f1, 0xa54ff53a, 0xade682d1, 0x510e527f, 0x2b3e6c1f, 0x9b05688c, 0xfb41bd6b, 0x1f83d9ab, 0x137e2179, 0x5be0cd19]);
const SIGMA = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3, 11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4, 7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8, 9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13, 2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9, 12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11, 13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10, 6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5, 10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3].map((x) => x * 2);
function blake2b(input, outlen) {
  const v = new Uint32Array(32), m = new Uint32Array(32);
  const add64aa = (a, b) => { const o0 = v[a] + v[b]; let o1 = v[a + 1] + v[b + 1]; if (o0 >= 0x100000000) o1++; v[a] = o0; v[a + 1] = o1; };
  const add64ac = (a, b0, b1) => { let o0 = v[a] + b0; if (b0 < 0) o0 += 0x100000000; let o1 = v[a + 1] + b1; if (o0 >= 0x100000000) o1++; v[a] = o0; v[a + 1] = o1; };
  const G = (a, b, c, d, ix, iy) => {
    const x0 = m[ix], x1 = m[ix + 1], y0 = m[iy], y1 = m[iy + 1];
    add64aa(a, b); add64ac(a, x0, x1);
    let xor0 = v[d] ^ v[a], xor1 = v[d + 1] ^ v[a + 1]; v[d] = xor1; v[d + 1] = xor0;
    add64aa(c, d);
    xor0 = v[b] ^ v[c]; xor1 = v[b + 1] ^ v[c + 1]; v[b] = (xor0 >>> 24) ^ (xor1 << 8); v[b + 1] = (xor1 >>> 24) ^ (xor0 << 8);
    add64aa(a, b); add64ac(a, y0, y1);
    xor0 = v[d] ^ v[a]; xor1 = v[d + 1] ^ v[a + 1]; v[d] = (xor0 >>> 16) ^ (xor1 << 16); v[d + 1] = (xor1 >>> 16) ^ (xor0 << 16);
    add64aa(c, d);
    xor0 = v[b] ^ v[c]; xor1 = v[b + 1] ^ v[c + 1]; v[b] = (xor1 >>> 31) ^ (xor0 << 1); v[b + 1] = (xor0 >>> 31) ^ (xor1 << 1);
  };
  const h = new Uint32Array(16), b = new Uint8Array(128);
  let t = 0, c = 0;
  for (let i = 0; i < 16; i++) h[i] = IV32[i];
  h[0] ^= 0x01010000 ^ outlen;
  const compress = (last) => {
    for (let i = 0; i < 16; i++) { v[i] = h[i]; v[i + 16] = IV32[i]; }
    v[24] ^= t; v[25] ^= t / 0x100000000;
    if (last) { v[28] = ~v[28]; v[29] = ~v[29]; }
    for (let i = 0; i < 32; i++) m[i] = b[4 * i] ^ (b[4 * i + 1] << 8) ^ (b[4 * i + 2] << 16) ^ (b[4 * i + 3] << 24);
    for (let i = 0; i < 12; i++) {
      const s = i * 16;
      G(0, 8, 16, 24, SIGMA[s], SIGMA[s + 1]); G(2, 10, 18, 26, SIGMA[s + 2], SIGMA[s + 3]); G(4, 12, 20, 28, SIGMA[s + 4], SIGMA[s + 5]); G(6, 14, 22, 30, SIGMA[s + 6], SIGMA[s + 7]);
      G(0, 10, 20, 30, SIGMA[s + 8], SIGMA[s + 9]); G(2, 12, 22, 24, SIGMA[s + 10], SIGMA[s + 11]); G(4, 14, 16, 26, SIGMA[s + 12], SIGMA[s + 13]); G(6, 8, 18, 28, SIGMA[s + 14], SIGMA[s + 15]);
    }
    for (let i = 0; i < 16; i++) h[i] = h[i] ^ v[i] ^ v[i + 16];
  };
  for (let i = 0; i < input.length; i++) { if (c === 128) { t += c; compress(false); c = 0; } b[c++] = input[i]; }
  t += c; while (c < 128) b[c++] = 0; compress(true);
  const out = new Uint8Array(outlen);
  for (let i = 0; i < outlen; i++) out[i] = h[i >> 2] >> (8 * (i & 3));
  return out;
}
// Stream id = blake2-256 of the stream name ("rail", "agents", "desk"); our database names them "uny:<name>".
function anchorStorageKey(streamName, seq) {
  const sid = blake2b(new TextEncoder().encode(streamName), 32);
  const seqLe = le64(BigInt(seq));
  const seqBytes = Uint8Array.from(seqLe.match(/../g).map((x) => parseInt(x, 16)));
  return "0x" + twox128("Anchor") + twox128("Anchors") + hexOf(blake2b(sid, 16)) + hexOf(sid) + le64(xxh64(seqBytes, 0n)) + seqLe;
}
async function unyRpc(method, params) {
  const r = await fetch("/api/uny", { method: "POST", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (!r.ok) throw new Error("gateway answered " + r.status);
  const j = await r.json();
  if (!j || j.error) throw new Error("chain error");
  return j.result;
}
const bare = (h) => String(h || "").replace(/^0x/, "").toLowerCase();
async function unyAnchorCheck(a) {
  const out = { stream: a.stream, seq: a.seq, state: "unread" };
  let value;
  try {
    out.key = anchorStorageKey(String(a.stream).replace(/^uny:/, ""), a.seq);
    out.at_block = await unyRpc("chain_getFinalizedHead", []);
    value = await unyRpc("state_getStorage", [out.key, out.at_block]);
  } catch (e) { return { ...out, reason: "it could not be read through the public gateway" }; }
  if (value == null) return { ...out, state: "mismatch", reason: "it has no anchor #" + a.seq + " for this stream at its finalized head" };
  const v = bare(value);
  out.chain_root = v.slice(0, 64); out.chain_prev_root = v.slice(64, 128);
  if (out.chain_root !== bare(a.root)) return { ...out, state: "mismatch", reason: "its root " + short(out.chain_root) + " differs from the record's batch root" };
  if (a.prev_root && out.chain_prev_root !== bare(a.prev_root)) return { ...out, state: "mismatch", reason: "its previous root differs from the record's" };
  return { ...out, state: "match", reason: "match" };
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
    const r = el("div", "row spread"); r.appendChild(el("h3", null, "Record chain block " + num(c.block))); r.appendChild(pill("st-BUILD", "Base tx on file")); card.appendChild(r);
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
  // Green only when every check is green; grey (a check not read this time) is shown as such, never as OK.
  const st = c.ok && c.status === "green" ? "green" : c.status === "red" || !c.status ? "red" : "grey";
  $("canaryPill").className = "pill " + (st === "green" ? "st-OK" : st === "red" ? "st-DOWN" : "st-BUILD");
  $("canaryPill").textContent = st === "green" ? "All advancing" : st === "red" ? "Needs attention" : "Partly read";
  const box = $("canary"); box.textContent = "";
  for (const k of c.checks) {
    const t = el("div", "tile canary-" + k.state);
    const r = el("div", "row spread"); r.appendChild(el("span", "name", k.label)); r.appendChild(pill(k.state === "green" ? "st-OK" : k.state === "red" ? "st-DOWN" : "st-BUILD", k.state === "green" ? "OK" : k.state === "red" ? "Late" : "Not read"));
    t.appendChild(r); t.appendChild(el("span", "note", k.detail)); box.appendChild(t);
  }
  renderStreams();
}

// ---------- Verify ----------
// Every check is { ok: true | false | null, text, gap }. null = not run or its input could not be read; gap names what
// was not checked. Notes (info) never block. The headline is fail-closed: "Verified" only when every check ran and
// passed and at least one read came from a chain or Base in this browser, not from our own database.
function check(list, ok, text, gap) { const c = { ok, text, gap: gap || null }; list.push(c); return c; }
function note(list, text) { const c = { ok: null, text, info: true }; list.push(c); return c; }
function fieldRows(dl, pairs) { for (const [k, v] of pairs) { dl.appendChild(el("dt", null, k)); const dd = el("dd", "mono"); if (v instanceof Node) dd.appendChild(v); else dd.textContent = v == null || v === "" ? "–" : String(v); dl.appendChild(dd); } }

function verdictOf(checks, read) {
  const req = checks.filter((c) => !c.info);
  const fails = req.filter((c) => c.ok === false), gaps = req.filter((c) => c.ok === null), passes = req.filter((c) => c.ok === true);
  if (fails.length) return { cls: "st-DOWN", pill: "Mismatch", line: "Mismatch: " + fails.length + " check(s) failed.", lineCls: "bad" };
  const parts = [];
  if (read.uny) parts.push("recorded on UnyKorn Chain Beta (read in this browser)");
  if (read.recordChain) parts.push("on the record chain (checked by our server)");
  if (read.base) parts.push("checkpoint matched on Base (read in this browser)");
  if (!gaps.length && passes.length && (read.uny || read.base)) {
    const s = parts.join("; ");
    return { cls: "st-OK", pill: "Verified", line: "Verified: " + s.charAt(0).toUpperCase() + s.slice(1) + ".", lineCls: "ok" };
  }
  const missing = gaps.map((c) => c.gap || "one check").filter((g, i, a) => a.indexOf(g) === i);
  if (!read.uny && !read.base) missing.push("no read from UnyKorn Chain Beta or Base completed in this browser");
  if (!passes.length) return { cls: "st-BUILD", pill: "Not verified", line: "Not verified: " + missing.join("; ") + ".", lineCls: "bad" };
  return { cls: "st-BUILD", pill: "Partly checked", line: "Partly checked: not checked: " + missing.join("; ") + ".", lineCls: "info" };
}

async function runVerify(ref) {
  const out = $("verifyOut"); out.textContent = ""; out.appendChild(el("span", null, "Checking…"));
  let r;
  try { r = await getJson("/api/verify?ref=" + encodeURIComponent(ref)); } catch (e) { out.textContent = ""; out.appendChild(el("span", "bad", "The check could not run just now. Try again in a minute.")); return; }
  out.textContent = "";
  if (r.error) { out.appendChild(el("span", "bad", r.error)); return; }
  if (!r.found) { out.appendChild(el("span", "bad", "Not found. New payments are recorded within 15 minutes; check the id and try again.")); return; }
  const records = Array.isArray(r.records) ? r.records : [];

  const checks = [];
  const read = { uny: false, base: false, recordChain: false };
  const report = { verifier: "proof.unykorn.org", checked_at: new Date().toISOString(), ref: r.ref_id, ref_type: r.ref_type, receipt: null, checks, records: [], checkpoint: null, base: null, uny: [], signature: null, verdict: null };
  const card = el("div", "card result"); card.id = "certificate";
  const head = el("div", "row spread"); head.appendChild(el("h3", null, r.ref_type === "receipt" ? "Payment receipt" : r.ref_type === "agent-card" ? "Agent record" : "Desk record batch")); card.appendChild(head);
  card.appendChild(el("p", "mono note", r.ref_id));

  // 1. Rebuild the leaf from the record itself.
  const leaf = records.length ? records[0].leaf : null;
  let receipt = null, verdict = null, keys = null;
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
    } else check(checks, null, "The rail's public receipt could not be read, so the fingerprint was not rebuilt here.", "the receipt fingerprint (the rail's receipt could not be read)");
    if (!verdict || typeof verdict.valid !== "boolean") check(checks, null, "The rail's own signature check could not be read.", "the rail's signature check");
    else check(checks, verdict.valid === true, (verdict.valid ? "Signature valid" : "Signature not valid") + " by the rail's own check (on its server), key " + (verdict.key_id || "–") + (verdict.valid || !verdict.reason ? "." : ": " + verdict.reason + "."));
  } else if (r.ref_type === "agent-card") {
    const [name, fp] = r.ref_id.split("@");
    const cardJson = await getJson(RAIL + "/agents/" + encodeURIComponent(name) + "/registration.json").catch(() => null);
    if (cardJson) {
      const row = await agentLeafRow(name, cardJson);
      const dl = el("dl", "kvs"); fieldRows(dl, [["Agent", cardJson.name || name], ["Card fingerprint", row.card_sha256]]); card.appendChild(dl);
      if (row.card_sha256.slice(0, 16) !== fp) check(checks, null, "The agent's card has changed since this record; the live card is not the one recorded here.", "the agent card (it has changed since this record)");
      else { const mine = await leafOf("agent-card", row); check(checks, mine === leaf, mine === leaf ? "The live agent card hashes to the recorded fingerprint " + short(leaf) + " (computed in this browser)." : "The live agent card does not hash to the recorded fingerprint."); }
    } else check(checks, null, "The agent card could not be read from the rail.", "the agent card (it could not be read from the rail)");
  } else {
    note(checks, "Desk records stay private. This shows the batch fingerprint and its link to Base; the records in it are checked on the desk.");
  }
  if (!records.length) check(checks, null, "This record is on file but not anchored yet; it goes into the next 15-minute batch.", "the chain anchors (not anchored yet)");

  // 2. Merkle path to each chain's batch root, the root on UnyKorn Chain Beta, and the Base checkpoint.
  for (const rec of records) {
    const a = rec.anchor;
    if (!a) { check(checks, null, "Not anchored yet on " + rec.chain + ": the record is on file and goes into the next 15-minute batch.", rec.chain + " anchor (not anchored yet)"); continue; }
    const where = rec.chain + " batch #" + a.seq + " (" + a.count + " records), block " + num(a.block) + ", " + when(a.at);
    const entry = { chain: rec.chain, stream: a.stream, seq: a.seq, root: a.root, tx: a.tx, block: a.block, at: a.at, leaf: rec.leaf, index: rec.index, path: rec.path };
    report.records.push(entry);
    let pathOk = null;
    if (rec.path) {
      const steps = []; const root = await rootFromPath(rec.leaf, rec.path, steps);
      entry.path_ok = pathOk = root === a.root;
      check(checks, entry.path_ok, (entry.path_ok ? "Merkle path checked: " : "Merkle path does not reach the root: ") + where + ".");
      const det = el("details"); det.appendChild(el("summary", null, "Merkle path on " + rec.chain + " (" + rec.path.length + " steps)"));
      const ol = el("ol", "mpath mono"); ol.appendChild(el("li", null, "leaf " + rec.leaf));
      rec.path.forEach((s, i) => ol.appendChild(el("li", null, "+ " + s.side + " " + s.hash + " → " + steps[i])));
      ol.appendChild(el("li", null, "batch root " + a.root + (entry.path_ok ? " ✓" : " ✗")));
      det.appendChild(ol); card.appendChild(det);
    } else if (r.ref_type === "batch") {
      pathOk = true;
      check(checks, true, "Batch on file: " + where + ", root " + short(a.root) + ".");
    } else check(checks, null, "Recorded on " + where + " (this setup-time batch has no full leaf list, so no path).", "the Merkle path on " + rec.chain + " (setup-time batch, no leaf list)");
    if (rec.chain === "Record chain") {
      if (pathOk === true) read.recordChain = true;
      note(checks, "The record chain has no public node yet, so its batch data comes from our server; the daily Base checkpoint is what ties it to a public network.");
    }
    const tline = el("p", "note"); tline.appendChild(document.createTextNode(rec.chain + " transaction ")); tline.appendChild(el("span", "mono", short(a.tx, 12, 8))); card.appendChild(tline);

    // UnyKorn Chain Beta: the batch root must equal the root stored on chain.
    if (rec.chain === "UnyKorn Chain") {
      const u = await unyAnchorCheck(a); report.uny.push(u);
      const ok = u.state === "match" ? true : u.state === "mismatch" ? false : null;
      if (ok === true) read.uny = true;
      check(checks, ok, ok ? "Read from UnyKorn Chain Beta in this browser (public gateway): batch #" + a.seq + " root " + short(u.chain_root) + " equals the record's batch root." : "UnyKorn Chain Beta: " + u.reason + ".", "the root on UnyKorn Chain Beta (" + u.reason + ")");
    }

    // 3. Record chain batch -> daily Base checkpoint, read from Base automatically.
    const link2 = rec.to_checkpoint;
    if (rec.chain === "Record chain") {
      if (!link2 || !link2.covered) check(checks, null, (link2 && link2.note) || "This batch is not in a daily Base checkpoint yet.", "the Base checkpoint (this batch is not in one yet)");
      else {
        const cp = link2.checkpoint; report.checkpoint = cp;
        let summary = null; try { summary = JSON.parse(cp.summary); } catch (e) { /* bad summary */ }
        const l = summary && link2.chain ? linkToCheckpoint({ stream: a.stream, root: a.root, seq: a.seq }, link2.chain, summary) : { ok: false, reason: "no chain" };
        entry.link_ok = l.ok;
        check(checks, l.ok, l.ok ? "Hash chain checked: batch #" + a.seq + " leads through " + l.steps + " later batch" + (l.steps === 1 ? "" : "es") + " to the root in the Base checkpoint of " + when(cp.at) + "." : "Hash chain to the checkpoint failed: " + l.reason + ".");
        const dOk = checkpointDigest(cp.summary) === cp.digest;
        check(checks, dOk, dOk ? "That checkpoint's summary hashes to its digest " + short(cp.digest) + " (keccak-256, computed in this browser)." : "That checkpoint's summary does not hash to its digest.");
        const baseRow = check(checks, null, "Reading Base…", "the Base checkpoint");
        const applyBase = (br) => {
          report.base = br;
          read.base = br.state === "match";
          baseRow.ok = br.state === "match" ? true : br.state === "mismatch" ? false : null;
          baseRow.text = br.state === "match" ? "Read from Base in this browser: the checkpoint transaction was sent by the UnyKorn checkpoint wallet to itself, is mined in Base block " + num(br.base_block) + ", and carries the digest computed here." : "Base checkpoint: " + br.reason + ".";
          baseRow.gap = "the Base checkpoint (" + br.reason + ")";
        };
        const row = el("div", "row"); const b = el("button", "btn ghost", "Check this checkpoint on Base now"); b.type = "button";
        const res = el("div", "verify");
        const first = await baseCheck(cp); applyBase(first); res.appendChild(baseResultNode(first));
        b.addEventListener("click", async () => { b.disabled = true; res.textContent = "Reading Base…"; const br = await baseCheck(cp); applyBase(br); res.textContent = ""; res.appendChild(baseResultNode(br)); renderVerdict(); b.disabled = false; });
        row.appendChild(b); row.appendChild(link(BASESCAN + cp.base_tx, "Base transaction " + short(cp.base_tx))); card.appendChild(row); card.appendChild(res);
      }
    }
  }

  // 4. Signature: an in-browser check of the buyer's full copy against the published key (and its status).
  if (r.ref_type === "receipt") {
    const sig = el("div", "sigbox");
    sig.appendChild(el("h4", null, "Signature"));
    if (verdict) { report.signature = { rail_check: { valid: verdict.valid, key_id: verdict.key_id, reason: verdict.reason || null } }; sig.appendChild(el("p", verdict.valid === true ? "ok" : "bad", (verdict.valid === true ? "Valid" : "Not valid") + " by the rail's own check (on its server), key " + (verdict.key_id || "–") + ".")); }
    sig.appendChild(el("p", "note", "The public copy leaves out the signature and the payer's full address, so the signature itself is checked on the full copy the buyer received with the paid call. Paste it here; your browser checks it against the key the rail publishes at twin.unykorn.org/prove/keys, and only an active key passes. Nothing you paste leaves this page."));
    const ta = el("textarea"); ta.placeholder = '{"receipt_id":"g402-…","signature":{"alg":"ed25519",…}}'; ta.setAttribute("aria-label", "Full receipt JSON"); sig.appendChild(ta);
    const b = el("button", "btn ghost", "Check signature in this browser"); b.type = "button"; const res = el("p");
    b.addEventListener("click", async () => {
      res.className = ""; res.textContent = "Checking…";
      let full; try { full = JSON.parse(ta.value); if (full && full.receipt) full = full.receipt; } catch (e) { res.className = "bad"; res.textContent = "That is not valid JSON."; return; }
      const key = keys && full && full.signature ? keys.find((k) => k.keyId === full.signature.key_id) : null;
      if (!key) { res.className = "bad"; res.textContent = "No published key matches this receipt's key id."; return; }
      if (key.status !== "active") {
        res.className = "bad"; res.textContent = "Fail: the published key " + key.keyId + " is " + (key.status ? key.status : "without a published status") + ", not active.";
        report.signature = { ...(report.signature || {}), browser_check: { valid: false, key_id: key.keyId, key_status: key.status || null } };
        return;
      }
      const v = await verifyReceiptSignature(full, key.publicKeyHex);
      const same = full.receipt_id === r.ref_id;
      res.className = v.valid && same ? "ok" : "bad";
      res.textContent = v.valid ? (same ? "Pass: Ed25519 signature valid for this receipt, key " + v.key_id + "." : "The signature is valid, but for receipt " + full.receipt_id + ", not this one.") : "Fail: " + v.reason + ".";
      report.signature = { ...(report.signature || {}), browser_check: { valid: v.valid && same, key_id: key.keyId, key_status: key.status } };
    });
    sig.appendChild(b); sig.appendChild(res); card.appendChild(sig);
  }

  // Headline, checks list, export. Re-rendered whenever a check changes (a later Base read included).
  const pillNode = el("span", "pill"); head.appendChild(pillNode);
  const line = el("p");
  const ul = el("ul", "checks");
  card.insertBefore(ul, card.children[2] || null);
  card.insertBefore(line, ul);
  function renderVerdict() {
    const v = verdictOf(checks, read);
    report.verdict = { result: v.pill, line: v.line, read_in_browser: { uny_chain_beta: read.uny, base: read.base }, record_chain: read.recordChain ? "checked by our server" : null };
    pillNode.className = "pill " + v.cls; pillNode.textContent = v.pill;
    line.className = v.lineCls; line.textContent = v.line;
    ul.textContent = "";
    for (const c of checks) ul.appendChild(el("li", c.ok === true ? "ok" : c.ok === false ? "bad" : "info", c.text));
  }
  renderVerdict();
  const actions = el("div", "row noprint");
  const ex = el("button", "btn", "Export JSON"); ex.type = "button";
  ex.addEventListener("click", () => { const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "unykorn-proof-" + r.ref_id.replace(/[^A-Za-z0-9_-]/g, "_") + ".json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  const pr = el("button", "btn ghost", "Print"); pr.type = "button"; pr.addEventListener("click", () => window.print());
  actions.appendChild(ex); actions.appendChild(pr); card.appendChild(actions);
  out.appendChild(card);
}

function deskSampleUnavailable() {
  const out = $("verifyOut"); out.textContent = "";
  out.appendChild(el("span", "bad", "The desk sample could not be loaded just now (the record overview did not answer). Try again in a minute."));
}
function runSample(sample) {
  if (!sample || sample === "desk") { deskSampleUnavailable(); return; }
  $("ref").value = sample; $("verify").scrollIntoView({ behavior: "smooth", block: "start" }); runVerify(sample);
}
$("verifyForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const ref = $("ref").value.trim();
  if (!ref) { const out = $("verifyOut"); out.textContent = ""; out.appendChild(el("span", "bad", "Enter a record id first, or pick a sample.")); return; }
  runVerify(ref);
});
$("deskSample").addEventListener("click", () => runSample($("deskSample").dataset.sample));
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-sample]"); if (!b || b.id === "deskSample") return;
  runSample(b.dataset.sample);
});
const initial = new URLSearchParams(location.search).get("ref");
if (initial) { $("ref").value = initial; runVerify(initial); }

load().then(loadCanary);
setInterval(load, 60000);
setInterval(loadCanary, 120000);
