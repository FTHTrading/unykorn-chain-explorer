# Task: network registry and stale claims on chain.unykorn.ai (`/`, `/network`, `/api/network`)

```
FORGE-CLASS: entity=UnyKorn LLC  sec=MED  claims=MARKETING  custody=NONE
             hearth=NONE  chain=READ  surface=PUBLIC
Routing: FULL FORGE (public surface). Prepared, tested and committed on a branch. NOT deployed.
```

Branch `fix/network-registry-2026-11-10`, based on `13df084`, which is the commit Cloudflare serves (Worker version
`58b825cc`, deployed 2026-11-10T05:13Z; the local dry-run bundle of `13df084` is byte-identical to the served script and
9 of 9 static assets match).

## What was wrong (read live 2026-11-10 18:13-18:50 UTC)

1. `/api/network` listed three live UNY authorities as "Unregistered UNY authority, provider unknown" and said
   `documented: 5`. Eight are live. The pairing fix made on branch `t8-proof-upgrade` (deployed 2026-10-25/29) was lost
   when a deploy from the `feat/live-validators` line replaced it on 2026-10-30.
2. EVM validators: `source: "unavailable"`, reason "no public EVM RPC configured (EVM_RPC)". The read was wired to a
   variable that was never set, although the rail's read-only proxy and the Worker secret for it both exist.
3. "Verify a real payment" linked to `/#verify`, an anchor that left the home page on 2026-10-10 (it is on `/developers`).
4. Home "Paid calls on the rail": the big number was the rail's "external" count (796). 707 of those are three catalog
   crawler wallets that pay every endpoint once, and 3 are our own desk-agent wallets paying their own endpoints.
5. "Listed on: Coinbase x402 Bazaar" linked to the raw discovery index (33,551 endpoints, none of ours on the page).
6. Wording: "three regions" for what is two metro areas and five machines; "every 15 minutes" on a table whose rows are
   hourly; a plan stated as a fact; "unknown" for nodes that were read and simply are not validators.

## What changed

- `src/nodes.js`: all eight UNY accounts matched to machines, by account only, with the Aura and GRANDPA public keys that
  were checked. A key the registry cannot place is "not yet matched to a host". A key that changes on chain is flagged.
  Counts: 3 cloud regions, 2 providers, 5 machines, 2 metro areas.
- `src/evmread.js` (new) and `src/worker.js`: the EVM read goes server-side through the rail's existing read-only proxy
  (`EVM_ORIGIN` var + the `EVM_GATEWAY_SECRET` Worker secret that is already set). Cached 30 s. Fixed-sentence reasons;
  no origin text or configuration names in the public feed. No new public endpoint.
- `src/evmrpc.js`, `rail/*`, `docs/decisions/ADR-0003-*`: brought over unchanged from `t8-proof-upgrade`. They are the
  source of what runs on the rail today (sha256 of both rail files matches) and were missing from the deployed line.
- `src/rail.js`, `public/home.js`, `public/site.html`: the outside figure is split (other outside wallets / automated
  crawlers / our own agent wallets); the parts always sum; no partial number is published.
- `public/network.html`, `public/network.js`: links, labels and notes as listed above.
- `src/live.js`: fourth crawler wallet suffix corrected (9494).
- `wrangler.toml`: `[vars] EVM_ORIGIN`.

## Evidence for the registry (public keys and block numbers only)

`test/fixtures/uny-2026-11-10.json` and `test/registry-2026-11-10.test.mjs`. Three reads agree for each of the eight:
Session::NextKeys on chain; keystore file names on the host (names only, no file opened); the node's own journal of the
blocks it sealed (slot index = block's slot mod 8).

## Not done here / open

- Phase 4 review: done 2026-11-10 by a second context on 13df084..82afad7, verdict merge-with-fixes. Fixed test-first in
  the follow-up commit: I-1 (no clean session list: rows fall back to the documented pairing, an Aura key is never used
  as an account), M-1 (repeated account), M-2 (validator listed twice refused), M-3 (only the block asked for is counted;
  no blocks is not a read; strict chain id), M-4 (a feed that repeats receipts gives no split). Left open from the review:
  the Bazaar card on /developers still links the raw index next to our measured count (M-5); the Worker's cache wrappers
  have no test in the repo (M-6; the reviewer exercised them with a stand-in cache and they held).
- `EVM_GATEWAY_SECRET` on the Worker has not been exercised since 2026-10-30 (UNVERIFIED that it still equals the rail's
  copy). If it does not, the page says "documented 2026-11-10 · could not be read live just now"; nothing breaks.
- The lost T8 work (full receipt card, `/api/canary`, `/api/evm`, canonical Gate Mark) is still only on
  `t8-proof-upgrade`. Re-merging it is a separate task.
- `/badge/outside-calls.svg` and the `/developers` "outside" tile still show the rail's 796.
- The Cloudflare analytics beacon is injected into both hosts and blocked by the site's own CSP: one console error per
  page view on the live site. Fix is an account setting (switch automatic Web Analytics off for these two hostnames).

## Ship (owner runs; see the session report for the full receipt)

`npm test` (89/89), `deploy-explorer.ps1` from this worktree, `node scripts-check-network.mjs`, `node scripts-smoke.mjs`.
Rollback: `npx wrangler rollback 58b825cc-edc8-4a77-8d92-5aa646cfa722 --name unykorn-chain-explorer`.
