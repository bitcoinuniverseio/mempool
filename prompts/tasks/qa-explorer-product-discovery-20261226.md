# explorer.bitcoinuniverse.io | QA Verification & Core Product Discovery (2026-12-26)

STATUS: pending
OWNER: none
UPDATED: 2026-12-26T00:38:00Z
DONE: Completed 3 consecutive timed Playwright QA passes on https://dev.explorer.bitcoinuniverse.io (00:26:55Z-00:34:55Z) across desktop (1440x900) and mobile (390x844), plus competitive benchmarking against Mempool.space, Ordiscan, UniSat, and OKX Web3. Verified live v3.3.1 (a31ab6c) multi-chain Bitcoin/Dogecoin/Zcash dashboards, search, block 981616, tx 1805003ad5, SegWit address bc1qxy2k, local /saved bookmarks, /mining, /protocols, /tools/workbench, /agents, and /system-status. Logged 8 functional defects and 3 scored core product opportunities.
NEXT: Fix 404 WebSocket handshakes (/api/v1/ws and /api/v1/universe/ws), 403 on /api/v1/universe/transactions/batch (blank /pulse) and POST /api/tx (raw HTML error on /tx/push), /portfolio/new passphrase Locking stall, Genesis 1A1z address hang, intermittent 502 chunk loads, and deploy ABSP/DBTC routes. Then run a 14-day validation experiment for UTXO and PSBT multi-protocol safety verdicts inside Coins held and Workbench.
BLOCKER: none
REF: https://dev.explorer.bitcoinuniverse.io | https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/2026-12-24-explorer-outage-relay-and-routes.md | https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/2026-12-23-explorer-dbtc-absp-pages.md | https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md

## 1. Setup & Prior Coverage

- **Target**: `https://dev.explorer.bitcoinuniverse.io` (strictly dev/staging; production never touched).
- **App Version Observed**: `v3.3.1 a31ab6c` (`Last-Modified: Sat, 19 Dec 2026 19:21:53 GMT`).
- **Execution Host**: `51.161.86.121` (`ubuntu`, `/usr/bin/google-chrome`, headless Playwright with isolated `/tmp/qa-univ-explorer-*` profiles cleaned up after every run).
- **Prior Open Tasks Reviewed (`bitcoinuniverseio/mempool/prompts/tasks`)**:
  - `2026-12-24-explorer-outage-relay-and-routes.md` (`in review` - fee/address outage fixes `#233`, `#255`, `#256`, relay partial data, 4 added Electrum routes).
  - `2026-12-24-explorer-overlay-source-canary.md` (`in progress` - `#301` bounded Ord/Atomicals reads, gated by host I/O pressure `< 10%`).
  - `2026-12-23-explorer-dbtc-absp-pages.md` (`in progress` - `/protocols/absp`, `/protocols/absp/dbtc`, `/protocols/absp/tx/<hash>`, awaiting `#233` and BSC index).
  - `explorer-bitcoinuniverse-io-product-evolution.md` (`pending`) and `qa-explorer-bitcoinuniverse-2026-12-17.md`.
- **Prior Findings Reviewed (`bitcoinuniverseio/prompts/findings/explorer.bitcoinuniverse.io`)**:
  - `homepage.md` & `web.md` (`EXP-HP-013` WebSocket 404, `EXP-WEB-001` address index, `EXP-WEB-002` protocol endpoints, `EXP-WEB-003` RBF replacements 503, `EXP-WEB-122` invalid route 5xx, `QA-EXP-HP-20261215-01` placeholder & missing security headers).
- **Fresh Journeys Tested This Session**:
  - Live hydration trace, block height `900000` search, live tip block `981616` & Mining dashboard, SegWit address `bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` vs Genesis `1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa`, live transaction `1805003ad5dfaadcf016e0c3f4afc744feb13a8ef71d3fb26d822589011c0d38`, Bookmark `Save` + `/saved` reload persistence, `/portfolio` & `/portfolio/new` encrypted passphrase setup, `/tx/push` invalid hex error handling, `/protocols`, `/protocols/ordinals`, `/protocols/runes`, `/protocols/absp`, `/protocols/absp/dbtc`, `/pulse`, `/dogecoin`, `/zcash`, `/tools/workbench`, `/data`, `/agents`, `/system-status`, and `390x844` mobile layout.

---

## 2. Competitive Comparison (Access Date: 2026-12-26)

### Landscape & Benchmarks

