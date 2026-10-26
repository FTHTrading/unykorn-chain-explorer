(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const num = (n) => (n == null ? "–" : Number(n).toLocaleString());
  let last = null;
  async function live() {
    try {
      const l = await (await fetch("/api/live", { cache: "no-store" })).json();
      if (l.uny && Number.isFinite(l.uny.best)) {
        const b = $("hBlock"); b.textContent = "#" + num(l.uny.best);
        if (last != null && l.uny.best > last) { b.classList.add("tick"); setTimeout(() => b.classList.remove("tick"), 1200); }
        last = l.uny.best; $("hBlockSub").textContent = "finalized #" + num(l.uny.finalized) + " · every ~6 s";
      }
    } catch (e) { /* keep last value */ }
  }
  async function site() {
    try {
      const s = await (await fetch("/api/site", { cache: "no-store" })).json();
      if (s.rail) { $("hCalls").textContent = num(s.rail.paid_calls); $("hServices").textContent = num(s.rail.services_live); }
    } catch (e) { /* keep dashes */ }
  }
  // One line under the chain block: "Legal-X catalog: N templates registered" (or N fingerprints anchored). The sentence is chosen by the API.
  async function legalX() {
    try {
      const s = await (await fetch("/api/lane/legal-x", { cache: "no-store" })).json();
      const a = $("hLegalX");
      if (s && typeof s.home === "string") { a.textContent = s.home; a.hidden = false; } else { a.hidden = true; }
    } catch (e) { /* keep the line hidden */ }
  }
  live(); site(); legalX();
  setInterval(live, 6000);
  setInterval(site, 60000);
  setInterval(legalX, 60000);
})();
