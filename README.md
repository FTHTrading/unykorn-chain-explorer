# UnyKorn Chain Explorer

Read-only Cloudflare Worker and static asset explorer for UnyKorn Chain (`chain.unykorn.ai` and `proof.unykorn.org`), exposing Merkle inclusion verification, chain health, validator telemetry, and allowlisted read-only JSON-RPC.

## Architecture

- `src/worker.js` — Cloudflare Worker router serving `/api/*`, `/badge/*`, and static assets.
- `src/unyrpc.js` — Read-only JSON-RPC screening gateway (writes, key, and admin methods refused).
- `src/queries.js`, `src/live.js`, `src/network.js`, `src/listings.js`, `src/badges.js` — Public data shapers and badge renderers.
- `ledger-migrations/` — D1 SQLite schema migrations for the public mirror.
- `public/` — Static HTML/CSS/JS frontend pages.
- `test/` — Node built-in test runner suites covering queries, RPC screening, listings, badges, and site invariants.

## Quickstart

### Prerequisites

- Node.js 20+

### Run Tests

```bash
npm test
```

### One-Click Verification

```bash
# Linux / macOS
./scripts/verify.sh

# Windows PowerShell
./scripts/verify.ps1
```

### Deployment

Cloudflare Worker deployment in GitHub Actions is gated behind repository variable `ENABLE_DEPLOY == 'true'` and requires configured `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` secrets.
