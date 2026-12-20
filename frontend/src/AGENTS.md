# Universe Explorer Agent Guide

Public origin: https://explorer.bitcoinuniverse.io
Machine summary: https://explorer.bitcoinuniverse.io/llms.txt
Agent card: https://explorer.bitcoinuniverse.io/.well-known/agent-card.json
Web app manifest: https://explorer.bitcoinuniverse.io/manifest.webmanifest
OpenAPI specification: https://explorer.bitcoinuniverse.io/openapi.json
Transfer receipt inspector: https://explorer.bitcoinuniverse.io/receipt
Interactive human guide: https://explorer.bitcoinuniverse.io/agents
REST API docs: https://explorer.bitcoinuniverse.io/docs/api/rest
Data Studio and MCP playground: https://explorer.bitcoinuniverse.io/data

## Scope and boundaries

Universe Explorer is a first-party, read-only block, mempool, and asset-protocol explorer for Bitcoin, Dogecoin, and Zcash.

- Non-custodial: holds no private keys, wallets, or user accounts.
- No in-app inference: this origin does not run embedded LLM inference. External agents read structured first-party endpoints and cite exact checkpoint evidence.
- Transparent Zcash only: shielded senders, recipients, and amounts are never inferred.
- Exact arithmetic: monetary and token amounts on Universe endpoints are decimal strings. Never coerce large atomic integers to IEEE-754 floating point.
- Truthful states: proven, partly proven, outside coverage, pending, and unavailable are distinct. Never treat an unavailable authority as a zero balance or zero activity.

## Discovery and capability verification

Always inspect live readiness and coverage before relying on a chain or protocol read:

1. `GET /api/v1/capabilities` (schema `universe-explorer-capabilities-v1`): Bitcoin backend features, database statistics, mining index lag, and address lookup readiness.
2. `GET /api/v1/chains` (schema `universe-chain-capability-v1`): per-chain sync, tip height, lag, supported reads, and degraded reasons for `bitcoin`, `dogecoin`, and `zcash`.
3. `GET /api/v1/universe/protocols` (schema `universe-explorer-protocol-manifest-v1`): protocol registry, chain/network scope, and declared read operations.
4. `GET /api/v1/universe/sources`: live authority status (`ready`, `stale`, `degraded`, `unreachable`, `unconfigured`), checkpoint height, and lag.
5. `GET /api/v1/backend-info`: Bitcoin Core sync state, tip checkpoint, and backend commit identity.

## Supported public read families

### Bitcoin core and mempool reads
- `GET /api/v1/fees/recommended` and `GET /api/v1/fees/precise`
- `GET /api/v1/fees/mempool-blocks`
- `GET /api/mempool`, `GET /api/mempool/recent`, `GET /api/mempool/txids`
- `GET /api/blocks/tip/height`, `GET /api/blocks/tip/hash`, `GET /api/v1/blocks`
- `GET /api/block/:hash`, `GET /api/block/:hash/txs`, `GET /api/block-height/:height`
- `GET /api/tx/:txid`, `GET /api/tx/:txid/status`, `GET /api/tx/:txid/outspends`, `GET /api/tx/:txid/merkle-proof`
- `GET /api/address/:address`, `GET /api/address/:address/txs`, `GET /api/address/:address/utxo`
- `GET /api/v1/mining/pools/:interval`, `GET /api/v1/mining/hashrate/:interval`, `GET /api/v1/mining/reward-stats/:blockCount`
- `GET /api/v1/statistics/:interval` (`2h`, `24h`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y`, `all`)

### Multi-chain reads (Dogecoin and Zcash)
- `GET /api/v1/dogecoin/status?network=mainnet`
- `GET /api/v1/dogecoin/mempool?network=mainnet`
- `GET /api/v1/dogecoin/block/:hash?network=mainnet`, `GET /api/v1/dogecoin/tx/:txid?network=mainnet`, `GET /api/v1/dogecoin/address/:address?network=mainnet`
- `GET /api/v1/zcash/status?network=mainnet`
- `GET /api/v1/zcash/mempool?network=mainnet`
- `GET /api/v1/zcash/block/:hash?network=mainnet`, `GET /api/v1/zcash/tx/:txid?network=mainnet`, `GET /api/v1/zcash/address/:address?network=mainnet`

### Universe asset evidence, transfer receipts, and protocols
- `GET /api/v1/universe/transactions/:txid` (accepts `?chain=bitcoin&network=mainnet`)
- `GET /api/v1/universe/transactions/:txid/assets`
- `GET /api/v1/universe/receipt/:txid` (supports changed-only replay via `?sinceReplayKey=...&onlyAuthorities=...`)
- `GET /api/v1/universe/outpoints/:txid/:vout` and `GET /api/v1/universe/outpoints/:txid/:vout/verdict`
- `GET /api/v1/universe/inscriptions/:id`, `GET /api/v1/universe/runes/:nameOrId`, `GET /api/v1/universe/sats/:sat`
- `GET /api/v1/universe/addresses/:address/holdings?limit=50&offset=0`
- `GET /api/v1/universe/blocks/:reference/assets?chain=bitcoin&network=mainnet`
- `GET /api/v1/universe/protocols/:protocolId/activity?limit=25`
- `GET /api/v1/universe/protocols/:protocolId/objects?limit=25`

### Read-only Data Studio, SSE, and MCP JSON-RPC
- `GET /api/v1/data/catalog`: available datasets, fields, and query bounds.
- `POST /api/v1/data/query`: bounded read-only dataset query.
- `GET /api/v1/data/live/snapshots`: Server-Sent Events stream of live chain snapshots.
- `POST /api/v1/data/mcp/rpc`: read-only MCP JSON-RPC endpoint supporting `tools/list` and `tools/call` (`data_catalog`, `data_query`, `explorer_search`, `explorer_coverage`, `explorer_receipt_compare`). Signing, broadcasting, arbitrary URL fetching, and secret/key inputs are rejected.

### Quantum Readiness and Espresso PQSB-SegWit (Bitcoin mainnet)
- `GET /api/v1/intelligence/quantum/pqsb` (alias `/api/v1/intelligence/quantum/pqsb/feed`): bounded cursor-paginated feed of locally verified Espresso PQSB-SegWit spends from block 978243 to tip (`?limit=25&layout=p2wsh-pins&cursor=...`), plus coverage status and summary totals.
- `GET /api/v1/intelligence/quantum/pqsb/tx/:txid`: per-transaction PQSB-SegWit spend and reciprocal funding-outpoint evidence (returns empty arrays for non-PQSB, unknown-layout, and Legacy PQSB transactions).
- `GET /api/v1/intelligence/quantum/pqsb/health`: verifier version, sync coverage (`978243..tip`), lag, and indexer health.
- Example read: `curl -s "https://explorer.bitcoinuniverse.io/api/v1/intelligence/quantum/pqsb?limit=10"`
- Security estimates reported in `securityEstimate` are attributed to Espresso Systems research; `verification` reflects what Universe Explorer verified locally from its own Bitcoin Core node.

## Error handling and rate limits

- Public endpoints are rate-limited to protect shared indexing capacity. Use bounded concurrency, honor HTTP `429` with exponential backoff and jitter, and cache immutable confirmed blocks/transactions.
- HTTP `503` with a structured error code (`address-backend-unavailable`, `rbf_history_unavailable`, `dogecoin-confirmed-history-unavailable`, `zcash-indexer-unavailable`) indicates an unavailable authority, never an empty result.
- Do not call undocumented or internal paths. Only the single HTTPS origin `https://explorer.bitcoinuniverse.io` is public.