| Dimension | Universe Explorer (Observed on dev) | Mempool.space (Strongest Competing Product) | Ordiscan (Emerging Challenger) | UniSat Explorer / OKX Web3 (Adjacent Services) |
|---|---|---|---|---|
| **Primary Focus** | Multi-chain (BTC, DOGE, ZEC) + 28 Bitcoin metaprotocols + local encrypted portfolio + Script Workbench + MCP | Base-layer Bitcoin, Lightning, Liquid mempool visualization & fee estimation | Deep Ordinals, BRC-20, Runes, Rare Sats inspection & developer API | BRC-20/Runes indexing tied to wallet/marketplace execution |
| **Pricing / Cost** | Free web UI, no account; MCP endpoint exposed on `/agents` | Open-source (AGPL-3.0); public API (~10 req/s informal limit); Mempool Enterprise from \$1,499+/mo; Accelerator Pro preloaded balance | Free (1k req/mo @ 100/min), Standard \$59/mo (1M req/mo), Pro \$199/mo (5M req/mo), plus pay-per-request `x402` USDC API | UniSat API: Free (1k-30k/mo @ 5/s), Specialist ~\$48/mo, Enterprise ~\$360/mo, PAYG \$25-\$500 |
| **Effort & Result** | Single unified search & chain switch across BTC/DOGE/ZEC; currently degraded by 404 WS & 403 batch/push APIs | Single lookup (<2s) for exact mempool queue position, RBF timeline, and projected block ETA | Single lookup for inscription provenance, sat rarity, Runes/BRC-20 parameters | Fast token mint/holder/floor-price lookups paired with trading |
| **Reliability** | Partial on dev (WS 404, Genesis address hang, /pulse 403, /portfolio/new stall, intermittent chunk 502) | High live WebSocket reliability; Accelerator Pro retrospective optimal fee bidding | Reliable REST & x402 API for Ordinals/Runes metadata; lacks base-layer mempool/script tools | Fast token indexing, proprietary/closed backend |

### Concrete Job & Realistic Exception
- **Concrete Job**: Verify a Bitcoin UTXO or transaction across base BTC + embedded metaprotocols (Ordinals, Runes, Rare Sats, Atomicals) and prepare a safe spend or fee bump without burning assets or overpaying fees.
- **Realistic Exception**: A user receives or holds funds on a reused or multi-asset SegWit/Taproot address (`bc1q...` or `bc1p...`) while live WebSocket feeds drop or an overlay indexer is syncing/catching up, and must determine which UTXOs are safe plain BTC vs encumbered by Runes/Ordinals before consolidating or RBF-bumping a stuck transaction.
- **Best Real Workaround Today**: Cross-check `Mempool.space` (mempool queue & RBF status) + `Ordiscan` or `UniSat` (inscription/Rune/rare-sat check) + manual wallet coin-control / spreadsheet tracking before signing in Sparrow or UniSat Wallet.

### Evidence Classification & Future Signal
- **Observed Behavior (Dev)**: `dev.explorer.bitcoinuniverse.io` serves v3.3.1 (`a31ab6c`), renders live BTC (`981,616`), DOGE (`6,513,857`), and ZEC (`3,715,666`) blocks, `bc1qxy2k...` SegWit history, `11/28` live protocols, `/tools/workbench`, and `/agents` MCP docs, while failing WS (`404`), `/pulse` batch (`403`), `/tx/push` (`403`), and `/portfolio/new` lock.
- **Published Claims (Dated 2026-12-26 access)**: Mempool.space Enterprise (`mempool.space/enterprise`, accessed 2026-12-26) offers unmetered APIs and Accelerator Pro retrospective optimal fee bidding; Ordiscan (`ordiscan.com/docs/api`, accessed 2026-12-26) publishes \$0/\$59/\$199 tiers plus `x402` USDC pay-per-request access without API keys; UniSat (`docs.unisat.io`, accessed 2026-12-26) publishes 5-10 req/s developer/enterprise tiers and PAYG credits.
- **Forecast**: **Agent-native pay-per-request APIs (`x402`) and wallet-integrated pre-sign UTXO safety checks** will compress standalone explorer traffic. Signal: Ordiscan adopting `x402` USDC per-request billing without API keys and wallet-explorers (UniSat, OKX Web3) bundling asset-aware coin selection directly into transaction prep. Explorers like Universe (which already exposes `/agents` MCP) must convert their multi-protocol data + Workbench into actionable UTXO/PSBT safety primitives rather than passive read-only pages.

---

## 3. Timed 3-Pass Live QA Execution Log

