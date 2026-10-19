# Ship receipt (DRAFT, not executed): read-only EVM gateway for the record chain 37332

Status: DRY RUN. Nothing below has been run. Each step names what changes, where, and how it is reversed.
Needs Kevan's go in chat for steps 2, 3 and 5 (public surface, Cloudflare account, Oracle tunnel). Steps 1 and 4
are code in branch `diligence/network-records-first` of unykorn-chain-explorer and deploy with step 5.

## What is being exposed, and what is not

| Exposed (read) | Never exposed |
|---|---|
| `eth_chainId`, `net_version`, `eth_blockNumber` | `eth_sendRawTransaction`, `eth_sendTransaction`, `eth_sign*`, `eth_accounts` |
| `eth_getBlockByNumber`, `eth_getBlockByHash` | `eth_call`, `eth_estimateGas` (no contract execution on the origin) |
| `eth_getTransactionByHash`, `eth_getTransactionReceipt` | filters, subscriptions, `txpool_*`, `debug_*`, `admin_*`, `miner_*` |
| `eth_getLogs` only with `address` = AnchorRegistry v1 or v2 and a range of at most 10,000 blocks (or one blockHash) | `qbft_proposeValidatorVote`, `qbft_discardValidatorVote` (consensus votes) |
| `qbft_getValidatorsByBlockNumber` | everything else (allowlist, not a denylist: `src/evmrpc.js`) |

Rate limits: 60 calls a minute per client address and 600 a minute for everyone together (Workers rate-limit
bindings `EVM_RL`, `EVM_RL_ALL`). Batches of at most 20 calls. The gateway fails closed: without the origin
secret it answers 503 "documented but not yet served"; without a limiter binding it answers 503.

Origin choice: Oracle **n3** (`unykorn-chain@3`, RPC 127.0.0.1:8547, `ETH,NET,WEB3,QBFT`, host allowlist
`127.0.0.1,localhost`). n3 is a non-validating follower since block 38,968 (voted out in the 2/2/2 rebalance),
synced at head (read 2026-10-19 21:05Z: `eth_blockNumber` 0x645a8, `eth_syncing` false, validator set of 6
returned), and has the QBFT read API. Serving public reads from a follower keeps load off every validator,
the same posture as `uny-rpc` for UnyKorn Chain. n1 (validator, no QBFT API) and n2 (validator) are not used.

## Steps

| # | Change | Where | Reversal |
|---|---|---|---|
| 1 | Code: `src/evmrpc.js` (method screen), `/api/evm` route and `evmGateway` in `src/worker.js`, two rate-limit bindings in `wrangler.toml`, page text "documented" on `/network` | explorer repo, branch `diligence/network-records-first` | `git revert` of the merge; or leave the code and never set the secret (gateway stays 503) |
| 2 | Cloudflare Access: application "evm-origin" for hostname `evm-origin.unykorn.org`, policy "service auth" with one service token "chain-explorer-evm" (no user login path) | Cloudflare dashboard, zone unykorn.org, account of tunnel 98795c02 | delete the application and the token; the hostname then answers the tunnel directly, so delete the ingress rule (step 3) at the same time |
| 3 | Tunnel ingress: add one rule to tunnel `98795c02` (Oracle, remotely managed) **above** the catch-all: `hostname evm-origin.unykorn.org -> http://127.0.0.1:8547`, `originRequest.httpHostHeader: localhost:8547` (Besu's host allowlist) | Cloudflare dashboard, Zero Trust, Tunnels; DNS CNAME `evm-origin` -> the tunnel (proxied) | remove the rule and the CNAME; config history keeps the prior version (last saved copy of this tunnel's config: `unykorn-chain/ops/tunnel-98795c02-backup-v39-20261011.json`, version 39; take a fresh backup first) |
| 4 | Worker secrets: `wrangler secret put EVM_RPC` = `https://evm-origin.unykorn.org`; `EVM_ACCESS_ID`, `EVM_ACCESS_SECRET` = the service token | explorer Worker (account-scoped wrangler login; the laptop's current token lacks account scope, memory 2026-10-19) | `wrangler secret delete EVM_RPC` turns the gateway back to 503 within seconds |
| 5 | Deploy the explorer Worker; flip the page pill from "documented" to "live" (automatic: it follows `validators.evm.source`) | `wrangler deploy` from the branch after merge | `wrangler rollback` to the previous version |

## Verify-served checklist (after step 5, against the served response, not the repo)

```bash
curl -s -X POST -H content-type:application/json -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' https://chain.unykorn.ai/api/evm
```
expect `"result":"0x91d4"` (37332).

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H content-type:application/json -d '{"jsonrpc":"2.0","id":1,"method":"eth_sendRawTransaction","params":["0x00"]}' https://chain.unykorn.ai/api/evm
```
expect `403`.

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H content-type:application/json -d '{"jsonrpc":"2.0","id":1,"method":"eth_getLogs","params":[{"address":"0xbd755333f1b6159bf48a930b61589ca5bc45318f","fromBlock":"0x0","toBlock":"latest"}]}' https://chain.unykorn.ai/api/evm
```
expect `403` (tags refused; a bounded hex range is accepted).

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H content-type:application/json -d '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' https://evm-origin.unykorn.org
```
expect `403` from Cloudflare Access (the origin is not reachable without the service token).

Then 61 quick `eth_blockNumber` calls from one address: the 61st answers `429`. `/api/network` shows
`validators.evm.source: "live"` and the page pill reads "live". Record the served results in `RECORDS.md`.

## Load note

Three paths reach the origin: the public gateway (60/min per client, 600/min for everyone), `/api/network`
(cached 4 s at the edge; an uncached refresh costs 3 + 24 calls) and `/api/overview` (cached 5 s since review
finding 2; an uncached refresh costs 3 calls). Worst case is therefore about 600 + 405 + 36 calls a minute to
the follower. `eth_getLogs` is capped at 10,000 blocks per call and 20,000 per request, so a full read of the
registry's history (about 411,000 blocks on 2026-10-19) takes at least 21 requests; the cap bounds load per
request, it does not make the registry private (it is public by design). Request bodies over 16 KiB are
refused before parsing. If load is ever a problem, raise the two page caches to 10 s before touching the origin.
