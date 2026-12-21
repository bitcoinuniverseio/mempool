# Fix blank `/zcash` & intermittent blank `/dogecoin` dashboards on Universe Explorer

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