| Pass | Scope | `start_utc` | `end_utc` | Duration | Key Actions Executed |
|---|---|---|---|---|---|
| **Pass 1** | Homepage + Core Ordinary Success (1440x900) | `2026-12-26T00:25:53Z` (initial) / `00:26:55Z` (hydrated) | `2026-12-26T00:27:47Z` | ~1m 15s active | Inspected `/` HTML, headers, hydration timing (22.6s initial), Genesis block link, `/tx/push`, `/portfolio`, and live search for block `900000`. |
| **Pass 2** | Condition Changes, Chains, Portfolio, Broadcast Validation (1440x900) | `2026-12-26T00:28:10Z` (2a) / `00:29:05Z` (2b) | `2026-12-26T00:30:56Z` | ~2m 28s active | Tested `/tx/push` invalid hex (`deadbeef1234`), `/portfolio` lookup + `Try an example` + reload, `/address/1A1z...` vs `/address/bc1qxy2k...`, `/protocols`, `/protocols/absp`, `/protocols/absp/dbtc`, `/pulse`, `/mining`, `/dogecoin`, `/zcash`, `/system-status`. |
| **Pass 3** | Deep Probe, Save/Track Persistence, Live Tx/Block, Mobile 390x844 | `2026-12-26T00:31:26Z` (3a) / `00:34:03Z` (3b) | `2026-12-26T00:34:55Z` | ~3m 08s active | Clicked `Save` & `Detailed` on `bc1qxy2k...`, verified `/saved` persistence across reload, inspected live tx `1805003ad5...` & block `981616`, tested `/portfolio/new` passphrase lock, `/tools/workbench`, `/data`, `/agents`, `/protocols/runes`, `/protocols/ordinals`, and 5 routes at `390x844` mobile. |

---

## 4. Verified Capabilities

| Section / Feature | Role / State | Platform | Status | Concrete Proof Observed |
|---|---|---|---|---|
| **Homepage & Value Proposition (`/`)** | Anonymous visitor | `homepage` | `partial` | HTTP 200, v3.3.1 `a31ab6c`, `0` horizontal overflow at 1440px, 20 images loaded after hydration; however WebSocket 404 keeps header `Offline`, fee card on `Updating fee estimates. Retry`, and `Latest transactions` / `Recent replacements` tables empty. |
| **Chain Search (`900000`)** | Anonymous visitor | `web` | `passed` | Typing `900000` in `Search the chain` displays `BLOCK HEIGHT Go to "900000"` dropdown and navigates to `/block/000000000000000000010538edbfd2d5b809a33dd83f284aeea41c6d0d96968a`. |
| **Live Block Detail (`/block/981616`)** | Anonymous visitor | `web` | `passed` | Displays Block `981616`, timestamp `2026-12-26 02:24:29`, `1.61 MB`, `0.15 - 150 sat/vB`, typical fee `~0.16 sat/vB`, `0.007 BTC` total fees, `3.132 BTC` miner reward, `Foundry USA`, and `7,112 transactions` with pagination controls. |
| **Live Transaction Detail (`/tx/1805003ad5...`)** | Anonymous visitor | `web` | `passed` | Displays `0.0081178 BTC`, `Confirmed · block 981,592`, `1 From / 2 To`, `2.75 sat/vB` (`603 sats`), `Features: RBF`, `Flow` diagram toggle, inputs/outputs (`1CZZHFE...` -> `bc1qxy2k...` + `bc1qkuyg...`), and `Technical details`. |
| **Address Lookup & Local Bookmarks (`/address/bc1qxy2k...`, `/saved`)** | Anonymous visitor | `web` | `partial` | `bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` renders `4.00982758 BTC`, `1,188` txs, `SegWit`, `16.8799 BTC` received, `Simple`/`Detailed` toggle, and `Save` persists `universe.bookmarks.v2` in `localStorage` across `/saved` reloads. Genesis `1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa` stays stuck on `Loading address`. |
| **Multi-Chain Dashboards (`/dogecoin`, `/zcash`, `/mining`)** | Anonymous visitor | `web` | `passed` | Dogecoin shows block `6,513,857`, `0.013 DOGE/kB`, `43` waiting; Zcash shows block `3,715,666`, `0.00002 ZEC`, `2` waiting; Mining shows `452.54 BTC` 24h rewards, `847 EH/s`, `134.68T` difficulty, `13` pools, `890` blocks/week. |
| **Protocols Registry (`/protocols`, `/protocols/runes`, `/protocols/ordinals`)** | Anonymous visitor | `web` | `partial` | `/protocols` loads 28 protocols (`11 Live`, `17 Not live yet`, 0 broken images on desktop); `/protocols/runes` & `/protocols/ordinals` load metadata up to block `981,615`, while live activity fails on 403 batch API and `/protocols/absp` is not deployed. |
| **Developer & Agent Surfaces (`/tools/workbench`, `/agents`, `/system-status`)** | Developer / AI Agent | `web` | `passed` | `/tools/workbench` exposes Script/Descriptor/PSBT/Input check/Miniscript/Taproot tree tabs; `/agents` renders live BTC/DOGE/ZEC heights, MCP URL (`.../api/v1/data/mcp/rpc`), `AGENTS.md`, `llms.txt`, `OpenAPI`; `/system-status` shows live chain heights and `7 of 22` protocol status. |
| **Portfolio, Pulse, Broadcast, Data (`/portfolio/new`, `/pulse`, `/tx/push`, `/data`)** | Anonymous visitor | `web` | `failed` | `/portfolio/new` passphrase lock stalls on `Locking...`; `/pulse` renders blank body (`403` batch API); `/tx/push` renders raw HTML in error (`403`); `/data` stays on `Loading...`. |
| **Mobile Responsive Layout (`390x844`)** | Mobile visitor | `web` | `partial` | `0px` horizontal overflow (`scrollW === 390`) on `/`, `/address/*`, `/protocols`, `/portfolio`, `/mining`, with `312px` usable search input and dismissible PWA banner (`121px` header + `160px` banner prior to dismiss). |
| **Native Mobile (`ios`, `android`) & Chrome Extension** | N/A / Out of scope | `ios`, `android`, `chrome-extension` | `untested` | Per `bitcoinuniverseio/prompts/AGENTS.md`, Universe has no iOS or Android apps (`ios`/`android` not applicable). `has_shared_ext_module` is `False`; Universe Wallet Chrome extension was out of scope for this audit. |

