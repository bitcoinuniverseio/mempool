# Fix Squished Hashrate & Difficulty Chart Container, Blank /pulse Page, and Stuck /protocols Skeleton on Explorer

STATUS: pending
OWNER: none
UPDATED: 2026-12-20T13:10:00Z
DONE: Verified locally on built production bundle (desktop 1440px and mobile 390px Playwright E2E + 14/14 modes-check.mjs): /graphs/mining/hashrate-difficulty renders full-width 1160px ECharts plot (fixing 90x90 collapse), /pulse, /protocols, /tx/push, /dogecoin, and /zcash render settled content with 0 broken images, 0 horizontal overflow, and 0 page errors. Fixed #207 CI modes-check.mjs zoom-200 failure (#stage-title gradient fallback + /hub/** mocks).
NEXT: Push and pass genuine protected CI on mempool#207, merge develop -> main, deploy via authorized zero-downtime cutover, and verify all 6 routes live on desktop 1440px/1360px and mobile 390px in dark & light themes.
BLOCKER: Authorized CI pass, protected merge, and Codex production release deployment with live browser proof remain open.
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
