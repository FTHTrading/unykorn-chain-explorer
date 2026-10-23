// SITES-1 gate (2026-10-23). Every public page carries the UnyKorn contact block, and no page carries a
// forbidden marketing phrase (ADR-0002 marketing copy) or an internal status word. Run: node --test <this file>
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const CFG = {
  root: "../public", ext: /\.html$/, skip: [],
  contactPages: null, // every page
  agent: null,
};

const here = fileURLToPath(new URL(".", import.meta.url));
const ROOT = join(here, CFG.root);
const rel = (p) => relative(ROOT, p).split("\\").join("/");
function walk(d, out = []) {
  for (const n of readdirSync(d).sort()) {
    const p = join(d, n);
    if (CFG.skip.some((s) => rel(p).includes(s))) continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (CFG.ext.test(n)) out.push(p);
  }
  return out;
}
const files = walk(ROOT);
const html = files.filter((f) => f.endsWith(".html"));
const contactPages = CFG.contactPages ? CFG.contactPages.map((p) => join(ROOT, p)) : html.filter((f) => !rel(f).includes("/"));

const CONTACT = /UnyKorn LLC · 5655 Peachtree Pkwy, Norcross, GA 30092 · <a[^>]*href="mailto:kevan@unykorn\.org">kevan@unykorn\.org<\/a> · <a[^>]*href="tel:\+14706007111">\+1 470-600-7111<\/a>/;

// ADR-0002 forbidden phrases (literal) plus the retired identifiers.
const FORBIDDEN = [
  /zero[- ]knowledge/i, /we can.?t read your data/i, /end[- ]to[- ]end encrypt/i, /\bE2EE\b/,
  /\binsured\b/i, /\bguarantee[ds]?\b/i, /SEC[- ]approved/i, /\bFDIC\b/, /\bSIPC\b/, /\blicensed\b/i,
  /No Data Sold/i, /\bBitGo\b/i, /UNYKORN 7777/i, /\bTROPTIONS\b/i, /2549008J7LUHSQ73SI26/, /\bUBEC\b/,
];
// Internal process and status words that never belong on a public page.
const STATUS = [/\bInternal\b/, /COUNSEL PENDING/i, /\bABSENT\b/, /\bSKELETON\b/, /\bUNVERIFIED\b/, /NOT DEPLOYED/, /pending legal review/i, /\bdrafts?\b/i];
// Negated or non-claim uses that the regexes above would otherwise catch (perimeter sentences, verbs, program names).
const ALLOW = [
  /\b(not|no|nor|never|without|does not|do not|is not|are not)\b[^.<;]{0,90}?\b(licensed|guarantee[ds]?|insured)\b/gi,
  /\bdrafts? (the|a|an|your|and|it|them|our|one)\b/gi,
  /\binternal (test|desk|check)/g,
  ...(CFG.allow || []),
];

const hits = (res, label) => {
  const out = [];
  for (const f of files) {
    const raw = readFileSync(f, "utf8");
    let text = raw;
    for (const a of ALLOW) text = text.replace(a, (m) => " ".repeat(m.length));
    for (const re of res) {
      for (const m of text.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))) {
        const line = text.slice(0, m.index).split("\n").length;
        out.push(`${label} ${rel(f)}:${line} "${m[0]}"`);
      }
    }
  }
  return out;
};

test("every public page scanned carries no forbidden marketing phrase", () => {
  assert.ok(files.length > 0, "no files found under " + ROOT);
  assert.deepEqual(hits(FORBIDDEN, "forbidden"), []);
});

test("no internal status words on any public page", () => {
  assert.deepEqual(hits(STATUS, "status"), []);
});

test("the contact block is on every public page footer", () => {
  assert.ok(contactPages.length > 0, "no contact pages");
  const missing = [];
  for (const f of contactPages) {
    const h = readFileSync(f, "utf8");
    if (!CONTACT.test(h)) missing.push(rel(f) + ": contact block");
    if (CFG.agent && !CFG.agent.test(h)) missing.push(rel(f) + ": agent line");
  }
  assert.deepEqual(missing, []);
});
