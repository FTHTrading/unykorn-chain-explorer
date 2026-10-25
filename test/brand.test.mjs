// T8 item 1: the official Gate Mark (steel ring + orange chevron, as unykorn.ai serves it), byte for byte, on every page
// of both hosts. Corrected 2026-10-25 by the Operator: the chevron-only favicon files are not the logo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PUBLIC = join(ROOT, "public");
const sha = (b) => createHash("sha256").update(b).digest("hex");
// MANIFEST.sha256 of the canonical set (OneDrive Pictures/08_Logos_And_Brand_Marks/00_CANONICAL_GateMark, 2026-10-25).
export const CANONICAL = {
  "mark.png": "b6a38613d1671b16965dc944f153838eacaff665ab134494ac1aa24d56481995", // png/mark-color-128.png
  "mark@2x.png": "2f64aa78180b39df3a8d6d62b63a096bc426f5e9bc6907bbdadd81d5028beed2", // png/mark-color-256.png
  "favicon.png": "a6ae157fbc483a836a4faa58337957286bd794a2168156a3dca11dc9903251b9", // png/mark-color-64.png
  "apple-touch-icon.png": "b6a38613d1671b16965dc944f153838eacaff665ab134494ac1aa24d56481995", // png/mark-color-128.png
  "og-mark.png": "2f64aa78180b39df3a8d6d62b63a096bc426f5e9bc6907bbdadd81d5028beed2", // png/mark-color-256.png
};
// sha256 of svg/mark-color-flat.svg in the canonical set (computed 2026-10-25).
const MARK_SVG_SHA256 = "8c97ea7d44f2a26662b6f3f838fff897d6c65022889ce65db5767d3c6c4f0bd0";
const CANON_DIR = "C:/Users/Kevan/OneDrive - FTH Trading/Pictures/08_Logos_And_Brand_Marks/00_CANONICAL_GateMark";

test("the served header mark and icons are the canonical Gate Mark files, byte for byte", () => {
  for (const [f, h] of Object.entries(CANONICAL)) assert.equal(sha(readFileSync(join(PUBLIC, f))), h, f);
  if (existsSync(CANON_DIR)) assert.deepEqual(readFileSync(join(PUBLIC, "mark.png")), readFileSync(join(CANON_DIR, "png/mark-color-128.png")));
  // Git stores brand files byte for byte (the previously served mark differed from its source only by CRLF).
  assert.match(readFileSync(join(ROOT, ".gitattributes"), "utf8"), /^\*\.png binary$/m);
  // The chevron-only files are not the logo: none may be served.
  assert.equal(existsSync(join(PUBLIC, "favicon-32.png")), false, "favicon-32.png");
  // Changed in the T8 review (M-5): /mark.svg and /favicon.svg stay served for hotlinks, as the official ring + chevron
  // vector svg/mark-color-flat.svg byte for byte (never the chevron-only favicon files).
  for (const f of ["mark.svg", "favicon.svg"]) {
    assert.equal(sha(readFileSync(join(PUBLIC, f))), MARK_SVG_SHA256, f);
    if (existsSync(CANON_DIR)) assert.deepEqual(readFileSync(join(PUBLIC, f)), readFileSync(join(CANON_DIR, "svg/mark-color-flat.svg")), f);
  }
  assert.doesNotMatch(readFileSync(join(PUBLIC, "mark.svg"), "utf8"), /chevron-mono|mark-favicon/);
});

test("every page: canonical favicon + touch icon + og image, and the header mark carries alt \"UnyKorn Gate Mark\" and a 2x source", () => {
  const pages = readdirSync(PUBLIC).filter((f) => f.endsWith(".html"));
  assert.ok(pages.includes("index.html") && pages.includes("site.html") && pages.includes("network.html"));
  const bad = [];
  for (const f of pages) {
    const h = readFileSync(join(PUBLIC, f), "utf8");
    if (!h.includes('<link rel="icon" href="/favicon.png" type="image/png" sizes="64x64">')) bad.push(f + ": favicon");
    if (!h.includes('<link rel="apple-touch-icon" href="/apple-touch-icon.png">')) bad.push(f + ": touch icon");
    if (!/<meta property="og:image" content="https:\/\/[a-z.]+\/og-mark\.png">/.test(h)) bad.push(f + ": og image");
    if (/mark\.svg|favicon\.svg|mark-favicon/.test(h)) bad.push(f + ": chevron-only mark referenced");
    const marks = [...h.matchAll(/<img src="\/mark\.png"([^>]*)>/g)];
    if (!marks.length) bad.push(f + ": header mark");
    for (const m of marks) {
      if (!m[1].includes('alt="UnyKorn Gate Mark"')) bad.push(f + ": mark alt");
      if (!m[1].includes('srcset="/mark.png 1x, /mark@2x.png 2x"')) bad.push(f + ": 2x srcset");
    }
  }
  assert.deepEqual(bad, []);
});
