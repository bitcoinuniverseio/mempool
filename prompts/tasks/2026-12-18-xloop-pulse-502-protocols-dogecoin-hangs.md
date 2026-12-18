# Fix Explorer Pulse 502, Protocols & Dogecoin Loading Hangs, and Mining Reward Dashes

STATUS: pending
OWNER: none
UPDATED: 2026-12-18T16:43:00Z
DONE: Verified live on 2026-12-18 on https://explorer.bitcoinuniverse.io (/pulse, /protocols, /dogecoin, /mining). Main BTC dashboard and mining pool profiles are healthy and synced.
NEXT: Investigate and fix HTTP 502 on `/api/v1/universe/transactions/batch`, stuck requests on `/api/v1/universe/sources` and `/api/v1/dogecoin/dashboard`, and missing Reward Stats values on `/mining`.
BLOCKER: none
REF: Live audit 2026-12-18 (`https://explorer.bitcoinuniverse.io/pulse`, `/protocols`, `/dogecoin`, `/mining`)

## Requirements

1. **`/pulse` blank main + HTTP 502:** `https://explorer.bitcoinuniverse.io/pulse` renders blank `<main>` after 20+ seconds due to HTTP 502 on `POST /api/v1/universe/transactions/batch?chain=bitcoin&network=mainnet`.
2. **`/protocols` hang:** `https://explorer.bitcoinuniverse.io/protocols` hangs waiting on `/api/v1/universe/sources?chain=bitcoin&network=mainnet` with no protocol cards rendered.
3. **`/dogecoin` hang:** `https://explorer.bitcoinuniverse.io/dogecoin` stays stuck on `"DOGE Dogecoin Checking..."` with blank skeleton cubes waiting on `/api/v1/dogecoin/dashboard`.
4. **`/mining` dashes:** `https://explorer.bitcoinuniverse.io/mining` renders 3 `-` placeholder dashes under Reward Stats.
5. **Acceptance:** All four routes return HTTP 200 and populate real live data with zero `-` dashes or stuck skeletons.
