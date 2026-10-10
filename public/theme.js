// Light / dark toggle shared by all public pages. Follows the device setting until the visitor picks one.
(function () {
  "use strict";
  const KEY = "uk-theme";
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* storage blocked: follow the device */ }
  if (saved === "light" || saved === "dark") document.documentElement.setAttribute("data-theme", saved);
  function current() { const t = document.documentElement.getAttribute("data-theme"); return t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); }
  function label(b) { b.textContent = current() === "dark" ? "☀ Light" : "☾ Dark"; b.setAttribute("aria-label", "Switch to " + (current() === "dark" ? "light" : "dark") + " theme"); }
  document.addEventListener("DOMContentLoaded", () => {
    const bar = document.querySelector(".topbar");
    if (!bar) return;
    const b = document.createElement("button"); b.type = "button"; b.className = "themebtn"; label(b);
    b.addEventListener("click", () => { const next = current() === "dark" ? "light" : "dark"; document.documentElement.setAttribute("data-theme", next); try { localStorage.setItem(KEY, next); } catch (e) {} label(b); });
    bar.appendChild(b);
  });
})();