---

## 5. Functional Defects

### `QA-EXPLORER-20261226-D01` - WebSocket Handshake 404 Across All Routes Leaves Live Feeds Offline & Fee/Tx Cards Stuck
- **Timestamp**: `2026-12-26T00:26:55Z`
- **Priority**: `P1`
- **Status**: `open` (reproduces prior `EXP-HP-013`)
- **Platform**: `homepage`, `web`
- **Location**: `wss://dev.explorer.bitcoinuniverse.io/api/v1/ws` and `wss://dev.explorer.bitcoinuniverse.io/api/v1/universe/ws`
- **Expected vs Actual**: Expected WebSocket upgrade (`101 Switching Protocols`) streaming live blocks, fees, recent transactions, and replacements. Actual: Every route logs `WebSocket connection to 'wss://dev.explorer.bitcoinuniverse.io/api/v1/ws' failed: Error during WebSocket handshake: Unexpected response code: 404` (and `/api/v1/universe/ws` 404 on `/zcash`). Header shows `Offline`/`Reconnecting`, homepage `Transaction fees` shows `"Updating fee estimates. Retry"` / `"Fee estimates unavailable. Retry"`, `Recent replacements` and `Latest transactions` tables are empty, and `/data` stays on `"Loading..."`.
- **Steps to Reproduce**:
  1. Open `https://dev.explorer.bitcoinuniverse.io/` or `/zcash` or `/data` in Chrome.
  2. Open DevTools Network/Console and wait 8-10 seconds.
- **Evidence**: Pass 1/2/3 browser console error logs across `/`, `/address/*`, `/saved`, `/mining`, `/block/*`, `/tools/workbench`, `/data`, `/agents`, `/protocols/*`, `/zcash`, `/system-status`.
- **Impact**: Real-time mempool updates, fee estimation cards, live transaction tables, and `/data` streams appear broken or permanently loading to every visitor.
- **Proposed Correction**: Fix reverse-proxy WebSocket upgrade routing for `/api/v1/ws` and `/api/v1/universe/ws` on `dev.explorer.bitcoinuniverse.io`, and add HTTP polling fallback for fee/tx summary panels when WS is unavailable.

### `QA-EXPLORER-20261226-D02` - `/api/v1/universe/transactions/batch` Returns HTTP 403, Rendering `/pulse` Completely Blank
- **Timestamp**: `2026-12-26T00:30:10Z`
- **Priority**: `P1`
- **Status**: `open`
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/pulse` & `/protocols/ordinals` (`POST /api/v1/universe/transactions/batch?chain=bitcoin&network=mainnet`)
- **Expected vs Actual**: Expected live protocol activity feed on `/pulse` and live activity items on `/protocols/ordinals`. Actual: `/api/v1/universe/transactions/batch` returns `HTTP 403`; `/pulse` renders only header and footer with zero body content.
- **Steps to Reproduce**:
  1. Navigate to `https://dev.explorer.bitcoinuniverse.io/pulse` or `/protocols/ordinals`.
  2. Observe network responses and rendered main content.
- **Evidence**: Pass 2b `/pulse` DOM text (`header` + `footer` only) and Pass 3b network trace (`status: 403` twice on `/api/v1/universe/transactions/batch?chain=bitcoin&network=mainnet`).
- **Impact**: Primary protocol live-feed page (`/pulse`, linked in top nav) is completely empty.
- **Proposed Correction**: Inspect WAF/proxy or auth middleware blocking `POST /api/v1/universe/transactions/batch` on `dev`, and render an explicit degraded-status message on `/pulse` if the batch reader fails.

