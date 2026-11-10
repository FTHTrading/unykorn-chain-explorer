# ADR-0003: Public read gateway for the record chain (/api/evm) and the "read in this browser" label

- **Status:** Accepted (Kevan, "go on all", 2026-10-25)
- **Date:** 2026-10-25
- **Deciders:** Kevan, Claude
- **Scope:** Record chain (Hyperledger Besu QBFT, chainId 37332) read access; amends ADR-0002 (copy)

## Context

Besu's JSON-RPC listens only on 127.0.0.1:8546-8548 of the rail host. The verifier could not read the record chain in the
browser, so ADR-0002 labelled that step "checked by our server".

## Decision

1. A read-only proxy on the rail (`rail/besu-rpc-proxy.mjs`, systemd `unykorn-besu-rpc-proxy`, 127.0.0.1:8560) forwards
   only the allowlisted read methods in `src/evmrpc.js` to Besu 127.0.0.1:8546 and only for requests carrying the shared
   secret header. Exposed through tunnel 98795c02 as `besu-rpc-origin.unykorn.ai` (the unykorn.org zone is at its 200-record DNS quota, so the origin hostname lives on unykorn.ai).
2. The explorer Worker serves the public endpoint `POST /api/evm` on proof.unykorn.org and chain.unykorn.ai with the same
   rules (16 KiB cap, batch <= 20, eth_getLogs <= 2,000 blocks with an address, eth_call to the record contract
   0xbd755333f1b6159bf48a930b61589ca5bc45318f only, origin error text never relayed), a per-IP rate limit, and the secret.
3. The verifier reads the batch transaction's receipt through `/api/evm` and checks the record contract's `Anchored` event
   (status, block, batch number, root, previous root).

### Copy (successor to ADR-0002's record-chain line)

- Approved: **"on the record chain (read in this browser)"**, only when the receipt read through `/api/evm` matched.
- Approved: **"on the record chain (checked by our server)"** remains the label when that read could not complete.
- A read that completes and disagrees is a failed check ("Record chain: …"), and the headline is "Mismatch".

## Consequences

- Writes, signing, admin, debug, txpool, filters and QBFT votes are refused at two points (edge and rail).
- Rollback: remove `EVM_ORIGIN` (Worker answers 503, the verifier falls back to "checked by our server"), remove the tunnel
  ingress rule, stop and disable the proxy unit. Receipt: `C:\UnyKorn-Sync\war-room\deploys\2026-10-25\BESU-RPC-RECEIPT.md`.
