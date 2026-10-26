(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const num = (n) => (n == null ? "–" : Number(n).toLocaleString());
  const short = (h, a = 10, b = 6) => (h ? h.slice(0, a) + "…" + h.slice(-b) : "–");
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function cell(text, cls) { return el("td", cls, text); }
  const KIND = { 1: "Template", 2: "Agreement", 3: "Clause" };
  const when = (iso) => (iso ? iso.replace("T", " ").replace(/:\d\d(\.\d+)?Z?$/, " UTC") : "–");
  function kv(dl, rows) {
    dl.replaceChildren();
    for (const [k, v, mono] of rows) { dl.append(el("dt", null, k)); dl.append(el("dd", mono ? "mono" : null, v == null || v === "" ? "–" : String(v))); }
  }

  const id = decodeURIComponent(location.pathname.replace(/^\/item\//, "").replace(/\/$/, ""));
  $("itemId").textContent = id;

  function fail(text) {
    const p = $("itemState"); p.textContent = text; p.className = "pill st-DOWN";
    $("record").hidden = true; $("events").hidden = true; $("verify").hidden = true;
  }

  function render(v) {
    const kind = KIND[v.kind] || "Kind " + v.kind;
    $("itemKind").textContent = "UnyKorn Chain · " + kind;
    const p = $("itemState"); p.textContent = v.active ? "Active" : "Retired"; p.className = "pill " + (v.active ? "st-OK" : "st-BUILD");
    document.title = "UnyKorn Chain · " + kind + " " + short(v.item, 8, 6);
    const back = $("laneLink"); back.href = "/lane/" + encodeURIComponent(v.lane); back.textContent = "Back to the " + v.lane + " lane";

    kv($("recordKv"), [
      ["Kind", kind], ["Lane", v.lane], ["Owner", v.owner, true],
      ["Content hash", v.content_hash, true], ["Metadata hash", v.metadata_hash, true],
      ["Parent", v.parent, true], ["Block", "#" + num(v.block), true], ["Extrinsic", v.tx, true], ["Written", when(v.at)],
    ]);
    if (v.parent) {
      const dd = $("recordKv").querySelectorAll("dd")[5]; dd.replaceChildren();
      const a = el("a", "mono", v.parent); a.href = "/item/" + v.parent; dd.append(a);
    }

    const ag = $("agreement");
    if (v.agreement) {
      ag.hidden = false;
      const a = v.agreement;
      const tmpl = [["Template", a.template, true]];
      kv($("agreementKv"), [["Status", a.status.charAt(0).toUpperCase() + a.status.slice(1)], ...tmpl, ["Parties", num(a.parties)], ["Consents", num(a.consents)], ["Jurisdiction", a.jurisdiction.trim(), true], ["Block", "#" + num(a.block), true], ["Extrinsic", a.tx, true], ["Written", when(a.at)]]);
      const dd = $("agreementKv").querySelectorAll("dd")[1]; dd.replaceChildren();
      const link = el("a", "mono", a.template); link.href = "/item/" + a.template; dd.append(link);
    }

    const body = $("eventRows"); body.replaceChildren();
    if (!v.events.length) { const tr = el("tr"); const td = cell("No events recorded for this item yet.", "mini"); td.colSpan = 5; tr.append(td); body.append(tr); }
    for (const e of v.events) {
      const tr = el("tr");
      tr.append(cell(e.kind));
      tr.append(cell(e.detail));
      tr.append(cell("#" + num(e.block), "r mono"));
      const t = cell(short(e.tx), "mono"); t.title = e.tx; tr.append(t);
      tr.append(cell(when(e.at)));
      body.append(tr);
    }
    $("recordAt").textContent = "read " + new Date().toLocaleTimeString();

    $("vRpc").textContent = v.verify.rpc;
    $("vKey").textContent = v.verify.storage_key;
    $("vCmd").textContent = "curl -s -X POST " + v.verify.rpc + " -H 'content-type: application/json' \\\n  -d '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"state_getStorage\",\"params\":[\"" + v.verify.storage_key + "\"]}'";
  }

  async function load() {
    try {
      const r = await fetch("/api/item/" + encodeURIComponent(id), { cache: "no-store" });
      if (r.status === 404) return fail("Not found");
      if (!r.ok) throw new Error("status " + r.status);
      render(await r.json());
    } catch (e) { fail("Not available"); }
  }
  load();
})();