### `QA-EXPLORER-20261226-D03` - `POST /api/tx` on `/tx/push` Returns HTTP 403 With Raw `<!doctype html>` Displayed in UI
- **Timestamp**: `2026-12-26T00:28:40Z`
- **Priority**: `P1`
- **Status**: `open`
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/tx/push` (`POST /api/tx`)
- **Expected vs Actual**: Expected structured `400` JSON validation error (e.g. `"Invalid transaction hex"`) rendered cleanly in the UI. Actual: `POST /api/tx` returns `HTTP 403` with `index.html`, and the UI prints `"Failed to broadcast transaction: <!doctype html> <html lang=\"en-US\" dir=\"ltr\">..."` verbatim.
- **Steps to Reproduce**:
  1. Visit `https://dev.explorer.bitcoinuniverse.io/tx/push`.
  2. Paste `deadbeef1234` in the raw transaction textarea and click `Send`.
- **Evidence**: Pass 2 `api_errors` (`POST /api/tx` -> `403`, `1849ms`) and `journeys.tx_push_invalid.text`.
- **Impact**: Users attempting to broadcast a signed transaction cannot submit via `POST /api/tx` and see broken raw HTML error output.
- **Proposed Correction**: Route `POST /api/tx` to the backend broadcast handler instead of WAF/SPA HTML fallback, and sanitize non-JSON HTTP errors in the Angular broadcast error handler.

### `QA-EXPLORER-20261226-D04` - Encrypted Portfolio Setup (`/portfolio/new`) Stalls on `"Locking..."` and Loses Progress on Reload
- **Timestamp**: `2026-12-26T00:34:25Z`
- **Priority**: `P1`
- **Status**: `open`
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/portfolio/new`
- **Expected vs Actual**: Expected clicking `Lock and continue` with matching passphrases to create an encrypted local vault, advance to Step 3 (`Add`), and persist after adding an address. Actual: Button stays on `"Locking..."`, never reaches Step 3 within 6.5s, writes no portfolio key to `localStorage`, and resets to Step 1 (`Choose`) upon reload.
- **Steps to Reproduce**:
  1. Open `/portfolio/new` (or click `Track` from an address page).
  2. Select `Create from one address`, enter matching passphrases, and click `Lock and continue`.
  3. Wait 6+ seconds, then reload the page.
- **Evidence**: Pass 3b `portfolio_create` (`pCount: 2`, `step3Text` showing `Locking...`, `lsKeys` lacking any portfolio entry, `afterReloadText` reset to Step 1).
- **Impact**: Primary advertised `"Track any wallet. Free and private."` encrypted portfolio onboarding flow cannot be completed.
- **Proposed Correction**: Profile WebCrypto key derivation / worker initialization on `/portfolio/new`, add error surfacing if `crypto.subtle` or IndexedDB fails, and advance cleanly to Step 3 with timeout/error feedback.

### `QA-EXPLORER-20261226-D05` - Genesis Address `/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa` Remains Stuck on `"Loading address"`
- **Timestamp**: `2026-12-26T00:29:45Z`
- **Priority**: `P2`
- **Status**: `open`
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa`
- **Expected vs Actual**: Expected balance, transaction count, and paginated history within a few seconds (comparable to `bc1qxy2k...`). Actual: Remains stuck on `"Loading address"` with 3 shimmer placeholders after >18s, whereas `bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` renders `4.00982758 BTC` and `1,188` transactions.
- **Steps to Reproduce**:
  1. Click `"Satoshi's address"` on `/` or navigate to `/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa`.
  2. Wait 18+ seconds.
- **Evidence**: Pass 2b `routes.address_1A1zP1eP` vs `routes.address_bc1qxy2k`.
- **Impact**: High-UTXO/legacy addresses and the homepage's featured `"Satoshi's address"` quick-try chip appear broken.
- **Proposed Correction**: Apply bounded summary/pagination reads (as tracked in `#256`) and surface a progressive partial summary or timeout fallback instead of an indefinite loading skeleton.

### `QA-EXPLORER-20261226-D06` - Intermittent HTTP 502 on Lazy Angular Chunk (`8064.783fd2708d7506cf.js`) Causes Blank White Screen
- **Timestamp**: `2026-12-26T00:28:15Z`
- **Priority**: `P2`
- **Status**: `open`
- **Platform**: `homepage`, `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/` (`8064.783fd2708d7506cf.js`)
- **Expected vs Actual**: Expected static bundle chunks to serve HTTP 200 reliably with cache headers. Actual: Two asset requests returned HTTP 502, triggering `ERROR ChunkLoadError: Loading chunk 8064 failed` and leaving `document.body.innerText` empty (`""`) after 8s.
- **Steps to Reproduce**:
  1. Load `https://dev.explorer.bitcoinuniverse.io/` in a clean browser context.
  2. Observe console and network during initial chunk fetches.
