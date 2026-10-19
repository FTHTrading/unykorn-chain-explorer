# ADR-0001: chain.unykorn.ai/network copy, approved and forbidden phrases

- **Status:** Proposed (needs Kevan's acceptance before the page ships)
- **Date:** 2026-10-19
- **Deciders:** Kevan; drafted by the chain-network-diligence session
- **Scope:** public pages of this Worker (`chain.unykorn.ai`, `proof.unykorn.org`)

## Context

A third-party diligence read of the network page on 2026-10-19 took the block statistics as the claim and found
them thin (one extrinsic per block, small batches hours apart, every validator run by UnyKorn). The FTH Trading
paper (`WHAT-IS-BUILT-AND-WHAT-WE-ISSUE.md`, "The proof rail, live today", DAP-002 v4) already states the honest
position. The page must say the same thing in the same words, and never more.

## Decision

Lead with the record layer, state who runs the validators in the first sentence of that section, and keep the
block statistics last with the sentence that they are not the claim. The phrases below are the only ones used
for those points.

### Approved (verbatim)

- "All validators of both chains are run by UnyKorn LLC today"
- "An independent operator is the next milestone"
- "Verify without trusting us"
- "once a day the record chain's latest block is checkpointed to Base, a public network UnyKorn does not run"
- "Block statistics are not the claim; the anchored records and the daily public checkpoint are."
- "Record volume is small today" (retire this sentence when the FTH program is writing daily; successor ADR)
- "The FTH program's console, reserve ledger and attestation page are planned to write to this chain from
  their first day (planned, not yet built)" — state label PLANNED/ABSENT per HEARTH Rule 6; retire when built
- "The gateways on this page accept no write method" (what this Worker can verify; never "writes are limited
  to…" about the chain itself, which this page does not establish)
- "documented <date>" on any fixed figure (regions, providers, operator count) that is not a live read
- "documented" for any figure that is not a live read, with the date it was verified
- "UnyKorn LLC, Wyoming" in the footer; the not-an-offer sentence unchanged

### Forbidden on these pages

- "decentralized", "trustless", "permissionless", "censorship-resistant"
- "immutable" (the record is checkpointed, not immutable; say what the checkpoint does instead)
- "insured", "custody", "custodian", "guaranteed", "licensed", "registered" in a regulatory sense
- any validator count that is neither read live nor labelled "documented <date>"
- "the first", "first-ever", "Stage 0/1/2", "profit" (inherited from `test/site.test.mjs`)
- the names of any counterparty, client or deal

## Justification

Copy must not describe a stronger posture than the implementation provides (ADR-0002 template, FORGE Phase 5).
The checkpoint to Base is the only part of the record UnyKorn cannot change alone; the page says exactly that
and nothing larger.

## Consequences

- `test/validators.test.mjs` ("leads with records…") and `test/site.test.mjs` ("no forbidden claims…") enforce
  the forbidden list in CI; adding an approved phrase needs a successor ADR.
- When an independent operator joins, replace the two operator sentences by successor ADR, never by edit.
