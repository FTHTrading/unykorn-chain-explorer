# Task 1 report: network page diligence-ready (dry run)

Branch `diligence/network-records-first`, commit f29ab9c on top of feat/live-validators (2407f0f, which is what
chain.unykorn.ai serves today: served network.js and network.html match that branch byte for byte apart from
line endings, checked 2026-10-19 21:04Z). **Not deployed, not pushed.** Nothing on Oracle, AWS or Cloudflare
was changed.

## What got built

| Piece | State | Evidence |
|---|---|---|
| Registry: three AWS UNY authorities named, Oracle pairing marked verified, documented count 8 as of 2026-10-19 | TESTED (unit) | `test/validators.test.mjs` "the live 8-authority set…", "AWS accounts are matched by account…"; preview against live chain data shows eight named authorities and no "Unregistered" row |
| EVM gateway `/api/evm`: method allowlist, `eth_getLogs` address + range screen, batch cap, two rate limits, fail-closed 503s, Access headers from secrets | TESTED (unit); origin NOT DEPLOYED | `test/evmrpc.test.mjs` 8 tests; 52/52 suite; `node -e import` of the Worker module loads; all 17 D1 statements compile against the migration schema in sqlite |
| Records-first page: records strip, verify form, batches of both chains, stream totals, checkpoints with Basescan links, who-runs-it copy, block statistics last, gateway section | TESTED (unit + local preview with live data) | `test/validators.test.mjs` "leads with records…"; preview screenshot 21:20Z: 1,169 records, 103 batches, checkpoint #383,821 with link, no console errors |
| ADR-0001 page copy (approved and forbidden phrases) | WRITTEN, Proposed | `docs/decisions/ADR-0001-network-page-copy.md` |
| Ship receipt for the gateway origin (Access app, tunnel rule, secrets, verify-served) | WRITTEN, not executed | `.forge/ship-receipt-evm-gateway.md` |

## Deviations from the brief

- The brief listed `eth_getBlockByHash` and `net_version` as allowed; kept. It did not list `eth_call`; it is
  refused (SP-1), so a verifier reads registry roots through `eth_getLogs` on the registry events or through
  the explorer's `/api/overview`, not through contract calls. If Kevan wants `eth_call` restricted to the
  registry's view functions, that is a successor change with its own test.
- The page keeps the UNY block statistics strip (finalized, block time, peers, runtime) but moves it to the
  bottom under the sentence "Block statistics are not the claim".
- `/api/network` gains a `records` object (totals per chain, stream table, first and last batch time) using
  the same distinct-record rule as `/api/overview`. The record-chain batch list grew from 6 to 8 rows.

## Still open

- Origin side of the gateway (Cloudflare Access app, tunnel rule on 98795c02, three Worker secrets): Kevan's
  go, then the Operator or Kevan executes the receipt. Until then the page shows the gateway as "documented".
- The laptop's wrangler and CF API tokens lack account scope, so `wrangler dev --remote` and tunnel-config
  reads were not possible from this session; the live `/api/network` shape was exercised through a local
  proxy instead (scratchpad `preview-server.mjs`).
- Runbook corrections (`aws-node-b.md`, `aws-node-euw1.md`): follow-up, separate repo.
- Stale extra session key in the aws-use1 keystore: follow-up for an operator with sudo (harmless).

## Security properties, how verified

- SP-1 (no writes): unit tests refuse 19 write/admin/vote/filter methods; the allowlist is the only path.
- SP-2 (no chain scan): address must be an AnchorRegistry; range must be explicit hex and at most 10,000.
- SP-3 (origin hidden): `wrangler.toml` has no origin URL (test asserts); origin and Access token are secrets.
- SP-4 (fail closed): `evmGateway` returns 503 when `EVM_RPC` or either limiter binding is missing (test
  asserts the 503 path exists in source; the binding itself is exercised only on deploy).

## Review (FORGE Phase 4, second context, 2026-10-19)

Adversarial review of f29ab9c by a separate agent that ran 48 probe bodies against the screen, drove
`worker.fetch` with a fake origin, and cross-checked every element id. Verdict: merge-with-fixes, no Critical.
Fixed in the follow-up commit (suite 57/57):

| # | Finding | Fix |
|---|---|---|
| 1 Important | Origin host leaked on Access redirect (302 login page) or tunnel-down (530 Error 1033) because the gateway relayed status and body verbatim | `redirect: "manual"`; relay only 2xx JSON; otherwise a fixed `-32000 "origin is not answering"`; test asserts no `evm-origin`, `cloudflareaccess` or `1033` in any 502 body |
| 2 Important | `/api/overview` called the EVM origin uncached and outside the limiter | cached 5 s at the edge like `/api/network`; load note updated |
| 3 Important | No body cap before `JSON.parse` or forwarding (8 MiB body passed) | 16 KiB cap on declared and actual length, 413 |
| 4 Important | Gateway failure paths asserted by grep, not run | `evmGateway` exported; tests exercise 503/503/403/429/429/413/400/502 and the route order through `worker.fetch` |
| 5 Important | Two sentences outside the ADR (FTH console "from day one"; "writes are limited to UnyKorn's recording accounts") | reworded to labelled PLANNED and to "the gateways on this page accept no write method"; ADR extended |
| 6 Minor | second filter object in `eth_getLogs` passed | exactly one filter object |
| 7 Minor | per-call cap only; 20-call batch covered 200k blocks | per-request cap of 20,000 blocks; SP-2 wording softened in the receipt |
| 9 Minor | raw `e.message` exposed as `evm_reason` | fixed strings |
| 11, 12 Minor | hard-coded regions and slot time without a label; present tense for an unserved gateway; unsourced council sentence | labelled "documented 2026-10-19", "(chain spec)", future tense, spec 101 pointed at the live runtime figure |
| 13 Minor | one render throw blanked the page | each section renders in its own try |
| 14 Minor | Oracle slots matched by index only | matched by account first, index as the fallback |
| 8, 10 Minor | limiter runs after the screen (refused calls do not count); outer catch shape | accepted and documented (8); outer catch now returns a JSON-RPC envelope (10) |

## Known limitations

- The per-client limiter keys on `cf-connecting-ip`; clients behind one NAT share a bucket.
- `qbft_getValidatorsByBlockNumber` needs the QBFT API on the origin; the receipt chooses n3 for that reason.