- **Evidence**: Pass 2 `console_errors` (`Failed to load resource: 502`, `ChunkLoadError: Loading chunk 8064 failed`) and `home_after_8s.text === ""`.
- **Impact**: Intermittent blank-screen failure on cold landing.
- **Proposed Correction**: Serve immutable hashed JS/CSS chunks directly from edge/CDN cache without proxying through overloaded origin workers, and add an automatic chunk-retry handler in Angular's router/error handler.

### `QA-EXPLORER-20261226-D07` - Dec 19 Frontend Build on Dev Lacks `/protocols/absp` and `/protocols/absp/dbtc` Routes
- **Timestamp**: `2026-12-26T00:30:05Z`
- **Priority**: `P2`
- **Status**: `open`
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/protocols/absp` & `/protocols/absp/dbtc`
- **Expected vs Actual**: Expected ABSP token directory and DBTC token page per `2026-12-23-explorer-dbtc-absp-pages.md`. Actual: `/protocols/absp` renders `"Protocol not found / We do not know this protocol."` and `/protocols/absp/dbtc` redirects to `/`. Root HTML `Last-Modified` is `Sat, 19 Dec 2026 19:21:53 GMT` (`v3.3.1 a31ab6c`).
- **Steps to Reproduce**:
  1. Navigate to `/protocols/absp` and `/protocols/absp/dbtc`.
- **Evidence**: Pass 2b `routes['/protocols/absp']` and `routes['/protocols/absp/dbtc']` (`url: https://dev.explorer.bitcoinuniverse.io/`).
- **Impact**: Recent ABSP/DBTC work cannot be verified on staging until the newer frontend build is deployed.
- **Proposed Correction**: Deploy the merged frontend build containing `ux/absp-dbtc-42` / `#249` to `dev.explorer.bitcoinuniverse.io` once `#233` lands.

### `QA-EXPLORER-20261226-D08` - Missing HTTP Security Headers & Slow Cold Hydration (22.6s)
- **Timestamp**: `2026-12-26T00:27:18Z`
- **Priority**: `P3`
- **Status**: `open` (partially carries forward `QA-EXP-HP-20261215-01` security headers; 128B placeholder fixed)
- **Platform**: `homepage`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/` HTTP response headers
- **Expected vs Actual**: Expected standard `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options`, and `X-Content-Type-Options` headers plus fast initial hydration. Actual: All four security headers are `null` on `/` and initial cold hydration took `22,610 ms` in Pass 1 (Pass 1 diagnostic showed `bodyLen: 0` at 2s and `"Checking..."` shell at 5s).
- **Steps to Reproduce**:
  1. Fetch `https://dev.explorer.bitcoinuniverse.io/` and inspect response headers and load waterfall.
- **Evidence**: Pass 1 `homepage.securityHeaders` (all `null`) and `homepage.hydrateMs: 22610`.
- **Impact**: Weakens clickjacking/MIME-sniffing defense and delays first meaningful interactive render.
- **Proposed Correction**: Add standard security headers at edge/nginx and defer non-critical background API/chunk calls until after initial route hydration.

---

## 6. Core Product Opportunities (Post-Fix Value Discovery)

These opportunities address recurring real-world burdens that would remain even if all functional defects above were fixed. Observations and hypotheses are explicitly separated.

