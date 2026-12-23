# Fix blank `/zcash` & intermittent blank `/dogecoin` dashboards on Universe Explorer

STATUS: completed
OWNER: none
UPDATED: 2026-12-21T14:30Z
DONE: /zcash and /dogecoin fill on first load and when switching chains (production release a5d101b91): chain reads are no longer cancelled by live events, every read times out after 20 s and retries, and the edge serves chain reads from a 2 s microcache.
NEXT: none
BLOCKER: none
REF: https://github.com/bitcoinuniverseio/mempool/pull/231

## User Report
Reported via Telegram DM (`@BitcoinOrdinalKing`, 2026-12-21T10:57Z) while testing `https://explorer.bitcoinuniverse.io/`:
> "Oh, really cool / but does not work well for zcash and dogecoin"

## Reproduction (2026-12-21T10:21Z–11:12Z)
1. Navigating to `https://explorer.bitcoinuniverse.io/zcash` renders a blank `<main>` containing only `Zcash ZEC` (`mainLen: 10`), with no live blocks, latest height, mempool summary, or dashboard widgets, even though `/zcash/mempool` (`mainLen: 1375`) and `/zcash/mining` (`mainLen: 3348`) return data.
2. Navigating to `https://explorer.bitcoinuniverse.io/dogecoin` intermittently renders a blank `<main>` containing only `Dogecoin DOGE` on first load, and `/dogecoin/mempool` & `/dogecoin/mining` intermittently stall on `Checking…` with `4/4` broken images (`naturalWidth === 0`) before hydrating on subsequent loads.

## Requirements
- Fix initial route hydration and dashboard rendering for `https://explorer.bitcoinuniverse.io/zcash` and `https://explorer.bitcoinuniverse.io/dogecoin` so both dashboards reliably render live block height, latest blocks, fee/mempool stats, and navigation widgets on first paint without stalling on `Zcash ZEC` / `Dogecoin DOGE` or `Checking…`.
- Audit Zcash and Dogecoin address/tx/block search and sub-routes (`/zcash/mempool`, `/zcash/mining`, `/zcash/graphs`, `/dogecoin/mempool`, `/dogecoin/mining`, `/dogecoin/protocols`, `/dogecoin/graphs`) to ensure zero broken images, resilient timeouts/retries, and clear error/loading states.
- Verify on desktop dark & light modes across cold loads and chain-switcher transitions (`Bitcoin <-> Dogecoin <-> Zcash`).

## Completion Summary (2026-12-21)

- Root cause: the servers were fast (overlay 2 to 180 ms, edge about 78 ms). The client re-read the dashboard and mempool through `switchMap` on every live event, about every 3 s, so on a slow link each read was cancelled before it landed (`ERR_ABORTED`) and the page stayed on its title. The health poll had the same pattern.
- Fix (mempool#231, merged as `e6badb617`): `chain-dashboard.service.ts` and `chain-health.service.ts` use `exhaustMap`, so a read in flight is never cancelled, and every read has a 20 s timeout so a hung read is retried. `chain-dashboard-polling.spec.ts` adds 3 tests (two fail on the old code); 3323 universe specs pass.
- Edge: Hostinger nginx caches the chain reads for 2 s with stale-while-updating (`01-chain-api-cache.conf`, backup in `/root/edge-backup-20261221-chainapi`).
- Deploy: blue/green on universe-indexers-2, live as `a5d101b91` (merged with the other worker's Zcash and Dogecoin showcase commits), candidate 7 of 7, 329 of 329 chunks, 25 of 25 public probes.
- Production check (in-app browser): `/zcash` cold load fills in 3.9 s (before: title only), `/dogecoin` in 1.26 s (before: 9.2 s) with 0 broken images and no "Checking"; switching Dogecoin to Zcash, Zcash to Bitcoin and Bitcoin to Dogecoin all fill (about 250 ms), including in light mode.
- Not delivered: nothing from this task.
