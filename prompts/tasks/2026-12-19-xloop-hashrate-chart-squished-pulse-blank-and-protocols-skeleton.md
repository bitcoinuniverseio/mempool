# Fix Squished Hashrate & Difficulty Chart Container, Blank /pulse Page, and Stuck /protocols Skeleton on Explorer

STATUS: pending
OWNER: none
UPDATED: 2026-12-19T19:50:00Z
DONE: Verified live on 2026-12-19T19:48Z across https://explorer.bitcoinuniverse.io/graphs/mining/hashrate-difficulty, https://explorer.bitcoinuniverse.io/pulse, and https://explorer.bitcoinuniverse.io/protocols.
NEXT: Fix the ECharts container width/height initialization on `/graphs/mining/hashrate-difficulty` so the chart renders full-width instead of collapsing to ~90x90px with overlapping axis/legend text, restore `/pulse` page rendering (currently blank white/empty body below header), and resolve `/protocols` stuck skeleton loader rows + broken image (`1/4`), then verify live with `0` HTTP errors and clean layout.
BLOCKER: none
REF: Live audit 2026-12-19T19:48Z (`https://explorer.bitcoinuniverse.io/graphs/mining/hashrate-difficulty`, `https://explorer.bitcoinuniverse.io/pulse`, `https://explorer.bitcoinuniverse.io/protocols`)

## Requirements

1. **`/graphs/mining/hashrate-difficulty`:** ECharts chart collapses into a ~90x90px square on desktop (`1440px`), overlapping `1.2 ZH/s`, `Hashrate`, and `Difficulty` labels while sibling charts (`/graphs/mining/pools-dominance`, `/graphs/mining/block-fees-subsidy`) render full width. Ensure the chart container has explicit non-zero dimensions and calls `resize()` after mount/data load.
2. **`/pulse`:** Renders an empty page below the header/navbar with no feed or status content.
3. **`/protocols`:** Stays stuck indefinitely on skeleton loading bars (`Protocols Loading…`) with `1` broken `<img>`.
4. **Acceptance:** All three routes render populated, full-width, readable dark & light UI on desktop `1440px` with `0` HTTP >=400 errors and `0` broken images.

### Live Audit Update (`2026-12-20T01:18Z`)
- Additional blank main-content routes detected (header straight to footer with empty body):
  - `https://explorer.bitcoinuniverse.io/zcash` (`Zcash Synced` badge visible, dashboard content blank).
  - `https://explorer.bitcoinuniverse.io/dogecoin` (dashboard content blank).
  - `https://explorer.bitcoinuniverse.io/tx/push` (`Broadcast a transaction` page content blank).