### `QA-EXPLORER-20261226-O01` - Pre-Spend UTXO Encumbrance & PSBT Asset-Safety Guardrail (Score: 8.8/10 | `web`)
- **Timestamp**: `2026-12-26T00:38:00Z`
- **Person & Triggering Event**: A Bitcoin user, trader, or treasury operator about to consolidate UTXOs, sweep an address, or sign a PSBT after receiving payments on a multi-purpose SegWit or Taproot address.
- **Successful Starting Point (Observed)**: Universe Explorer already displays address balances and `Coins held` (`Read this address's unspent outputs page by page, straight from the chain` with Quick/Careful/Thorough modes), indexes 28 Bitcoin metaprotocols on `/protocols` (11 live: Ordinals, Rare Sats, Runes, Mezcal, Atomicals, Realms, OP_DROP, ChainBloom), and provides `/tools/workbench` with `PSBT` and `Input check` tabs.
- **Remaining Burden**: Those three capabilities sit in separate silos. Even when every API is healthy, a user looking at `bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` (which mixes `0.00005410 BTC` small outputs with `0.008+ BTC` payouts) or pasting a PSBT into Workbench cannot immediately see which UTXOs are safe plain BTC vs encumbered by Runes, Ordinals, Rare Sats, or Atomicals. Today they must copy outpoints across 2-3 explorers or spreadsheets before signing.
- **Frequency & Stakes**: Occurs on every UTXO consolidation, marketplace fill, or treasury sweep (daily to weekly for active users). One mistake permanently burns or mis-routes valuable Runes/Ordinals/Atomicals to fees or recipients.
- **New Capability & Day-One Useful Result**: Unify `Coins held` and `Workbench -> PSBT / Input check` with an inline **Asset-Safety Verdict per UTXO/Input** (`Plain BTC (safe to spend)` / `Holds <Protocol>: <Asset>` / `Unverified (<Protocol> syncing)`) plus a matching MCP tool on `/agents`.
- **Why Repeatedly Used & Tell-a-Friend Result**: Checked before every consolidation or PSBT signature; catching a single hidden Rune or inscription inside an ordinary-looking `546-5,410 sat` UTXO saves an asset on day one.
- **Hidden Clue & Possible False Alarm (Counterexample)**:
  - *Observed clue*: `bc1qxy2k...` contains mixed small and medium outputs (`0.00005410 BTC`, `0.00031812 BTC`, `0.00806370 BTC`) where small outputs visually resemble ordinary payouts or dust.
  - *Counterexample*: A `546-5,410 sat` output could simply be a Lightning/exchange dust payout or an intentional inscription transfer the user *means* to spend. Blocking or hiding the UTXO would be intrusive and wrong.
- **Safe Recovery & Permission Boundary**: Strictly read-only advisory badges; never auto-blocks a broadcast or requests keys; explicitly shows uncertainty (`Unverified` rather than `Plain BTC`) whenever any overlay indexer is `Syncing`, `Paused`, or `Coming soon`; user verifies by expanding the exact proof (`txid:vout`, offset/witness/OP_RETURN, and indexed block height).
- **Strongest Alternative & Remaining Gap**: `Ordiscan` + `UniSat` + `Mempool.space` Goggles. Ordiscan/UniSat lack arbitrary PSBT/Script Workbench inspection and multi-chain coverage, while Mempool.space Goggles labels mempool tx heuristics rather than full multi-protocol per-UTXO spend safety across Atomicals/Alkanes/OP_DROP.
- **Measurable Target to Beat**: Return a verified multi-protocol UTXO/PSBT safety verdict in **< 3 seconds** from one paste (vs ~3-5 minutes checking multiple explorers and spreadsheets).
- **Predicted Competitive Threat**: Wallets (UniSat, Xverse, OKX) embedding pre-sign asset simulation natively, and Ordiscan `x402` APIs powering third-party wallet guardrails.
- **Hypothesis, Experiment & Rejection Criterion**:
  - *Hypothesis*: Users inspecting addresses or PSBTs on an explorer will run an inline UTXO safety check prior to signing if it requires zero wallet connection.
  - *Experiment*: Ship a read-only `"Check UTXOs for assets"` action in `Coins held` and `Workbench -> PSBT` backed by the 11 live protocol indexers for 14 days.
  - *Outcome Measure*: Percentage of address/workbench sessions running the safety check and repeat checks within 7 days.
  - *Reject Reason*: Reject if < 5% of address/workbench sessions trigger the check or if syncing/uncertain verdicts exceed 25% of checks on active addresses.

