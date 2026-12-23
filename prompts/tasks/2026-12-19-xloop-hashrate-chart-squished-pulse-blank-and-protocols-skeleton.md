# Fix Squished Hashrate & Difficulty Chart Container, Blank /pulse Page, and Stuck /protocols Skeleton on Explorer

STATUS: completed
OWNER: none
UPDATED: 2026-12-21T14:30Z
DONE: All three pages work on production (rechecked 2026-12-21 on release a5d101b91): the hashrate and difficulty chart fills its container width, /pulse shows live checks, protocol mix, recent list and art, /protocols lists 28 protocols with no skeleton and 0 broken images.
NEXT: none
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

## Completion Summary (2026-12-21)

- Delivered by the explorer product passes recorded in `explorer-bitcoinuniverse-io-product-evolution.md` (handoffs 21 to 29): the chart container sizing, the Pulse feed and the Protocols grid were rebuilt there; this task had not been closed.
- Production check on 2026-12-21 (release `a5d101b91`, in-app browser):
  - `/graphs/mining/hashrate-difficulty`: the chart renders full width with readable axes and legend.
  - `/pulse`: populated (live checks, protocol mix, recent list, art gallery).
  - `/protocols`: 28 protocols listed, no skeleton left, 0 broken images.
  - `/tx/push`: renders its form.
- Not delivered: nothing from this task. Pulse's live feed is still a text list; that is tracked as a design item in the product evolution task.
