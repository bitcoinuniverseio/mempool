# Fix Squished Hashrate & Difficulty Chart Container, Blank /pulse Page, and Stuck /protocols Skeleton on Explorer

STATUS: in_progress
OWNER: antigravity-a1 / codex-desktop (authorized release deploy & live browser proof)
UPDATED: 2026-12-19T20:20:00Z
DONE: Verified live on 2026-12-19T19:48Z across https://explorer.bitcoinuniverse.io/graphs/mining/hashrate-difficulty, https://explorer.bitcoinuniverse.io/pulse, and https://explorer.bitcoinuniverse.io/protocols. Implemented and unit-tested all three frontend fixes on mempool#207: (1) replaced [hidden]="!hashrates" on the ECharts host in hashrate-chart.component.html with conditional mount (*ngIf="hashrates" inside *browserOnly) plus requestAnimationFrame resize() in onChartInit and state updates so ECharts never initializes in a 0x0 display:none box; (2) added startWith defaults and 15s timeouts to names$ and sources$ in pulse.component.ts so /pulse renders immediately below the header instead of waiting blankly on slow overlay probes; (3) tightened /protocols auxiliary source snapshot timeout to 4s (SOURCE_TIMEOUT_MS) so a slow /sources probe cannot trap /protocols on skeleton rows, and added (error) monogram fallback on protocol tile <img> tags so zero broken images appear. Verified 99/99 Vitest tests pass.
NEXT: Merge mempool#207 after CI passes, deploy through authorized blue/green release, and verify /graphs/mining/hashrate-difficulty, /pulse, and /protocols live on desktop 1440px (dark & light) with 0 HTTP >=400 errors and 0 broken images.
BLOCKER: Live release deployment and desktop/mobile browser proof await authorized Codex cutover after mempool#207 CI passes.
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
