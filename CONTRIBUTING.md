# Contributing to UnyKorn Chain Explorer

Thank you for contributing to UnyKorn Chain Explorer. All contributions are
governed by the [MIT License](LICENSE) and our [Code of Conduct](CODE_OF_CONDUCT.md).

## Architectural Invariants

1. **Non-Custodial Read-Only Infrastructure ("Rails, Not Vaults"):**
   unykorn-chain-explorer is a strictly read-only verification and telemetry
   surface. Never introduce signing, key custody, write-method JSON-RPC
   forwarding, or pooled fund-holding logic.
2. **Integer-Only Financial Math:**
   Any token, block height, fee, or numerical accounting in JavaScript/TypeScript
   must use integer-only igint arithmetic with zero floating-point math in
   financial paths.
3. **Secret Hygiene & Zero-Emoji Standard:**
   Never commit private keys, API tokens, .env, .dev.vars, or workstation
   paths (see [SECURITY.md](SECURITY.md)). Keep repository files, commit
   messages, and PR descriptions strictly free of emojis.

## Pull Request Workflow

1. Fork or branch from main using a descriptive branch name (eat/...,
   ix/..., chore/...). Never push directly to main.
2. Sign all commits with an SSH signing key:
   `ash
   git commit -S -m "type: concise summary"
   `
3. Run the verification suite locally before opening a pull request:
   `ash
   bash ./scripts/verify.sh
   `
4. Open a pull request against main, complete the PR checklist, and wait for
   all CI checks to pass.