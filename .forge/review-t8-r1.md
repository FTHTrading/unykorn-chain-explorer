# T8 review r1 (dcc6107..5602594) and fix pass

FORGE-CLASS: entity=UnyKorn LLC  sec=MED  claims=MARKETING  custody=NONE  hearth=NONE  chain=READ  surface=PUBLIC

Reviewer tests: `test/review/` (`t8-verify-fail-closed`, `t8-canary`, `t8-gateway`, harness `_harness.mjs`). They were not edited.
Fixer tests: `test/t8-fix-verify.test.mjs`, `test/t8-fix-canary.test.mjs`, `test/t8-fix-gateway.test.mjs`, plus the `brand` and `canary` test changes listed below.
State: working tree on `t8-proof-upgrade`. Not committed, not deployed.

## Findings and fixes

| ID | Finding | Fix | Tests |
|---|---|---|---|
| C-1 | The "Verified" badge was not fail-closed: skipped or unreadable checks, the rail's `valid:false`, a changed agent card and a later Base "No match" all still showed Verified | `public/app.js`: every check is true, false or null. Verified only when no check is false or null **and** at least one read from UnyKorn Chain Beta or Base passed in the browser. If any check is false the badge says Mismatch. Null checks give "Partly checked: not checked: <list>". If nothing passed it says "Not verified". The rail's own signature verdict is now a check. The headline is recomputed after every Base re-check | C-1a..d, t8-fix-verify (Partly checked, revoke after No match) |
| C-2 | "Verified" depended only on our database | The browser reads `Anchor::Anchors(blake2_256(stream), seq)` from UnyKorn Chain Beta through `/api/uny`. The storage key is computed in the browser, at the finalized head, and the root and prev_root must match. The Base check now runs automatically and requires `from` == `to` == 0x1615Aa2A098f1CcdFeEb1b75e3B60960f20Eb75B (hard-coded) and a non-null blockNumber. The headline lists only what was actually read. The record chain is shown as "checked by our server" because it has no public node yet | C-2a, C-2b, M-1, t8-fix-verify (UNY key, root mismatch, storage null, to != wallet) |
| I-1 | The canary counted grey as green, and the checkpoint showed green without Base | `src/canary.js`: overall status is red, then grey, then green, and `ok` is true only when every check is green. The checkpoint is green only when Base was read and the transaction is the wallet's own mined self-send carrying the digest. `result:null` is red and an unmined transaction is grey (`src/worker.js` checkpointState) | I-1a..c, t8-fix-canary |
| I-2 | `/api/uny` had no body cap and relayed origin error bodies | `src/worker.js`: 16 KiB cap, checked on Content-Length before reading and again on the streamed byte count. A non-2xx or non-JSON origin answer becomes a fixed JSON error (502) with no origin text | I-2a, I-2b, t8-fix-gateway |
| M-1 | A pending Base transaction counted as a match | covered by C-2 | M-1 |
| M-2 | Canary cost | Concurrent misses share one in-flight promise (per isolate). Red and grey answers are cached for 30 s and green for 120 s. The 40-agent cutoff is removed and cards are read 8 at a time | t8-fix-canary (single-flight, red cached, 60 agents) |
| M-3 | The browser signature check ignored key status | Only `status: "active"` passes. Revoked, retired or missing status fails with the reason | t8-fix-verify (revoked, retired) |
| M-4 | Crash on `anchor:null`, and a silent desk sample button | anchor:null now shows "Not anchored yet" as a null check. The desk sample shows a message when `/api/overview` could not be read | t8-fix-verify |
| M-5 | Hotlinks to /mark.svg broke | `public/mark.svg` and `public/favicon.svg` are byte copies of canonical `svg/mark-color-flat.svg` (sha256 8c97ea7d…0bd0) | brand.test.mjs (changed, see below) |
| M-6 | FORGE records missing | `.forge/task-t8-brief.md`, this file, `docs/decisions/ADR-0002-marketing-copy.md` | n/a |

## Existing tests changed (protocol changes)

- `test/canary.test.mjs` "Base checkpoint older than 26 hours…": the unread-Base checkpoint used to expect `green`. It now expects `grey` and `ok:false`, as I-1 requires.
- `test/brand.test.mjs` "the served header mark…": it used to assert that `mark.svg` and `favicon.svg` do not exist. It now asserts that both equal the canonical ring + chevron vector byte for byte. `favicon-32.png` must still be absent. Pages still reference only the PNGs.

## Reviewer test left failing

`held: honest world renders Verified (harness sanity)` fails, and it now conflicts with C-2. The harness's "honest" Base reply has no `from`/`to`, and `honestRoutes` gives no answer for `/api/uny`. Under the fail-closed rule this world shows "Partly checked". `test/t8-fix-verify.test.mjs` "fully honest world…" shows that Verified is still reachable once Base returns the wallet's self-send and the chain returns the root. The fix belongs in the harness (add `from`/`to` and an `/api/uny` route), and that is the reviewer's call.

## Not verified

- No live run of the storage read against UnyKorn Chain Beta. The key layout comes from `unykorn-substrate/unykorn/pallets/anchor/src/lib.rs` (`Anchors`: Blake2_128Concat StreamId, Twox64Concat u64), pallet name `Anchor` (apply_unykorn.py, index 8), and stream id = blake2-256(name) (`anchor-uny/uny.mjs`). The test checks it against an independent key computation, not against the chain.
- Cloudflare behaviour of `cache.put` for 503 responses was not exercised on a live edge.
- Not deployed. No served check.
