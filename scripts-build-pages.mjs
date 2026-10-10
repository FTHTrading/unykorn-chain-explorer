// Builds public/faq.html and public/demo.html from the investor pack (Markdown) and copies the one-pager to
// public/investors.html with site asset paths. Run: node scripts-build-pages.mjs <path-to-unykorn-investor-pack>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const pack = process.argv[2];
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<span class="mono">$1</span>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/(^|[\s(])(https:\/\/[^\s)<]+)/g, (m, pre, url) => `${pre}<a href="${url}">${url.replace(/^https:\/\//, "")}</a>`);
}
function md(src) {
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, "");
    if (/^---+$/.test(line)) { close(); continue; }
    let m;
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { close(); const lv = Math.min(m[1].length + 1, 3); out.push(`<h${lv}>${inline(m[2])}</h${lv}>`); continue; }
    if ((m = line.match(/^\s*(\d+)\.\s+(.*)$/))) { if (list !== "ol") { close(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inline(m[2])}</li>`); continue; }
    if ((m = line.match(/^\s*-\s+(.*)$/))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if (!line.trim()) { close(); continue; }
    close(); out.push(`<p>${inline(line)}</p>`);
  }
  close();
  return out.join("\n");
}
function page(title, desc, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/app.css">
<link rel="stylesheet" href="/site.css">
</head>
<body>
<div class="wrap">
  <div class="topbar glass">
    <a class="brand" href="/"><img src="/mark.svg" alt="UnyKorn Gate Mark" width="30" height="30"><span class="wordmark"><span class="u">UNY</span><span class="k">KORN</span></span></a>
    <nav class="links mainnav" aria-label="Main"><a href="/">Overview</a><a href="/network">Chain explorer</a><a href="https://proof.unykorn.org">Verify proof</a><a href="/#ecosystem">Ecosystem</a><a href="/investors">Investors</a><a href="/faq">FAQ</a><a href="https://blockchainfraud.org">Scam check</a><a class="navcta" href="/network">See it live →</a></nav>
  </div>
  <article class="card prose">
${body}
  </article>
</div>
</body>
</html>
`;
}
const strip = (s) => s.replace(/\n?UnyKorn LLC, Wyoming\. This material describes[\s\S]*$/, "").trim();
const DISCLAIMER = '<p class="note">UnyKorn LLC, Wyoming. This material describes technology and live operations. It is not an offer to sell, or a solicitation of an offer to buy, any security or token, and it is not financial, legal or tax advice.</p>';

const faq = readFileSync(join(pack, "faq.md"), "utf8");
writeFileSync("public/faq.html", page("UnyKorn · Investor FAQ", "Short, accurate answers to the questions investors ask about UnyKorn, Genesis402 and UnyKorn Chain.", md(strip(faq)) + "\n" + DISCLAIMER));
const demo = readFileSync(join(pack, "demo-script.md"), "utf8");
writeFileSync("public/demo.html", page("UnyKorn · 2-minute live demo", "Verify UnyKorn's live payment rail and chain records yourself in two minutes, with a browser and no account.", md(strip(demo)) + "\n" + DISCLAIMER));
let one = readFileSync(join(pack, "one-pager.html"), "utf8");
one = one.replace(/url\("fonts\//g, 'url("/fonts/').replace(/src="brand\/mark-color-flat\.svg"/g, 'src="/mark.svg"');
if (!/<link rel="icon"/.test(one)) one = one.replace("</head>", '<link rel="icon" href="/favicon.svg" type="image/svg+xml">\n</head>');
// The site CSP forbids inline styles: move the one-pager's <style> block to /investors.css.
const css = (one.match(/<style[^>]*>([\s\S]*?)<\/style>/) || [])[1] || "";
one = one.replace(/<style[^>]*>[\s\S]*?<\/style>/, '<link rel="stylesheet" href="/investors.css">');
if (/style="/.test(one)) throw new Error("one-pager has inline style attributes; the CSP would block them");
writeFileSync("public/investors.css", css.trim() + "\n");
writeFileSync("public/investors.html", one);
console.log("built faq.html, demo.html, investors.html");