### `QA-EXPLORER-20261226-O02` - Cross-Chain RBF / CPFP Fee-Bump Advisor With Live Mempool Clearance Plan (Score: 7.9/10 | `web`)
- **Timestamp**: `2026-12-26T00:38:00Z`
- **Person & Triggering Event**: A sender or recipient staring at an unconfirmed transaction (or a user about to broadcast via `/tx/push`) during congestion, unsure whether it will confirm in their target window or exactly how many sats are needed for a valid RBF or CPFP bump.
- **Successful Starting Point (Observed)**: Transaction pages already detect `Features: RBF` (observed on `1805003ad5...`), show exact `sat/vB` and total sats (`2.75 sat/vB - 603 sats`), track `Recent replacements` on `/`, and link to `/tx/push` (which already includes max fee rate and burn caps).
- **Remaining Burden**: Even with healthy WebSocket/fee APIs, the explorer shows passive fee numbers without computing the **exact BIP-125 replacement delta** (accounting for descendant size and minimum relay increment) or **CPFP child fee required** across BTC/DOGE/ZEC, forcing users to open external calculators or guess in their wallet until the node rejects an underfunded replacement.
- **New Capability & Day-One Useful Result**: An inline `"Confirm faster?"` advisor on unconfirmed transactions that computes exact RBF total fee / sat delta vs CPFP child fee for `Next block`, `30 min`, and `1 hour` targets, while flagging if an output carries tracked assets (tying into `O01`).
- **Counterexample (False Alarm)**: When mempool demand is low (as observed on block `981616` with `Typical fee ~0.16 sat/vB`), a `1 sat/vB` tx is already in the next projected block; recommending an RBF bump would waste user fees. The advisor must explicitly state `"No bump needed: projected for next block"` when projected ETA <= target.
- **Safe Recovery & Permission Boundary**: Purely local/read-only math using mempool state and tx vbytes; user verifies by checking the projected block stack; never prompts for seeds/keys.
- **Strongest Alternative & Gap**: `Mempool.space` shows projected block ETAs and paid out-of-band `Mempool Accelerator`, but does not calculate free self-service BIP-125 RBF vs CPFP sat deltas across BTC/DOGE/ZEC.
- **Measurable Target to Beat**: Exact RBF/CPFP sat-delta recommendation in **< 15 seconds** from opening an unconfirmed tx (zero external fee calculators needed).
- **Predicted Competitive Threat**: Wallet-native one-click RBF buttons and Mempool Accelerator Pro automating fee bumping for high-volume senders.
- **Hypothesis, Experiment & Rejection Criterion**:
  - *Hypothesis*: Users visiting unconfirmed transactions want exact fee-bump numbers before switching to their wallet or `/tx/push`.
  - *Experiment*: Add the read-only RBF/CPFP delta calculator to unconfirmed tx pages for 14 days.
  - *Outcome Measure*: Interaction rate on unconfirmed tx pages and reduction in underfunded `/tx/push` rejections.
  - *Reject Reason*: Reject if < 3% of unconfirmed tx views open the calculator or if BIP-125 ancestor estimates diverge from node acceptance by > 10% during fee spikes.

### `QA-EXPLORER-20261226-O03` - Proof-Height & Indexer-Freshness Stamped Portfolio Reconciliation (Score: 7.2/10 | `web`)
- **Timestamp**: `2026-12-26T00:38:00Z`
- **Person & Triggering Event**: A multi-chain holder or AI agent operator (`Claude`/`Cursor` via `/agents` MCP) reconciling balances across Bitcoin, Dogecoin, Zcash, and metaprotocols in `/portfolio` or `/saved`.
- **Successful Starting Point (Observed)**: Universe Explorer already frames its core promise around *"activity while it is still forming, and tells you how much of it is proven"*, offers encrypted local `/portfolio` with BTC/DOGE/ZEC sample tracking, and reports exact per-chain tips and protocol coverage (`7 of 22` / `11 of 28` live) on `/system-status`.
- **Remaining Burden**: Today `/portfolio` and `/address` do not attach the proof height or protocol freshness state to holdings or offer a verifiable snapshot export. A user seeing `0` for an asset cannot tell without visiting `/system-status` whether the balance is truly zero or whether that protocol indexer is `Syncing`/`Paused`.
- **New Capability & Day-One Useful Result**: Compact proof-height & freshness pill (`Verified BTC #981,616; 11/28 protocols live`) on Portfolio/Address holdings when protocol views are active, plus one-click local CSV/JSON reconciliation export stamped with block heights and unconfirmed deltas.
- **Counterexample (False Alarm)**: Showing stale-protocol alerts on a plain BTC address lookup when the user never asked about metaprotocols would create alarm fatigue; show protocol freshness inline only when viewing protocol balances or exporting full multi-asset snapshots.
- **Safe Recovery & Permission Boundary**: Computed strictly client-side from public chain tips and local encrypted portfolio data; exports stay on-device unless user saves/copies.
- **Strongest Alternative & Gap**: `Arkham` and `CoinTracker`/`Koinly` portfolio trackers lack Zcash/Dogecoin + Bitcoin metaprotocol proof-height stamps and require cloud accounts/APIs instead of local-only zero-account encryption.
- **Measurable Target to Beat**: Generate a block-height-stamped multi-chain reconciliation export in **< 5 seconds** without leaving the browser or creating an account.
- **Predicted Competitive Threat**: Privacy-preserving local portfolio trackers and AI agents querying MCP directly for reconciled snapshots.
- **Hypothesis, Experiment & Rejection Criterion**:
  - *Hypothesis*: Multi-chain/protocol users hesitate to trust explorer portfolio totals when protocol coverage is partial unless proof heights are inline.
  - *Experiment*: Add inline chain tip + live-protocol count stamps and JSON/CSV export to `/portfolio` once `/portfolio/new` is unblocked.
  - *Outcome Measure*: Export usage rate and repeat `/portfolio` visits over 14 days.
  - *Reject Reason*: Reject if < 5% of active portfolio users trigger an export or expand proof freshness details.
