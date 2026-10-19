# Task 1 brief: make chain.unykorn.ai/network diligence-ready (dry run, no deploy)

```
FORGE-CLASS: entity=UnyKorn LLC
             sec=MED          (a new public read-only RPC path; no keys, no money, no PII)
             claims=MARKETING (public page copy about validators, records and checkpoints)
             custody=NONE
             hearth=NONE
             chain=READ       (eth_* and state reads only; no on-chain write anywhere)
             surface=PUBLIC   (chain.unykorn.ai, proof.unykorn.org)
```

Routing verdict: FULL FORGE for the ship step. Everything up to and including review runs in this branch
(`diligence/network-records-first`, worktree `unykorn-chain-explorer-wt-diligence`). Nothing is deployed and
no Cloudflare, tunnel, validator or key setting is touched until Kevan gives the go in chat.

## What

A third-party diligence read of https://chain.unykorn.ai/network on 2026-10-19 found: three "Unregistered UNY
authority" rows, one extrinsic per block, small record batches hours apart, all validators run by UnyKorn, and
no public read-only RPC for the Besu record chain 37332. Its advice, adopted in the FTH Trading paper: sell the
proof rail (15-minute Merkle batches, daily Base checkpoint, verify without trusting us), not the L1.

## Why

The page is what a bank or auditor opens first. Today it leads with block statistics (which are not the
claim) and shows three unlabelled authorities (which look like strangers but are UnyKorn's own AWS nodes).

## In scope (this task)

1. Registry: name the three AWS UNY authorities (evidence in the shared notes folder, file
   `01-uny-authority-key-host-table.md`), mark the Oracle index pairing as verified, and update the documented
   fallback counts.
2. EVM gateway: a read-only JSON-RPC path for chain 37332 on the explorer Worker (`POST /api/evm`) with a method
   allowlist (`eth_chainId`, `eth_blockNumber`, `eth_getBlockByNumber`, `eth_getBlockByHash`,
   `eth_getTransactionByHash`, `eth_getTransactionReceipt`, `eth_getLogs` on the AnchorRegistry addresses only,
   `net_version`, `qbft_getValidatorsByBlockNumber`), a block-range cap on `eth_getLogs`, a per-client rate
   limit, and a documented URL on the page shown as "documented" until the origin is live.
3. Page: lead with the record layer (records, batches, latest Base checkpoint with a Basescan link, verify a
   record first), then validators and nodes, then block statistics; add the one-team and proof-rail wording
   used in the FTH paper (`WHAT-IS-BUILT-AND-WHAT-WE-ISSUE.md`, section "The proof rail, live today").

## Out of scope

- Any change on the Oracle or AWS hosts, any tunnel or Cloudflare rule (written as a receipt for Kevan only).
- Runbook corrections in `unykorn-chain/docs/ops` (follow-up).
- Step 4 (traffic and subscription proposal) is a document, not code; it lives in the notes folder.

## Acceptance criteria

1. `node --test` passes; the new tests fail before the change and pass after.
2. With the live 8-authority fixture, `buildNodes` returns no "Unregistered UNY authority" row and maps Aura
   indexes 5, 6, 7 to aws-euw1, aws-use1b, aws-euw1b by session account.
3. `screenEvm` refuses every method not on the allowlist (including `eth_sendRawTransaction`, `eth_call`,
   `admin_*`, `qbft_proposeValidatorVote`), refuses `eth_getLogs` whose `address` is not an AnchorRegistry or
   whose range exceeds the cap, and accepts the allowlisted calls.
4. `/api/evm` answers 429 once a client passes the limit (unit test on the limiter decision; the binding is
   exercised only on deploy).
5. `network.html` renders the records section before the validators and blocks sections, has a Basescan link
   for the latest checkpoint, and states "all validators run by UnyKorn LLC today; an independent operator is
   the next milestone" in the words of the marketing-copy ADR.
6. No page, script or source says a fixed validator count (existing claims-gate test keeps passing).

## Security properties (sec=MED)

- SP-1: no write method of either chain can be reached through the Worker (tests exercise the refusal path).
- SP-2: `eth_getLogs` cannot be used to scan the whole chain (range cap; address allowlist).
- SP-3: the Besu origin is never named in client-side code; it is a Worker var set at deploy.
- SP-4: the rate limiter is keyed on the client address and fails closed when the binding is missing in
  production (fails open only in `node --test`, where no binding exists).

## Claims touched (literal strings, for the marketing-copy ADR)

- "All validators of both chains are run by UnyKorn LLC today."
- "An independent operator is the next milestone."
- "Verify without trusting us: every batch is a Merkle root on the chain, and once a day the record chain's
  latest block is checkpointed to Base, a public network UnyKorn does not run."
- "Record volume is small today; the FTH program console, reserve ledger and attestation page write to this
  chain from day one." (only while true; retire when volume rises)
- Forbidden on this page: "decentralized", "trustless", "immutable" without the checkpoint sentence, any
  insurance or custody word, any count of validators that is not read live or labelled documented.

## Test plan

RED/GREEN in `test/validators.test.mjs` (registry), new `test/evmrpc.test.mjs` (screen + limiter), and
`test/validators.test.mjs` (page order and copy). Smoke on the served page after deploy, not before.
