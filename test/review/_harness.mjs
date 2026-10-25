// Review harness (FORGE Phase 4, T8): runs the real public/app.js against a minimal DOM and a stubbed fetch,
// so the verifier's rendered verdict can be exercised on failure paths. Not a test file itself.
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { webcrypto } from "node:crypto";
import * as lib from "../../public/proof-lib.js";

const PUBLIC = fileURLToPath(new URL("../../public/", import.meta.url));
const enc = new TextEncoder();

export class FakeNode {
  constructor(tag) { this.tagName = tag; this.children = []; this.className = ""; this._text = ""; this.dataset = {}; this.listeners = {}; this.attrs = {}; this.parent = null; this.id = ""; this.value = ""; this.disabled = false; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(t) { this.children = []; this._text = t == null ? "" : String(t); }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  append(...cs) { for (const c of cs) this.appendChild(typeof c === "string" ? Object.assign(new FakeNode("#text"), { _text: c }) : c); }
  replaceChildren(...cs) { this.children = []; this.append(...cs); }
  insertBefore(c, ref) { c.parent = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  setAttribute(k, v) { this.attrs[k] = v; }
  scrollIntoView() {}
  closest() { return null; }
  click() { for (const f of this.listeners.click || []) f({ target: this, preventDefault() {} }); }
  *walk() { yield this; for (const c of this.children) yield* c.walk(); }
  find(pred) { for (const n of this.walk()) if (pred(n)) return n; return null; }
  findAll(pred) { return [...this.walk()].filter(pred); }
}

const IDS = ["healthPill", "height", "healthReason", "cpWallet", "deskSample", "streams", "checkpoints", "batches", "canaryPill", "canary", "verifyOut", "verifyForm", "ref", "verify"];

let counter = 0;
// Load app.js fresh with `?ref=<ref>` in the URL and `routes(url, opts)` answering every fetch.
export async function runApp(ref, routes) {
  const byId = Object.fromEntries(IDS.map((id) => [id, Object.assign(new FakeNode("div"), { id })]));
  const body = new FakeNode("body");
  globalThis.Node = FakeNode;
  globalThis.document = {
    getElementById: (id) => byId[id] || null,
    createElement: (t) => new FakeNode(t),
    createTextNode: (t) => Object.assign(new FakeNode("#text"), { _text: String(t) }),
    addEventListener() {},
    body,
  };
  globalThis.location = { search: "?ref=" + encodeURIComponent(ref) };
  globalThis.setInterval = () => 0;
  globalThis.fetch = async (url, opts) => {
    const r = await routes(String(url), opts || {});
    if (r === undefined || r === null) throw new TypeError("network error (stub): " + url);
    if (r instanceof Response) return r;
    return new Response(JSON.stringify(r.body), { status: r.status || 200, headers: { "content-type": "application/json" } });
  };
  let src = readFileSync(PUBLIC + "app.js", "utf8");
  src = src.replace('from "/proof-lib.js"', "from " + JSON.stringify(pathToFileURL(PUBLIC + "proof-lib.js").href));
  await import("data:text/javascript;base64," + Buffer.from(src + "\n// review-instance " + ++counter).toString("base64"));
  const out = byId.verifyOut;
  await until(() => out.find((n) => n.id === "certificate") || out.find((n) => n.className === "bad"));
  // let the remaining awaits inside runVerify settle
  for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r));
  return { byId, out, card: out.find((n) => n.id === "certificate") };
}

export async function until(fn, ms = 4000) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error("timeout waiting for render"); await new Promise((r) => setImmediate(r)); }
}

// The headline pill on the receipt card ("Verified" / "Mismatch").
export function pillOf(card) {
  const head = card.children[0];
  const p = head.find((n) => /\bpill\b/.test(n.className));
  return p ? p.textContent : null;
}
export function checksOf(card) {
  const ul = card.find((n) => n.tagName === "ul" && n.className === "checks");
  return ul ? ul.children.map((li) => ({ cls: li.className, text: li.textContent })) : [];
}

// ---------- A self-consistent world built with the real proof library ----------
export const RECEIPT = JSON.parse(readFileSync(fileURLToPath(new URL("../fixtures/receipt-g402-22fd3c6e1963d1e5.json", import.meta.url)), "utf8")).receipt;

export async function world({ receipt = RECEIPT } = {}) {
  const leaf = await lib.leafOf("receipt", lib.receiptLeafRow(receipt));
  const others = [];
  for (let i = 0; i < 4; i++) others.push(await lib.sha256Hex("other-" + i));
  const leaves = [others[0], others[1], leaf, others[2], others[3]];
  const idx = 2;
  const root = await lib.merkleRoot(leaves);
  const path = await lib.merklePath(leaves, idx);
  const stream = "rail", seq = 31;
  const summary = JSON.stringify({ chain: "UnyKorn Chain", chainId: 37332, block: 643051, streams: { rail: { seq, root } } });
  const digest = lib.checkpointDigest(summary);
  const cp = { block: 643051, block_hash: "0x" + "ab".repeat(32), digest, summary, base_tx: "0x" + "cd".repeat(32), base_block: 37000000, at: "2026-10-25T06:05:25.043Z" };
  const anchor = (s) => ({ stream: s, seq, root, prev_root: "0".repeat(64), count: leaves.length, first_ref: 1, last_ref: 2, tx: "0x" + "ef".repeat(32), block: 665858, at: "2026-10-25T18:45:35.926Z" });
  const verify = {
    found: true, ref_id: receipt.receipt_id, ref_type: "receipt",
    records: [
      { chain: "UnyKorn Chain", leaf, index: idx, anchor: anchor("uny:rail"), path },
      { chain: "Record chain", leaf, index: idx, anchor: anchor(stream), path, to_checkpoint: { covered: true, checkpoint: cp, chain: [{ seq, root, prev_root: "0".repeat(64) }] } },
    ],
  };
  const calldata = (d = digest, block = 643051) => "0x" + Buffer.from("UNYKORN1").toString("hex") + d.replace(/^0x/, "") + block.toString(16).padStart(16, "0");
  return { leaf, leaves, root, path, cp, verify, calldata, receipt };
}

// Default routes: everything answers honestly. Override per test.
export function honestRoutes(w, over = {}) {
  return async (url, opts) => {
    for (const [k, f] of Object.entries(over)) if (url.includes(k)) return f(url, opts);
    if (url.startsWith("/api/verify")) return { body: w.verify };
    if (url.startsWith("/api/overview") || url.startsWith("/api/canary")) return null;
    if (url.endsWith("/verify") && url.includes("/receipts/")) return { body: { receipt_id: w.receipt.receipt_id, signed: true, valid: true, key_id: "g402-key-abd1d4075c8eeded" } };
    if (url.includes("/receipts/")) return { body: { receipt: w.receipt } };
    if (url.endsWith("/prove/keys")) return { body: [{ keyId: "g402-key-abd1d4075c8eeded", alg: "ed25519", publicKeyHex: "4901a07e0b787ad6f187dd29af20115349f854ecaf295b0a9e54ecd2b10c5c0c", status: "active" }] };
    if (url.includes("mainnet.base.org")) return { body: { jsonrpc: "2.0", id: 1, result: { input: w.calldata(), blockNumber: "0x2349340" } } };
    return null;
  };
}

export { lib, webcrypto, enc };
