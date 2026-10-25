# ADR-0002: Marketing copy for proof.unykorn.org and chain.unykorn.ai

- **Status:** Proposed
- **Date:** 2026-10-25
- **Deciders:** Kevan, Claude
- **Scope:** T8 (verifier and investor site)

## Context

The T8 review (C-1, C-2) found that the verifier showed "Verified" and implied "exists on two chains and on Base" when
checks had been skipped, had failed, or had used only our own database. The copy must not describe more than the
browser actually checked. Public surface, claims=MARKETING (`.forge/task-t8-brief.md`).

## Decision

### Approved (verbatim)

- **"Check that a UnyKorn record exists, unchanged, on two chains and on Base."** This is the page's invitation to check. A
  result may say it in the past tense ("exists, unchanged, on two chains and on Base") **only when every check ran and
  passed**. That means UnyKorn Chain Beta was read in the browser, the record chain step passed, and the Base checkpoint
  matched in the browser. Otherwise the result lists what was checked and names what was not.
- The result headline lists only the reads that actually happened, for example: "Verified: Recorded on UnyKorn Chain Beta (read in
  this browser); on the record chain (checked by our server); checkpoint matched on Base (read in this browser)."
- Until the record chain has a public node, its step is labelled **"checked by our server"**.
- Labels when not everything passed: **"Partly checked: not checked: …"**, **"Not verified: …"**, **"Mismatch: N check(s) failed."**

### Forbidden (anywhere on these surfaces)

- "first", "only", "unbeatable" (no superlatives or exclusivity claims)
- "licensed", "approved", "insured", "guaranteed"
- Anything that states or implies a relationship with DTCC (or any of its subsidiaries). No such relationship exists.
- "Verified" for any result where a check failed, was skipped, or could not be read, or where no read came from a
  chain or Base in the browser.

## Justification

Copy must not claim a stronger result than the implementation produced (ANVIL Principle 11; HEARTH Rule 5). The verdict is
computed in `public/app.js` (`verdictOf`) and is fail-closed. The tests in `test/t8-fix-verify.test.mjs` and
`test/review/t8-verify-fail-closed.test.mjs` cover it.

## Alternatives considered

- **Keep "Verified" whenever no check failed.** Rejected. It counted unread checks as passes (C-1).
- **Drop the two-chains sentence entirely.** Rejected. It describes the check accurately when it is used as an invitation and
  gated as a result.

## Consequences

- Recent records show "Partly checked" until they are in a daily Base checkpoint, and also whenever UnyKorn Chain Beta or Base cannot be read.
- Adding an approved phrase takes a successor ADR.
- `test/proof-page.test.mjs` and `test/sites-1-gate.test.mjs` already check the forbidden superlatives on public pages.
