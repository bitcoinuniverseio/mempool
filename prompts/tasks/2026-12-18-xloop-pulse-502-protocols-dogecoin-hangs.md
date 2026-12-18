# Fix Explorer Pulse 502, Protocols & Dogecoin Loading Hangs, and Mining Reward Dashes

STATUS: completed
OWNER: none
UPDATED: 2026-12-18T17:30:00Z
DONE: Verified live 2026-12-18 17:20 UTC on release 8bcdbb90a. /pulse renders and turns live (6 checked within 25 s; transactions/batch answers 200 in about 5 s, no 502). /protocols lists 28 Bitcoin protocols, with /universe/sources answering 200 in about 2 s. /dogecoin loads fully, node Synced at the live tip. /mining Reward Stats are filled (454.49 BTC, 0.0312 BTC/block, 1.3k sats/tx). Root causes: a sync SQLite scan in the overlay mempool (index hint, backend-apis#280) and a stale Dogecoin RPC port (new loopback bridge).
NEXT: none; batch latency and Dogecoin history follow-ups live in prompts/tasks/explorer-bitcoinuniverse-io-product-evolution.md
BLOCKER: none
REF: https://github.com/bitcoinuniverseio/backend-apis/pull/280, https://github.com/bitcoinuniverseio/mempool/commit/9cd9521a9, https://github.com/bitcoinuniverseio/mempool/pull/203

## Requirements

1. **`/pulse` blank main + HTTP 502:** `https://explorer.bitcoinuniverse.io/pulse` renders blank `<main>` after 20+ seconds due to HTTP 502 on `POST /api/v1/universe/transactions/batch?chain=bitcoin&network=mainnet`.
2. **`/protocols` hang:** `https://explorer.bitcoinuniverse.io/protocols` hangs waiting on `/api/v1/universe/sources?chain=bitcoin&network=mainnet` with no protocol cards rendered.
3. **`/dogecoin` hang:** `https://explorer.bitcoinuniverse.io/dogecoin` stays stuck on `"DOGE Dogecoin Checking..."` with blank skeleton cubes waiting on `/api/v1/dogecoin/dashboard`.
4. **`/mining` dashes:** `https://explorer.bitcoinuniverse.io/mining` renders 3 `-` placeholder dashes under Reward Stats.
5. **Acceptance:** All four routes return HTTP 200 and populate real live data with zero `-` dashes or stuck skeletons.


## Completion Summary (2026-12-18 17:30 UTC)

All four acceptance routes return 200 and fill with live data. The details are in the DONE field above and in the product-evolution task handoff dated 2026-12-18.
