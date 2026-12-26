# Autonomous QA, UX & Product Improvement: explorer.bitcoinuniverse.io (Staging) - 2026-12-17

STATUS: pending
OWNER: none
UPDATED: 2026-12-18T09:24:00Z
DONE: Completed 2026-12-18 Wave 7 follow-up staging QA (non-browser API/security/WS/multi-chain/Mac128/extension audit + Antigravity Built-In Browser Passes 0, 1, and 2 across dev.explorer.bitcoinuniverse.io and dev.bitcoinuniverse.io/explorer, /index/*, /coverage, /portfolio, /agents, /developers, /legal/*). Preserved full 2026-12-17 baseline below; re-verified 23 prior findings (0 newly fixed, 1 partially improved: QA-EXP-WEB-20261217-03, 22 still reproducing) and appended 11 deduplicated 2026-12-18 findings (0 P0, 5 P1, 5 P2, 1 P3) plus 5 UX opportunities.
NEXT: Deploy the develop Explorer SPA and nginx routing to dev.explorer.bitcoinuniverse.io (replacing the 128B placeholder, enabling multi-chain API prefixes, WebSocket /api/v1/ws, security headers, rate-limit headers, CORS/method alignment, and JSON error contracts), repair staging Electrum/Ord/Ordex/B2 token-media upstreams, stop staging-to-production link/SEO/docs leakage, fix /index/alkanes Mint/Trade and ARC-20 base64 query URLs, and resolve responsive/a11y/holders-modal bugs.
BLOCKER: Dedicated staging frontend https://dev.explorer.bitcoinuniverse.io/ remains undeployed (128B Oct 21 2026 placeholder; backend release 8dc62cecd), blocking direct SPA verification on that host; backend APIs/WS on dev.explorer.bitcoinuniverse.io and integrated Core staging Explorer UI on dev.bitcoinuniverse.io were verified instead. No Apple reviewer or Explorer demo user accounts exist in 1Password Universe vaults (read-only plus non-custodial wallet surface).
REF: https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md, https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md, https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md, https://github.com/bitcoinuniverseio/core/blob/main/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-15.md, https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/pending/2026-12-06-explorer-bitcoinuniverse-io-product-evolution.md

## Scope & Environment

- **Ecosystem:** Bitcoin Universe (`bitcoinuniverseio`, strictly isolated from Open Group repos, vaults, and Chrome profiles)
- **Target Staging Surfaces (production `explorer.bitcoinuniverse.io` untouched; zero mainnet transfers or broadcasts):**
  - Primary dedicated staging host: `https://dev.explorer.bitcoinuniverse.io` (undeployed 128-byte nginx placeholder frontend; live backend API release `8dc62cecd` synced to Bitcoin tip height `980533` -> `980534` during session)
  - Integrated Core staging Explorer & Index workspace: `https://dev.bitcoinuniverse.io/explorer`, `/explorer/inscription/*`, `/index/*`, `/coverage`, `/discover`, `/portfolio`, `/agents`, `/developers`, `/trade/runes/*`, `/trade/names`, `/admin` (bundle `main.beb7802a.js`)
  - Secondary staging parity check: `https://test.bitcoinuniverse.io/explorer` (bundle `main.e91e2505.js`)
- **Active Hands-On Testing Window:** `2026-12-17T09:13:41Z` (`START_EPOCH=1797498821`) to `2026-12-17T09:28:45Z` (`END_EPOCH=1797499725`), **904s (15m04s)** across 15 uninterrupted interactive passes.
- **Apple Reviewer / Demo Account Status:** Checked secret-free `universe_op_index.json` across `Universe - Development` and `Universe - Production` vaults (never printing secrets). Zero Apple reviewer or Explorer demo user accounts exist (only two `bitmap-universe` test DB items exist in `Universe - Development`). Because Explorer is a public read-only blockchain explorer with optional non-custodial wallet connection, no login wall blocked Explorer auditing, though an explicit documented reviewer/demo watch-only fixture and staging test-wallet setup should be added for App Store / Chrome Web Store review readiness.

## Platform Coverage Summary

| Platform | Target / Device | Availability | Key Passes Executed |
|---|---|---|---|
| `homepage` | `https://dev.explorer.bitcoinuniverse.io/` (Desktop `1440x900`, Mobile `390x844`, Dark/Light, HTTP/WS) | Undeployed 128B placeholder | Passes 1, 2, 10, 13, 15: visual inspection, headers, HTTP->HTTPS redirect, `/admin` 403 RBAC, agent discovery, PWA manifest, WebSocket upgrade, backend API/protocol matrix |
| `web` | `https://dev.bitcoinuniverse.io/explorer` + `/index/*` + `/coverage` + `/trade/*` (Desktop `1440x900`, Tablet `768x1024`, Mobile `390x844`, Dark/Light) | Live staging SPA | Passes 3, 5, 8, 11, 12, 13, 14, 15: BTC Legacy/SegWit/Taproot + Dogecoin + name/invalid search, `Cmd+K`, Watchlist bulk add, Protocols, Inscription detail + Make Offer, 13 protocol indexes, Light Mode WCAG contrast, Back/Forward history, keyboard a11y, `/admin` RBAC |
| `ios` | Mac128 temporary iOS 27.2 Simulator (`QA-Uni-Explorer-20261217`, iPhone 18 Pro) | No native iOS Explorer app (`listapps=none`); real iOS 27.2 Safari tested | Pass 4 & 4b: Dark/Light modes on `dev.explorer.bitcoinuniverse.io` and `dev.bitcoinuniverse.io/explorer` BTC + Dogecoin views; simulator deleted cleanly |
| `android` | Mac128 `emulator-5554` (`sdk_gphone64_arm64`, Android 15 API 35, atomic `/tmp/qa_android.lock`) | No native Android Explorer APK; real Android 15 Chrome + deep-link check | Passes 6 & 9: cold-start hydration timing, settled BTC & Dogecoin views, `dev.explorer.bitcoinuniverse.io` viewport, intent deep-link resolution, PWA manifest |
| `chrome-extension` | Universe Wallet MV3 `v1.7.5.8` (`dist/chrome`, ID `flhocpdcjkcfbnopbeigikmlkglccaah`) + repo `_base_v3.json` in isolated Google Chrome for Testing | Loaded live (read-only) | Passes 7 & 14: manifest allowlist/CSP audit, `window.universe` read-only provider calls on staging Explorer, injected global alias enumeration, `sidepanel.html` & popup visual audit |

## Prior Findings Verification

| Original ID | Original Date | Platform | Summary | Status (2026-12-17) | Verification Evidence |
|---|---|---|---|---|---|
| `EXP-HP-001` | 2026-12-05 | homepage | Live fiat/USD price feed unavailable (`-1` / disabled) | **still_reproducing** | `GET /api/v1/prices` returns `{"time":0,"USD":-1,"EUR":-1,...,"state":"disabled"}`; `/api/v1/capabilities` reports `prices.state: "disabled"`. |
| `EXP-HP-004` | 2026-12-05 | homepage | Universe protocol activity card empty/dead | **blocked** | Dedicated staging frontend remains undeployed; `/api/v1/universe/status` shows `4` ready, `7` degraded, `7` unreachable out of `18` sources; `32/39` protocols `BLOCKED`. |
| `EXP-HP-009` | 2026-12-05 | homepage | Search placeholder clips mid-word | **still_reproducing** | Header search trigger on `dev.bitcoinuniverse.io/explorer` clips mid-word as `Search markets, addresses, transa...` / `trans...` at `1440x900` (`p3_01`, `p3_04`, `p5_05`). |
| `EXP-HP-013` | 2026-12-05 | homepage | WebSocket `wss://.../api/v1/ws` outages | **still_reproducing** | `wss://dev.explorer.bitcoinuniverse.io/api/v1/ws` fails immediately with `HTTP/2 404` Express HTML (`Cannot GET /api/v1/ws`). |
| `EXP-WEB-001` | 2026-12-05 | web | Bitcoin Address Index down (`HTTP 502`) | **still_reproducing** | `/api/address/*` and `/api/v1/address/*` return `HTTP 502 {"error":"The Bitcoin address index could not be reached.","code":"upstream-unavailable"}` for Legacy, SegWit, and Taproot; `/api/v1/capabilities` reports `addressLookup.state: "degraded", reachable: false`. |
| `EXP-WEB-002` | 2026-12-05 | web | Majority of Bitcoin protocols unavailable; `/activity` & `/objects` fail | **still_reproducing** | `/api/v1/universe/protocols` shows `32` `BLOCKED` and `7` `VERIFIED READ ONLY`; `/ordinals`, `/runes`, `/bitmap`, `/doginals`, `/zerdinals` return `404 unsupported`; `/alkanes` and `/stamps` return `502 unavailable`; `/brc20` returns `200 unconfigured`; only `/op_drop/activity` returns `200 served`. |
| `EXP-WEB-003` | 2026-12-05 | web | RBF Replacements return `HTTP 503` | **still_reproducing** | Both `/api/v1/replacements` and `/api/v1/tx/<txid>/rbf` return `HTTP 503 {"error":"rbf_history_unavailable",...,"reason":"snapshot-restore-failed"}`. |
| `EXP-WEB-115` | 2026-12-06 | web | SPA Back/Forward traversal destroys loaded address view | **verified_fixed** | Pass 8: navigating BTC -> Dogecoin -> `goBack()` -> `goForward()` cleanly restored both URLs, input value `bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh`, viewing pill, and Dogecoin view. |
| `EXP-WEB-122` | 2026-12-06 | web | Invalid block/tx/address routes return `5xx` | **still_reproducing** | `/api/block/0000...0000` returns `HTTP 500 {"error":"Failed to get block"}`, `/api/tx/0000...0000` returns `HTTP 500 {"error":"Failed to get transaction"}` (both should be `404`), and `/api/address/invalidaddress` returns `HTTP 502` (should be `400`). |
| `EXP-EXT-001` | 2026-12-05 | chrome-extension | No dedicated Universe Explorer Chrome Extension | **still_reproducing** | Only Universe Wallet MV3 exists; `manifest.json` has `omnibox: null` and zero Explorer hover cards or live fee badge. |
| `EXP-EXT-003` | 2026-12-05 | chrome-extension | Universe Wallet MV3 omits Explorer origins | **still_reproducing** | Verified in both built `v1.7.5.8` `manifest.json` and latest repo `_base_v3.json`: `externally_connectable`, `content_scripts[1].matches`, and `frame-src` only list `bitcoinuniverse.io` and `inscribe.bitcoinuniverse.io`. |
| `EXP-EXT-004` | 2026-12-05 | chrome-extension | `window.universe` rejects with plain `[object Object]` & code `4001` | **still_reproducing** | Pass 7 on `dev.explorer.bitcoinuniverse.io`: `getAccounts`, `getPublicKey`, `getNetwork`, `getEcosystemState`, `getCapabilities` all reject with `isError: false`, `String(e) === "[object Object]"`, `{"code":4001,"message":"wallet must has at least one account"}`. |
| `EXP-EXT-005` | 2026-12-05 | chrome-extension | Extension injects 10 redundant `window` globals | **still_reproducing** | Pass 14 `Object.getOwnPropertyNames(window)` on `dev.explorer.bitcoinuniverse.io`: injects all 10 aliases (`TapWallet`, `Tap_Wallet`, `UniverseWallet`, `bitcoinUniverse`, `bitcoinuniverse`, `tapWallet`, `tap_wallet`, `tapwallet`, `universe`, `universewallet`). |
| `EXP-EXT-006` | 2026-12-05 | chrome-extension | Missing Explorer <-> Extension Side-Panel workflow | **still_reproducing** | Pass 7 (`p7_ext_sidepanel.png`): `sidepanel.html` renders identical onboarding screen to popup with zero Explorer pinning or address watch tools. |
| `BU-WEB-002` / `BU-WEB-006` | prior | web | Mempool address proxy `503` and token-media `503` | **still_reproducing** | `dev.bitcoinuniverse.io/dev-api/mempool/api/v1/address/*` returns `503`; `/dev-api/token-media/v1/*` returns `503` across Alkanes (`15`), Stamps (`22`), ARC-20 (`60`), DUST-20 (`9`), Coverage (`3`), and Runes (`1`). |
| `QA-EXP-HP-20261215-01` | 2026-12-15 | homepage | `dev.explorer.bitcoinuniverse.io` serves 128B placeholder without security headers | **still_reproducing** | Pass 1 (`p1_desktop_dark.png`): `Last-Modified: Wed, 21 Oct 2026 10:40:38 GMT`, 128B placeholder, zero HSTS/CSP/X-Frame-Options on root HTML. |
| `QA-EXP-WEB-20261215-02` | 2026-12-15 | web | Third-party `blockchair.com` link & prod `explorer`/`api` leaks | **still_reproducing** | Dogecoin `Open in explorer` links to `https://blockchair.com/dogecoin/address/...`; BTC `EXPLORER` and `Cmd+K` Block/Tx clicks open prod `https://explorer.bitcoinuniverse.io/*`; `test.bitcoinuniverse.io/explorer` sends 15 API requests to prod `https://api.bitcoinuniverse.io/*`. |
| `QA-EXP-WEB-20261215-03` | 2026-12-15 | web | `/index/tap` sends browser requests to `tap-site.trac.network` | **still_reproducing** | Pass 5 (`p5_06_index_tap.png`): browser issues direct requests to `tap-site.trac.network`, banner discloses external host, and main panel renders blank. |
| `QA-EXP-WEB-20261215-04` | 2026-12-15 | web | Inscription detail `404`, blank preview, `Make Offer` collection mislabel | **still_reproducing** | Passes 5 & 8 (`p5_12`, `p8_04`): 2x `404` on `/collection-cache/metadata/.../6fb976ab49...i0`, sad-page iframe icon with `Status: Ready`, `Make Offer` modal says `Collection offer / Bid on any item in inscription:...`. |
| `QA-EXP-WEB-20261215-05` | 2026-12-15 | web | Alkane `2:0` returns `0 results`, duplicate `x` icons, Cmd+K misroutes to SRC-20 | **still_reproducing** | Passes 5 & 11 (`p5_08`): searching `2:0` shows `0 results` + duplicate clear `x` icons; `Cmd+K` routes `2:0` to `/trade/src20/2%3A0` ("2:0 is an SRC-20 token on Bitcoin Stamps"). |
| `QA-EXP-WEB-20261215-06` | 2026-12-15 | web | `/index/brc20` `502`, `/trade/runes/DOGGOTOTHEMOON` stall, `/trade/names` `501` | **partially_fixed** | `/trade/runes/DOGGOTOTHEMOON` now loads price chart and 50 Satflow listings (`p8_05_runes_dog.png`, though 2 background `404`/`503` remain); `/index/brc20` still masks `502` as empty (`p5_09`); `/trade/names` still fails with 2x `HTTP 501` (`p8_05_trade_names.png`). |
| `QA-EXP-WEB-20261215-07` | 2026-12-15 | web | Light Mode low contrast & ignores OS `prefers-color-scheme: light` | **still_reproducing** | Pass 3: cold load under `colorScheme: 'light'` forces `data-theme="dark"`. Pass 14 (`p13_01`): Light Mode inactive protocol count badges (`ALKANES 0`, `DOGECOIN 0`, `OP_RETURN 0`) measure `1.85:1` contrast (`opacity: 0.4`), and `Unavailable` pills blend dark-grey text on 50% black (`~1.77:1`), failing WCAG AA `4.5:1`. |
| `QA-EXP-IOS-20261215-08` | 2026-12-15 | ios | Mobile `Privacy choices` overlap, duplicate `Retry`, stuck `Loading...`, ragged back arrow | **still_reproducing** | Pass 4b (`ios_03_btc_addr_dark.png`) and Pass 9 (`and2_01_btc_settled.png`): sticky `Privacy choices` overlaps error banner & `Retry` on iOS 27.2 Safari; duplicate `Retry` buttons, stuck amber `Loading...`, and ragged back arrow persist on iOS and Android. |
| `QA-EXP-WEB-20261215-09` | 2026-12-15 | web | `More -> Explorer` promises blocks/txs while `/explorer` rejects them; Doge lacks Back/search | **still_reproducing** | Passes 3 & 8: `More` copy says `Blocks, txs & inscriptions`; `/explorer/block/980533` and `/explorer/tx/...` render `Page not found`; Dogecoin view has `hasSearchInput: false`, `hasBackButton: false`. |
| `QA-EXP-WEB-20261215-10` | 2026-12-15 | web | Watchlist Dogecoin bug, duplicate Watchlist cards, `DOGECOIN 0` on BTC, `/index/bitmap` title | **still_reproducing** | Passes 3, 5, 11, 12: duplicate stacked `Watchlist` cards (`p11_01`), `DOGECOIN 0` pill on BTC (`p3_03`), `/index/bitmap` sets `Page not found` title (`p5_10`). |
| `QA-EXP-WEB-20261215-11` | 2026-12-15 | web | `dev.explorer` latency, empty `fee_histogram`, HTML `403` on POST, internal host disclosure | **still_reproducing** | Passes 1, 2, 10: `/api/v1/mempool` returns `fee_histogram: []`; `POST /api/tx` returns HTML `403`; `/api/v1/init-data` still discloses 1 internal infrastructure hostname (`<redacted-internal-host>`). |
| `QA-EXP-EXT-20261215-12` | 2026-12-15 | chrome-extension | Wallet MV3 omits `dev.bitcoinuniverse.io` and `dev.explorer.bitcoinuniverse.io` | **still_reproducing** | Pass 7 manifest audit confirms staging origins are still absent from `externally_connectable`, `content_scripts`, and `frame-src`. |

## New Actionable Findings

### [QA-EXP-HP-20261217-01] `dev.explorer.bitcoinuniverse.io` returns misleading HTTP `200` HTML placeholder for agent, PWA, SEO, and multi-chain API routes and blocks all `POST /api/*` tools with HTML `403`

- **ID:** QA-EXP-HP-20261217-01
- **Timestamp:** 2026-12-17T09:15:44Z
- **Priority:** P1
- **Status:** open
- **Platform:** homepage
- **Location:** `https://dev.explorer.bitcoinuniverse.io` (`/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`, `/.well-known/agent-card.json`, `/dogecoin/api/*`, `/zcash/api/*`, `POST /api/v1/tools/script/decode`, `POST /api/v1/tools/psbt/decode`)
- **Description:** Beyond the undeployed root SPA, the staging nginx configuration on `dev.explorer.bitcoinuniverse.io` misroutes machine-readable endpoints and API methods:
  1. `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`, `/dogecoin/api/v1/blocks/tip/height`, and `/zcash/api/v1/blocks/tip/height` all return **`HTTP 200 text/html`** containing the 128-byte placeholder HTML instead of their proper content types or `404`/`503` JSON errors.
  2. `/.well-known/agent-card.json` falls through to an Apache-formatted `HTTP 404` (`text/html; charset=iso-8859-1`).
  3. `/api/docs` returns `301` -> `/docs/api/rest`, which lands on the 128-byte HTML placeholder.
  4. All `POST` requests to `/api/*` (including read-only developer parser routes `/api/v1/tools/script/decode`, `/api/v1/script/decode`, `/api/v1/tools/psbt/decode`, and `/api/tx`) return **`HTTP 403`** with the 128-byte HTML placeholder rather than JSON responses.
  5. Disabled or unimplemented `GET /api/v1/*` routes (`/api/v1/lightning/statistics/latest`, `/api/v1/services/accelerations`, `/api/v1/audit/blocks`, `/api/v1/mempool/intelligence/summary`) return Express HTML `404` (`<pre>Cannot GET ...</pre>`) instead of structured JSON `404` errors.
- **Steps to Reproduce:**
  1. Run `curl -i https://dev.explorer.bitcoinuniverse.io/openapi.json` and `curl -i https://dev.explorer.bitcoinuniverse.io/dogecoin/api/v1/blocks/tip/height`.
  2. Run `curl -i https://dev.explorer.bitcoinuniverse.io/.well-known/agent-card.json`.
  3. Send a `POST` request with JSON `{"hex":"76a914...88ac"}` to `https://dev.explorer.bitcoinuniverse.io/api/v1/tools/script/decode`.
  4. Run `curl -i https://dev.explorer.bitcoinuniverse.io/api/v1/audit/blocks`.
- **Evidence:**
  - Pass 1 (`pass1_results.json`): `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml` all returned `200`, `content-type: text/html`, `128B`; `/.well-known/agent-card.json` returned `404 text/html; charset=iso-8859-1`.
  - Pass 2 & Pass 15 (`pass2_api_results.json`, `pass15_results.json`): `/dogecoin/api/v1/blocks/tip/height` and `/zcash/api/v1/blocks/tip/height` returned `200 text/html 128B`; `POST /api/v1/tools/script/decode` and `POST /api/v1/tools/psbt/decode` returned `403 text/html 128B`; `/api/v1/audit/blocks` returned `404 text/html` (`Cannot GET /api/v1/audit/blocks`).
- **Proposed Fix:** Scope nginx SPA fallback strictly to non-API, non-well-known, non-file-extension paths; return JSON `404`/`503` for all `/api/*`, `/dogecoin/api/*`, and `/zcash/api/*` paths; allow safe read-only `POST` developer decoder routes while keeping broadcast endpoints explicitly controlled with JSON errors; publish real `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/.well-known/agent-card.json`, and `/manifest.webmanifest` assets on staging.
- **User Impact:** AI agents, wallets, multi-chain SDK clients, and browsers receive HTTP `200` HTML where they expect JSON/Markdown/Manifest payloads, causing silent parse failures instead of clear capability degradation.

---

### [QA-EXP-WEB-20261217-02] `/index/ordinals` fails with 6x `HTTP 503` (`0 Collections`), while `/index/drc20`, `/index/doginals`, `/index/op20`, and `/index/mezcal` render completely empty and `/index/dust20` fails 9x token-media `503`s

- **ID:** QA-EXP-WEB-20261217-02
- **Timestamp:** 2026-12-17T09:25:16Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/index/ordinals`, `/index/drc20`, `/index/doginals`, `/index/op20`, `/index/mezcal`, `/index/dust20`
- **Description:** Systematic audit across protocol index surfaces on staging reveals broad upstream indexing and media failures beyond BRC-20/Alkanes/ARC-20/Stamps:
  1. `/index/ordinals` triggers 6 `HTTP 503` responses against `/dev-api/api/ordex/orders?protocol=ordinals...` and `/dev-api/unisat/v3/market/collection/auction/actions`, resulting in `7D Volume: -`, `7D Sales: -`, and `0 Collections`.
  2. `/index/drc20` (`Nothing to show right now. Retry`), `/index/doginals` (empty catalog), `/index/op20` (`TOKENS 0 / No OP-20 deployments found`), and `/index/mezcal` (`0 ETCHINGS`) all render empty data tables with no service status explanation.
  3. `/index/dust20` loads 36 tokens, but fails 9 token-logo requests with `HTTP 503` on `/dev-api/token-media/v1/dust20/*/content`.
- **Steps to Reproduce:**
  1. Open `https://dev.bitcoinuniverse.io/index/ordinals` with network logging enabled and wait 4s.
  2. Navigate sequentially to `/index/drc20`, `/index/doginals`, `/index/op20`, `/index/mezcal`, and `/index/dust20`.
- **Evidence:**
  - Pass 12 (`pass12_results.json`): `/index/ordinals` logged `errCount: 6` (all `503` on `/dev-api/api/ordex/orders` and `/dev-api/unisat/v3/market/collection/auction/actions`); `/index/dust20` logged `errCount: 9` (all `503` on `/dev-api/token-media/v1/dust20/*/content`); `/index/drc20`, `/index/doginals`, `/index/op20`, `/index/mezcal` all flagged `emptyText: true`.
- **Proposed Fix:** Restore staging upstream health for Ordex/Ordinals market endpoints and the `token-media` proxy, and surface explicit indexer status banners (distinguishing `Indexer unavailable (503)` from genuine zero-deployment states) on DRC-20, Doginals, OP-20, and Mezcal index pages.
- **User Impact:** Users browsing the core Protocol Index catalog encounter empty screens or broken token icons across most listed Bitcoin and Dogecoin protocols.

---

### [QA-EXP-WEB-20261217-03] `/index/bitmap` silently hijacks navigation into the empty `OP_RETURN / OP-20` index while setting `<title>Page not found | Universe</title>`

- **ID:** QA-EXP-WEB-20261217-03
- **Timestamp:** 2026-12-17T09:19:27Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/index/bitmap`
- **Description:** Navigating to `/index/bitmap` neither shows a Bitmap parcel index nor renders a proper 404/redirect screen. Instead, the SPA sets `document.title` to `"Page not found | Universe"` while rendering the **`OP_RETURN / OP-20`** index UI (`<h1>OP_RETURN / OP-20</h1>`, `TOKENS 0`, `No OP-20 deployments found`, popular chips `op_return`, `op_pepe`, `opzero`). `/coverage` confirms Bitmap currently exposes only a `Market` CTA and no `Index` CTA, so the router falls back silently to the default OP-20 view.
- **Steps to Reproduce:**
  1. Open `https://dev.bitcoinuniverse.io/index/bitmap`.
  2. Inspect the browser tab title and visible page heading/content.
- **Evidence:**
  - Pass 5 (`pass5_results.json`, `p5_10_index_bitmap.png`): `title: "Page not found | Universe"`, `h1: ["OP_RETURN / OP-20"]`, body displays `No OP-20 deployments found`.
  - Pass 11 (`p11_02_coverage_light.png`): `/coverage` lists `Bitmap` with only a `Market` button (no `Index` button).
- **Proposed Fix:** Either implement the Bitmap index view at `/index/bitmap` or redirect `/index/bitmap` cleanly to `/trade/bitmap` (or display a dedicated "Bitmap index coming soon" page with a direct `Open Bitmap Market` CTA and accurate `<title>`).
- **User Impact:** Users navigating directly or via deep links to `/index/bitmap` see an unrelated protocol (`OP-20`) paired with a contradictory `Page not found` tab title.

---

### [QA-EXP-WEB-20261217-04] Core staging `dev.bitcoinuniverse.io` serves `text/html` SPA fallback on `/manifest.webmanifest` and Apache `404` on `/.well-known/agent-card.json`

- **ID:** QA-EXP-WEB-20261217-04
- **Timestamp:** 2026-12-17T09:21:56Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/manifest.webmanifest` and `https://dev.bitcoinuniverse.io/.well-known/agent-card.json`
- **Description:** While `dev.bitcoinuniverse.io` correctly serves `/AGENTS.md` (`200 text/markdown`, 1826B), `/llms.txt` (`200 text/plain`, 1941B), and `/openapi.json` (`200 application/json`, 39373B), two standard discovery files are broken:
  1. `/manifest.webmanifest` returns `HTTP 200` with `content-type: text/html` (`3814B` SPA index HTML) instead of `application/manifest+json`.
  2. `/.well-known/agent-card.json` returns an Apache `HTTP 404` (`text/html; charset=iso-8859-1`, `236B`).
- **Steps to Reproduce:**
  1. Run `curl -i https://dev.bitcoinuniverse.io/manifest.webmanifest`.
  2. Run `curl -i https://dev.bitcoinuniverse.io/.well-known/agent-card.json`.
- **Evidence:**
  - Pass 8 (`pass8_results.json`): `"/manifest.webmanifest": "200 (text/html, 3814B)"`, `"/.well-known/agent-card.json": "404 (text/html; charset=iso-8859-1, 236B)"`.
- **Proposed Fix:** Publish a valid `manifest.webmanifest` (`application/manifest+json`) with icons, `start_url`, and theme colors, and serve a valid A2A `/.well-known/agent-card.json` (`application/json`) referencing `/openapi.json`, `/AGENTS.md`, and `/llms.txt` on both `dev.bitcoinuniverse.io` and `dev.explorer.bitcoinuniverse.io`.
- **User Impact:** Mobile Android/iOS browsers cannot install Universe Explorer as a proper PWA, and A2A-compliant AI agents fail automatic capability discovery.

---

### [QA-EXP-WEB-20261217-05] Explorer Watchlist bulk-import rejects valid Dogecoin addresses as `1 INVALID` and drops them during multi-chain paste

- **ID:** QA-EXP-WEB-20261217-05
- **Timestamp:** 2026-12-17T09:25:16Z
- **Priority:** P2
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/explorer` (`Watchlist` accordion `<textarea>`)
- **Description:** Directly beneath the `"Bitcoin or Dogecoin address"` search card, expanding the `Watchlist` accordion and pasting a valid Dogecoin address (`DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L`) marks it as **`0 NEW / 1 INVALID / 0 SAVED`** and keeps the `Add 0 addresses` button disabled. When pasted together with a Bitcoin address (`bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh`), the button reads `Add 1 address` and silently drops the Dogecoin address without explanation.
- **Steps to Reproduce:**
  1. Open `https://dev.bitcoinuniverse.io/explorer` and click the `Watchlist` accordion.
  2. Paste `DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` into the textarea.
  3. Observe the status counters (`0 NEW`, `1 INVALID`, `0 SAVED`) and disabled `Add 0 addresses` button.
- **Evidence:**
  - Pass 11 (`pass11_results.json`, `p11_01_watchlist_added.png`): pasting 1 Dogecoin + 1 BTC address yielded `addBtnText: "Add 1 address"` and saved only the BTC address.
  - Pass 12 (`pass12_results.json`): pasting only `DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` produced `0 NEW / 1 INVALID / 0 SAVED`.
- **Proposed Fix:** Extend the client-side Watchlist address validator and watch-only storage schema to accept Dogecoin (`D...` / `A...` / `9...` Base58Check) addresses alongside Bitcoin addresses (matching the search bar directly above it), or clearly label the Watchlist as Bitcoin-only if Dogecoin watch-only is unsupported.
- **User Impact:** Dogecoin holders who can already search their address on `/explorer` cannot bookmark or track it in the Explorer Watchlist.

---

### [QA-EXP-WEB-20261217-06] BTC address summary KPIs contradict loaded holdings (`Total Assets: -`, `ALL - Unavailable`, and stuck `Loading...` persist after ARC-20 holdings render)

- **ID:** QA-EXP-WEB-20261217-06
- **Timestamp:** 2026-12-17T09:25:16Z
- **Priority:** P2
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/explorer?address=bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh`
- **Description:** Even after `ATOMICALS` successfully loads `1 asset - 1 token` (`ARC-20: SOPHON 73,974`) and displays it in the holdings list below, the summary KPI strip and filter bar remain in an inconsistent error/loading state: `Total Assets` displays `-` (not `1+` or `1 (partial)`), the active `ALL` pill displays `ALL - Unavailable`, and the amber `Loading...` indicator beneath the search bar never clears.
- **Steps to Reproduce:**
  1. Open `https://dev.bitcoinuniverse.io/explorer?address=bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` and wait 5s.
  2. Observe `ATOMICALS 1` and the `ARC-20 / SOPHON 73,974` card rendered below while `Total Assets` shows `-`, `ALL` shows `Unavailable`, and `Loading...` stays visible.
- **Evidence:**
  - Pass 12 (`p12_01_btc_addr_light.png`) and Pass 13 (`p13_01_btc_addr_true_light.png`): both Dark and Light screenshots show `ATOMICALS 1` and `ARC-20 / SOPHON 73,974` loaded simultaneously with `Total Assets: -`, `ALL - Unavailable`, and stuck `Loading...`.
- **Proposed Fix:** Compute `Total Assets` and the `ALL` pill from successfully loaded protocol slices (e.g., `1 (partial)` with a tooltip listing failed sources) and clear the `Loading...` indicator once all in-flight promises settle (resolved or rejected).
- **User Impact:** Users see contradictory numbers (`Total Assets: -` right above a visible token balance) and believe the page is still fetching indefinitely.

---

### [QA-EXP-WEB-20261217-07] `dev.explorer.bitcoinuniverse.io` backend exhibits >8s timeouts on `/api/v1/universe/status`, 3s+ read latencies, and inconsistent fee rounding between `/fees/recommended` and `/fees/precise`

- **ID:** QA-EXP-WEB-20261217-07
- **Timestamp:** 2026-12-17T09:22:53Z
- **Priority:** P2
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/v1/universe/status`, `/api/tx/:txid/status`, `/api/v1/mining/pools/1w`, `/api/v1/blocks/tip/height`, `/api/v1/fees/recommended` vs `/api/v1/fees/precise`
- **Description:** Repeated backend probes during this session revealed unstable response times and sub-sat fee inconsistency:
  1. `GET /api/v1/universe/status` aborted after `8002ms` on Pass 2 (compared to `508ms` on Pass 1), suggesting uncached synchronous upstream health probing on the request path.
  2. Core cached-read endpoints show multi-second latency: `/api/tx/<txid>/status` (`3143ms`), `/api/v1/mining/pools/1w` (`3186ms`), `/api/block/<hash>/txids` (`2691ms`), `/api/v1/statistics/2h` (`2170ms`), `/api/v1/mining/hashrate/1w` (`2148ms`), `/api/v1/mempool` (`1799ms`), and `/api/v1/blocks/tip/height` (`505ms-1604ms` for a 6-byte integer).
  3. `/api/v1/fees/recommended` clamps every tier to integer `1` (`{"fastestFee":1,"halfHourFee":1,"hourFee":1,"economyFee":1,"minimumFee":1}`) while `/api/v1/fees/precise` and `/api/v1/init-data` report sub-1 sat/vB fees (`halfHourFee: 0.5`, `hourFee: 0.195`, `minimumFee: 0.1`), causing wallet/explorer clients reading `/fees/recommended` to overpay 5x-10x during low-fee regimes.
- **Steps to Reproduce:**
  1. Time sequential `GET` requests to `/api/v1/universe/status`, `/api/v1/blocks/tip/height`, `/api/tx/<txid>/status`, and `/api/v1/mining/pools/1w`.
  2. Compare JSON output of `/api/v1/fees/recommended` and `/api/v1/fees/precise`.
- **Evidence:**
  - Pass 2 (`pass2_api_results.json`): `/api/v1/universe/status` aborted at `8002ms`; `/api/v1/mining/pools/1w` `3186ms`; `/api/block/<hash>/txids` `2691ms`.
  - Pass 10 (`pass10_backend_matrix.json`): `/api/tx/<txid>/status` `3143ms`; `/api/v1/blocks/tip/height` `[802ms, 1195ms, 505ms]`; `/api/v1/fees/recommended` returned all `1` vs `/api/v1/fees/precise` `{"fastestFee":1,"halfHourFee":0.5,"hourFee":0.195,"economyFee":0.195,"minimumFee":0.1}`.
- **Proposed Fix:** Serve `/api/v1/universe/status` strictly from a background polling cache (<50ms response); add short-TTL in-memory/edge caching for tip height, mining pools, and confirmed tx status; document or expose fractional fee precision consistently across fee endpoints.
- **User Impact:** Slow Explorer page loads, intermittent timeouts on protocol status banners, and fee overestimation in sub-1 sat/vB mempool conditions.

---

### [QA-EXP-AND-20261217-08] Real Android 15 Chrome exhibits >7s cold-start hydration stalls on `/explorer`, desktop-zoomed unscaled rendering on `dev.explorer.bitcoinuniverse.io`, and no native APK/PWA support

- **ID:** QA-EXP-AND-20261217-08
- **Timestamp:** 2026-12-17T09:18:45Z
- **Priority:** P1
- **Status:** open
- **Platform:** android
- **Location:** `https://dev.explorer.bitcoinuniverse.io` and `https://dev.bitcoinuniverse.io/explorer` on Mac128 Android 15 Emulator (`emulator-5554`, API 35, Chrome)
- **Description:** Hands-on testing on real Android 15 Chrome revealed three mobile-specific blockers:
  1. Cold-opening `https://dev.bitcoinuniverse.io/explorer`, `/explorer?address=bc1q...`, and `/explorer?address=DH5y...` in Android Chrome leaves users stuck on `Bitcoin Universe · Loading...`, a skeleton loader (`Loading explorer / Preparing address and inscription tools`), or a blank dark screen past the 7-second mark (requiring 14-16s to fully settle).
  2. `https://dev.explorer.bitcoinuniverse.io` lacks a `<meta name="viewport">` tag, rendering the 128-byte placeholder in tiny desktop-zoomed text on mobile screens.
  3. No native Android Universe Explorer APK or Verified App Link handler is installed (`resolve-activity` defaults to `com.android.chrome`), and because `/manifest.webmanifest` returns `text/html` on both staging hosts, Android Chrome cannot offer PWA installation.
- **Steps to Reproduce:**
  1. Launch `https://dev.explorer.bitcoinuniverse.io` and `https://dev.bitcoinuniverse.io/explorer?address=bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` via `adb shell am start -a android.intent.action.VIEW` in Android 15 Chrome.
  2. Capture screens at 7s and again at 14-16s.
- **Evidence:**
  - Pass 6 (`and_01_dev_explorer.png`, `and_02_core_explorer.png`, `and_03_btc_addr.png`, `and_04_doge_addr.png`): unscaled tiny font on `dev.explorer`, still loading/blank at 7s on Core Explorer routes.
  - Pass 9 (`and2_01_btc_settled.png`, `and2_02_doge_settled.png`): settled UI only visible by 14-16s, with `Privacy choices` colliding with the error banner and bottom card; `UNIVERSE_PKGS` confirmed zero Universe APKs installed.
- **Proposed Fix:** Code-split the Explorer route bundle and reduce initial JS parse/hydration cost on mobile Chromium; deploy the responsive SPA with `<meta name="viewport" content="width=device-width, initial-scale=1">` and valid JSON `manifest.webmanifest` on both staging hosts.
- **User Impact:** Android mobile users experience multi-second blank/loading screens on cold visits and cannot install Explorer as a home-screen web app.

---

### [QA-EXP-IOS-20261217-09] iOS 27.2 Safari Dogecoin view wraps address with single-character orphan `L`, overlaps `Transfer inscriptions` with `Privacy choices`, and shows redundant `Explore / Explorer` mobile header

- **ID:** QA-EXP-IOS-20261217-09
- **Timestamp:** 2026-12-17T09:20:42Z
- **Priority:** P2
- **Status:** open
- **Platform:** ios
- **Location:** `https://dev.bitcoinuniverse.io/explorer?address=DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` on iPhone 18 Pro (iOS 27.2 Safari)
- **Description:** Visual inspection of real iOS 27.2 Safari screenshots uncovered layout polish and navigation regressions on narrow iOS viewports:
  1. On Dogecoin Explorer, the 34-character address `DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` wraps awkwardly with a lone trailing character `L` on line 2 (`DH5yaieqoZN36fDVciNyRueRGvGLR3mr7` / `L`).
  2. The sticky `Privacy choices | Essential only | Accept all` bar overlays the `Transfer inscriptions` card at the bottom of the viewport.
  3. The mobile top bar renders redundant stacked copy (`Explore` eyebrow directly above `Explorer` title), while the bottom tab bar highlights `More` instead of providing an active Explorer destination.
- **Steps to Reproduce:**
  1. Boot an iOS 27.2 iPhone 18 Pro simulator in Dark appearance.
  2. Open `https://dev.bitcoinuniverse.io/explorer?address=DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` in Safari.
- **Evidence:**
  - Pass 4b (`ios_04_doge_addr_dark.png`, `ios_03_btc_addr_dark.png`): clearly shows orphan `L` wrap, `Privacy choices` overlaying `Transfer inscriptions`, redundant `Explore` / `Explorer` top bar, and `More` highlighted in bottom nav.
- **Proposed Fix:** Use middle-ellipsis truncation (with full copy-on-tap) or responsive monospace `clamp()` sizing so 34-char Dogecoin addresses fit cleanly on one line; add bottom safe-area padding when the cookie banner is open; replace the redundant `Explore` eyebrow with chain/context info (e.g., `Bitcoin & Dogecoin`).
- **User Impact:** Looks unpolished on iPhone screens, makes addresses harder to visually verify, and hides bottom card content behind the sticky privacy bar.

---

### [QA-EXP-WEB-20261217-10] Accessibility and UI copy polish defects: duplicate `<h1>` on `/index/ordinals`, mobile search placeholder clipping, and inconsistent raw underscore protocol names

- **ID:** QA-EXP-WEB-20261217-10
- **Timestamp:** 2026-12-17T09:25:16Z
- **Priority:** P3
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/index/ordinals`, `/explorer` (`Protocols` accordion), `/explorer?address=bc1q...` (`390x844` mobile)
- **Description:** Three smaller UI and accessibility polish defects were observed during interactive passes:
  1. `/index/ordinals` renders two `<h1>` elements (`"Ordinals"` and `"Ordinals Market"`), violating single-`<h1>` landmark hierarchy.
  2. At `390x844` mobile viewport on the BTC address view, the token filter input placeholder clips mid-word as `Filter tokens, tickers, in:`.
  3. In `/explorer` `Protocols read here`, raw uppercase underscore identifiers (`OP_INSCRIPTIONS`, `OP_RETURN`, `OP_NAMES`) sit directly next to formatted labels (`Ordinal Names`, `Atomicals NFTs`, `OP-DROP`, `OP-20`).
- **Steps to Reproduce:**
  1. Visit `/index/ordinals` and run `document.querySelectorAll('h1')`.
  2. Resize `/explorer?address=bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` to `390x844` and inspect the token filter input placeholder.
  3. Open `/explorer` and expand the `Protocols` accordion.
- **Evidence:**
  - Pass 12 (`pass12_results.json`): `/index/ordinals` `h1: ["Ordinals", "Ordinals Market"]`.
  - Pass 8 (`p8_07_mobile_390_btc.png`): placeholder clips as `Filter tokens, tickers, in:`.
  - Pass 8 (`p8_03_protocols_light_contrast.png`): raw `OP_INSCRIPTIONS`, `OP_RETURN`, `OP_NAMES` labels visible in grid.
- **Proposed Fix:** Demote `"Ordinals Market"` to `<h2>`; shorten the mobile filter placeholder to `Filter tokens or IDs...`; normalize protocol display names across the `Protocols read here` matrix (`OP Inscriptions`, `OP Return`, `OP Names`).
- **User Impact:** Minor screen-reader outline confusion and unpolished microcopy on mobile and protocol lists.

## UX & Product Improvement Opportunities

1. **Unified Staging Parity & Environment-Aware Explorer Switcher:** Deploy `dev.explorer.bitcoinuniverse.io` automatically from `develop` with an environment-aware link helper so `dev.bitcoinuniverse.io` routes block, tx, and address clicks to `dev.explorer.bitcoinuniverse.io` (never leaking into production `explorer.bitcoinuniverse.io` or third-party `blockchair.com`), and align `test.bitcoinuniverse.io` to staging APIs.
2. **Evidence-First Partial Data Summary on Address Views:** When 1 or more protocol indexers degrade (such as Electrum `502`/`503`), replace the 3 stacked `Retry` buttons and stuck `Loading...` text with a single compact "Source Health" bar (showing which indexers answered, e.g., `Atomicals ready / Bitcoin balance retrying`, plus one unified `Retry failed sources` action) and immediately show partial asset totals.
3. **True Multi-Chain Address & Watchlist Parity (BTC + DOGE + ZEC):** Bring Dogecoin Explorer to parity with Bitcoin Explorer by adding a top search bar, Back navigation, self-hosted Dogecoin explorer deep links, and Watchlist support for Dogecoin (and Zcash) addresses, while hiding irrelevant chain pills (`DOGECOIN 0`) on Bitcoin addresses.
4. **Intelligent `Cmd+K` Entity Recognition for Alkanes, Blocks, and Inscriptions:** Teach `Cmd+K` to recognize `<block>:<tx>` Alkane IDs (e.g., `2:0` -> DIESEL on `/index/alkanes`), bare numeric block heights (`980533`), 64-hex txids/block hashes, and `<txid>i<n>` inscription IDs so users never get misrouted to unrelated protocols like `SRC-20`.
5. **First-Class Universe Wallet Extension <-> Explorer Side-Panel Workflow:** Add staging and production Explorer origins to Universe Wallet MV3 `manifest.json`, clean up the 10 redundant `window` globals down to a documented EIP-1193-compliant `window.universe` provider (throwing proper `Error` instances with code `4100`), and turn `sidepanel.html` into a live Explorer companion (mempool fee badge, pinned pending tx confirmation alerts, and 1-click "Inspect on Explorer").
6. **Agent-Native & Mobile PWA Readiness:** Serve complete, schema-validated `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/.well-known/agent-card.json`, and `/manifest.webmanifest` on both `dev.explorer.bitcoinuniverse.io` and `dev.bitcoinuniverse.io`, plus document a watch-only staging reviewer fixture in 1Password Universe Development so automated QA and store reviewers can test rich multi-protocol holdings reproducibly.


---

## 2026-12-18 Verification & New Findings

### Scope & Execution Summary (2026-12-18 Wave 7)

- **Audit Window (UTC):** `2026-12-18T09:07:23Z` – `2026-12-18T09:24:00Z`
- **Target Staging Surfaces (production `explorer.bitcoinuniverse.io` untouched; zero mainnet transfers or broadcasts):**
  - Dedicated staging host: `https://dev.explorer.bitcoinuniverse.io` (still serving 128-byte Oct 21 2026 placeholder HTML; live backend API release `8dc62cecd` / v3.3.1 synced to Bitcoin tip height `980652`)
  - Integrated Core staging Explorer & Index workspace: `https://dev.bitcoinuniverse.io/explorer`, `/index/*`, `/coverage`, `/portfolio?mode=explore`, `/discover`, `/agents`, `/developers`, `/trade/*`, `/legal/*`, `/admin` (deployed `2026-12-18T04:47:03Z` following 25+ `bitcoinuniverseio/core` `develop` commits since `2026-12-17T06:00:00Z`)
- **Repository Delta since `2026-12-17T06:00:00Z`:**
  - `bitcoinuniverseio/mempool` (`develop`): 1 commit (`362e3e22`, the 2026-12-17 QA audit itself); open PR `#202` (`docs/universe-task-metadata-migration -> develop`) updated `2026-12-17T16:48:13Z`.
  - `bitcoinuniverseio/wallet` (`main`): QA documentation commits only (`1c4829d9`, `4826784c`, `3520e915`); no manifest changes.
- **Methodology & Platform Coverage (2026-12-18):**
  - **`homepage` & `web` (Antigravity Built-In Browser Passes 0, 1, 2 + Non-Browser HTTP/TLS-WS API & Security Audit):** Dedicated host verification (`dev.explorer.bitcoinuniverse.io`), full integrated staging Explorer/Index/Portfolio/Agents/Developers/Legal journeys across Desktop, Tablet (`768x1024`), and Mobile (`320x667`) in Light & Dark modes, plus brand-new API boundary, multi-chain parity, CORS/HTTP-method, and burst rate-limit probes.
  - **`ios` (Non-Browser Read-Only Check):** Confirmed zero native iOS Explorer `.app` binaries in Mac128 `~/Library/Developer/Xcode/DerivedData`, no native iOS Explorer repository in `bitcoinuniverseio`, and `404 text/html` on `/.well-known/apple-app-site-association` on both staging hosts.
  - **`android` (Non-Browser Read-Only Check):** Confirmed zero Universe/Explorer third-party APKs on Mac128 `emulator-5554` (`adb shell pm list packages -3` under atomic `/tmp/qa_android.lock`, released immediately) and `404 text/html` on `/.well-known/assetlinks.json` on both staging hosts.
  - **`chrome-extension` (Non-Browser Read-Only Audit):** Verified `universe-wallet/frontend/build/_raw/manifest/_base_v3.json` still omits `dev.explorer.bitcoinuniverse.io`, `explorer.bitcoinuniverse.io`, and `dev.bitcoinuniverse.io` from `content_scripts[1].matches`, `frame-src`, and `externally_connectable` (`None`), with `omnibox: None`. Confirmed `open-group-ai-chrome-extension` contains zero Universe modules.
  - **Apple Reviewer / Demo Account Status:** Re-checked secret-free `universe_op_index.json` (26 items across Universe vaults): zero Apple reviewer or Explorer demo user accounts exist (public read-only + non-custodial wallet surface).

### 2026-12-18 Prior Findings Verification

| Original ID | Original Date | Platform | Summary | Status (2026-12-18) | Verification Evidence (2026-12-18) |
|---|---|---|---|---|---|
| `QA-EXP-HP-20261217-01` | 2026-12-17 | homepage | `dev.explorer` 200 HTML placeholders & 403 HTML on `POST /api/*` | **still_reproducing** | Browser Pass 0 + Phase 1: `/`, `/blocks`, `/watchlist`, `/index/*`, `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`, `/agents`, `/dogecoin/api/*`, `/zcash/api/*` all return `200 text/html 128B`; `/.well-known/*` return Apache `404`; `/api/docs` returns `301 -> /docs/api/rest`; `POST /api/*` returns `403 text/html 128B`; disabled `/api/v1/*` return Express HTML `404`. |
| `QA-EXP-WEB-20261217-02` | 2026-12-17 | web | `/index/ordinals` 503s, empty protocol indexes, `/index/dust20` token-media 503s | **still_reproducing** | Browser Pass 1 + Phase 1: `/index/ordinals` shows `0 Collections` (`503 ORDEX_DISABLED` + `3x 429`); `/index/drc20`, `/index/doginals`, `/index/op20`, `/index/mezcal`, `/index/dust20` remain empty/failing; `/dev-api/token-media/v1/dust20/DUST/content` returns `503 token_logo_storage_requires_b2`; `/dev-api/unisat/v3/market/collection/auction/actions` returns `400` not allowlisted; `/api/v1/universe/status` regressed to `3 ready / 7 degraded / 8 unreachable`. |
| `QA-EXP-WEB-20261217-03` | 2026-12-17 | web | `/index/bitmap` hijacks to empty `OP-20` with `Page not found` title | **partially_fixed** | Browser Pass 1: `/index/bitmap` no longer hijacks to `OP-20` (now displays `"Protocol unavailable"`), **but** `<title>` remains `"Page not found | Universe"`, stale `Atomicals / ARC-20` header persists, and `/explorer` Protocols still lists `"Bitmap"`. |
| `QA-EXP-WEB-20261217-04` | 2026-12-17 | web | `dev.bitcoinuniverse.io` serves `text/html` on `/manifest.webmanifest` & `404` on `agent-card.json` | **still_reproducing** | Phase 1: `/manifest.webmanifest` returns `200 text/html` (`3815B`, `Last-Modified: Fri, 18 Dec 2026 04:47:03 GMT`); `/.well-known/agent-card.json`, `apple-app-site-association`, and `assetlinks.json` return Apache `404` (`236B`). |
| `QA-EXP-WEB-20261217-05` | 2026-12-17 | web | Watchlist bulk-import rejects valid Dogecoin addresses as `1 INVALID` | **still_reproducing** | Browser Pass 1: pasting a valid Dogecoin address into `/explorer` Watchlist still yields `0 new · 1 invalid`. |
| `QA-EXP-WEB-20261217-06` | 2026-12-17 | web | BTC address summary KPIs contradict loaded holdings & stuck `Loading...` | **still_reproducing** | Browser Pass 1 + Phase 1: `Total Assets: , ` and `All:: Unavailable` still contradict loaded ARC-20 (`SOPHON 73,974`) and 4 BRC-20 tokens; `/dev-api/mempool/api/v1/address/*` still returns `503 PRIVATE_MEMPOOL_UNAVAILABLE`. |
| `QA-EXP-WEB-20261217-07` | 2026-12-17 | web | Backend timeouts, multi-second latencies, fee rounding mismatch | **still_reproducing** | Phase 1 (worsened): `/api/v1/universe/status` `4991ms` -> `527ms`; `/api/v1/universe/protocols/op_drop/activity` `573ms` -> `12203ms` timeout; `/api/v1/universe/zerdinals` `9192ms` for `404`; `/api/v1/blocks/tip/height` `400ms–2766ms` (avg `1028ms` over 10 calls); `/api/v1/mining/pools/1w` `2406ms`; 3-way fee mismatch across `/fees/recommended` (`all 1`), `/fees/precise` (`1 / 0.551 / 0.252 / 0.2 / 0.1`), and `/init-data` (`1.5 / 0.901 / 0.44 / 0.2 / 0.1`). |
| `QA-EXP-AND-20261217-08` | 2026-12-17 | android | Android cold-start hydration, unscaled `dev.explorer`, no APK/PWA | **still_reproducing** | Phase 1: Mac128 `emulator-5554` has zero Universe/Explorer APKs; `dev.explorer` 128B HTML still lacks `<meta name="viewport">`; `/manifest.webmanifest` returns `text/html` on both hosts; `assetlinks.json` `404`. |
| `QA-EXP-IOS-20261217-09` | 2026-12-17 | ios | iOS Safari Dogecoin layout, `Privacy choices` overlap, no native app | **still_reproducing** | Phase 1: Mac128 `DerivedData` confirms zero native iOS Explorer `.app` builds; `apple-app-site-association` `404`; Browser Pass 2 confirmed cookie bar truncation/overlap persists on `320x667` mobile viewport. |
| `QA-EXP-WEB-20261217-10` | 2026-12-17 | web | Heading hierarchy, mobile placeholder clip, raw underscore protocol names | **still_reproducing** | Browser Pass 1 & 2 confirmed heading and mobile placeholder clipping issues persist across staging Explorer/Index surfaces. |
| `EXP-HP-001` | 2026-12-05 | homepage | Fiat/USD price feed disabled (`-1`) | **still_reproducing** | Phase 1: `GET /api/v1/prices` returns `{"time":0,"USD":-1,...,"state":"disabled"}`; stored observation is `9,544,225s` (~110 days) stale. |
| `EXP-HP-013` | 2026-12-05 | homepage | WebSocket `wss://.../api/v1/ws` outage | **still_reproducing** | Phase 1: raw TLS HTTP/1.1 WebSocket upgrade to `/api/v1/ws` returns `HTTP/1.1 404 Not Found` (`393ms`, Express HTML `Cannot GET /api/v1/ws`). |
| `EXP-WEB-001` | 2026-12-05 | web | Bitcoin Address Index down (`HTTP 502`) | **still_reproducing** | Phase 1: `/api/address/*`, `/api/v1/address/*`, `/txs`, `/utxo` all return `502 upstream-unavailable`; `/api/v1/capabilities` reports `addressLookup.state: "degraded", reachable: false`. |
| `EXP-WEB-002` | 2026-12-05 | web | Majority of Bitcoin protocols unavailable (`32/39 BLOCKED`) | **still_reproducing** | Phase 1: `/api/v1/universe/protocols` still lists `32 BLOCKED` and `7 VERIFIED READ ONLY`; `/protocols/<id>/activity` returns `404 unsupported` (`ordinals`/`runes`/`bitmap`/`doginals`/`zerdinals`/`absp01`), `502 unavailable` (`alkanes`/`stamps`), `200 unconfigured` (`brc20`), and `12203ms` timeout on `op_drop`. |
| `EXP-WEB-003` | 2026-12-05 | web | RBF Replacements return `HTTP 503` | **still_reproducing** | Phase 1: `/api/v1/replacements` (`487ms`) and `/api/v1/tx/<valid_txid>/rbf` (`1207ms`) return `503 rbf_history_unavailable` (`snapshot-restore-failed`). |
| `EXP-WEB-122` | 2026-12-06 | web | Invalid/missing block/tx/address routes return `5xx` | **still_reproducing** | Phase 1: expanded across 5 missing-hash routes (all `500`) and invalid/cross-chain addresses (`502`); see `QA-EXP-WEB-20261218-06`. |
| `BU-WEB-002` / `BU-WEB-006` | prior | web | Core mempool address proxy `503` & token-media `503` | **still_reproducing** | Phase 1 + Browser Pass 1/2: `/dev-api/mempool/api/v1/address/*` returns `503 PRIVATE_MEMPOOL_UNAVAILABLE`; `/dev-api/token-media/v1/*` returns `503 token_logo_storage_requires_b2` across ARC-20, SRC-20, Alkanes, and DUST-20. |
| `QA-EXP-HP-20261215-01` | 2026-12-15 | homepage | `dev.explorer` 128B placeholder without security headers | **still_reproducing** | Phase 1 + Browser Pass 0: `Last-Modified: Wed, 21 Oct 2026 10:40:38 GMT`; all 6 security headers absent on non-API routes (see `QA-EXP-HP-20261218-07`). |
| `QA-EXP-WEB-20261215-02` | 2026-12-15 | web | Staging links leak to production `explorer` & `api` | **still_reproducing** | Browser Pass 1 & 2: `Cmd+K` Block/Tx and `"Open address in Explorer"` still open prod `explorer.bitcoinuniverse.io/*`; further staging leaks into prod `inscribe`, `www`, `api`, and `docs` documented in `QA-EXP-WEB-20261218-04`. |
| `QA-EXP-WEB-20261215-06` | 2026-12-15 | web | `/index/brc20` empty, `/trade/names` `501`, Runes market stall | **still_reproducing** | Browser Pass 1 & 2: `/trade/names` still fires `HTTP 501` on Realms & Subrealms (`0 names`); `/index/brc20` still renders empty; `/trade/runes` hangs on `"Loading..."`. |
| `QA-EXP-WEB-20261215-10` | 2026-12-15 | web | Duplicate Watchlist cards & Dogecoin Watchlist bugs | **still_reproducing** | Browser Pass 2: `/portfolio?mode=explore` also stacks 2 duplicate `Watchlist` sections back-to-back. |
| `QA-EXP-WEB-20261215-11` | 2026-12-15 | web | Empty `fee_histogram`, HTML `403` on POST, internal host disclosure | **still_reproducing** | Phase 1: `/api/v1/mempool` returns `fee_histogram: []`; `POST /api/tx` returns `403 text/html`; `/api/v1/init-data` exposes `<redacted-internal-host>`. |
| `QA-EXP-EXT-20261215-12` | 2026-12-15 | chrome-extension | Wallet MV3 omits Explorer staging & prod origins | **still_reproducing** | Phase 1 read-only audit of `universe-wallet/frontend/build/_raw/manifest/_base_v3.json`: Explorer origins remain absent from `content_scripts`, `frame-src`, and `externally_connectable`. |

---

### New Actionable Findings (2026-12-18)

#### [QA-EXP-WEB-20261218-01] Complete multi-chain API parity failure: all 7 non-mainnet prefixes (`/signet`, `/testnet`, `/testnet4`, `/dogecoin`, `/litecoin`, `/zcash`, `/liquid`) return misleading `HTTP 200 text/html` 128-byte placeholders

- **ID:** QA-EXP-WEB-20261218-01
- **Timestamp:** 2026-12-18T09:11:42Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io` (`/signet/api/*`, `/testnet/api/*`, `/testnet4/api/*`, `/dogecoin/api/*`, `/litecoin/api/*`, `/zcash/api/*`, `/liquid/api/*`)
- **Description:** Expanding beyond Dogecoin and Zcash, systematic multi-chain parity testing shows that ONLY Bitcoin Mainnet (`/api/v1/blocks/tip/height` and `/api/blocks/tip/height`) resolves to the live backend (`200 text/plain`, `980652`). Every other network/chain API prefix: Signet, Testnet, Testnet4, Dogecoin, Litecoin, Zcash, and Liquid: falls through to nginx's 128-byte placeholder HTML with `HTTP 200 text/html`.
- **Steps to Reproduce:**
  1. Run `curl -i https://dev.explorer.bitcoinuniverse.io/signet/api/v1/blocks/tip/height`.
  2. Repeat for `/testnet/api/v1/blocks/tip/height`, `/testnet4/api/v1/blocks/tip/height`, `/dogecoin/api/v1/blocks/tip/height`, `/litecoin/api/v1/blocks/tip/height`, `/zcash/api/v1/blocks/tip/height`, and `/liquid/api/v1/blocks/tip/height`.
- **Evidence:**
  - Phase 1 (`w18_7_explorer_phase1.md`): All 11 tested non-mainnet paths (`/signet`, `/testnet`, `/testnet4`, `/dogecoin`, `/litecoin`, `/zcash`, `/liquid` on `/api/v1/` and `/api/`) returned `HTTP 200`, `content-type: text/html`, `128B` (`<!doctype html><meta charset="utf-8"><title>dev</title><p>Dev environment ready. Waiting for the first deploy from develop.</p>`).
- **Proposed Fix:** Wire enabled multi-chain upstreams (Signet, Testnet4, Dogecoin, Zcash, etc.) in staging nginx and explicitly return structured JSON `404`/`503` (never `200 text/html`) for any `/<network>/api/*` prefix whose backend is disabled or not deployed.
- **User Impact:** Multi-chain wallets, SDKs, and AI agents targeting Signet, Testnet4, Dogecoin, Litecoin, Zcash, or Liquid receive HTTP `200` HTML and fail with opaque JSON/integer parse errors instead of clean network capability responses.

---

#### [QA-EXP-WEB-20261218-02] HTTP method & CORS preflight contradiction plus missing rate-limit headers on `dev.explorer.bitcoinuniverse.io/api/*`

- **ID:** QA-EXP-WEB-20261218-02
- **Timestamp:** 2026-12-18T09:11:42Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/v1/*` (`OPTIONS`, `HEAD`, `POST`, `PUT`, `DELETE`, `PATCH`, `TRACE`, burst `GET`)
- **Description:** API gateway security and CORS behavior on `dev.explorer.bitcoinuniverse.io` has three concrete contract gaps:
  1. **CORS vs nginx method contradiction:** `HEAD` and `OPTIONS` responses on `/api/v1/blocks/tip/height` advertise `Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS` (`Access-Control-Allow-Origin: *`, no credential reflection), yet nginx unconditionally rejects every `POST`, `PUT`, `DELETE`, and `PATCH` request (including malformed JSON `{malformed json` and `text/plain` bodies) with `403 text/html` (128B placeholder) before Express can validate payloads.
  2. **Broken CORS preflight:** `OPTIONS /api/v1/tools/script/decode` returns `404 text/html` (`<pre>Cannot OPTIONS /api/v1/tools/script/decode</pre>`), and `OPTIONS /api/v1/blocks/tip/height` returns `200 text/html; charset=utf-8` (`GET,HEAD`) instead of `204 No Content`.
  3. **Zero rate-limit headers:** Across a 10-request sequential burst on `GET /api/v1/blocks/tip/height` (`400ms–2766ms`, avg `1028ms`), zero `RateLimit-*`, `X-RateLimit-*`, or `Retry-After` headers are emitted (whereas `dev.bitcoinuniverse.io/dev-api/*` enforces strict Origin allowlisting and emits `ratelimit-limit: 120` / `ratelimit-remaining`).
- **Steps to Reproduce:**
  1. Send `OPTIONS https://dev.explorer.bitcoinuniverse.io/api/v1/tools/script/decode` with `Origin: https://evil.example.com` and `Access-Control-Request-Method: POST`.
  2. Send `PUT https://dev.explorer.bitcoinuniverse.io/api/v1/blocks/tip/height` and `POST https://dev.explorer.bitcoinuniverse.io/api/v1/tools/script/decode` with `{malformed json`.
  3. Issue 10 sequential `GET https://dev.explorer.bitcoinuniverse.io/api/v1/blocks/tip/height` requests and inspect response headers.
- **Evidence:**
  - Phase 1 (`w18_7_explorer_phase1.md`): `OPTIONS /api/v1/blocks/tip/height` -> `200 text/html` (`ACAM: GET, POST, PUT, DELETE, OPTIONS`); `OPTIONS /api/v1/tools/script/decode` -> `404 text/html`; `POST`/`PUT`/`DELETE`/`PATCH` -> `403 text/html 128B`; `TRACE` -> `405 text/html`; 10x burst `GET /api/v1/blocks/tip/height` -> `rate-limit headers seen: NONE`.
- **Proposed Fix:** Align `Access-Control-Allow-Methods` with actually permitted methods, return `204 No Content` for valid CORS `OPTIONS` preflights and JSON `405 Method Not Allowed` with an accurate `Allow` header for disallowed methods, and configure edge/gateway rate limiting emitting standard `RateLimit-Limit` / `RateLimit-Remaining` headers consistent with `dev.bitcoinuniverse.io/dev-api/*`.
- **User Impact:** Browser-based clients fail CORS preflight on developer tool endpoints, receive confusing HTML `403`s for methods advertised as allowed, and lack rate-limit visibility for polite backoff while the backend remains unprotected against read floods.

---

#### [QA-EXP-WEB-20261218-03] `/index/alkanes` modal `Mint` silently renders the Homepage (`HTTP 200`) and `Trade` stalls indefinitely on `Loading markets` (`status: 0` failures)

- **ID:** QA-EXP-WEB-20261218-03
- **Timestamp:** 2026-12-18T09:18:10Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/index/alkanes`, `/alkanes/mint/2%3A391`, `/trade/alkanes/2%3A391`
- **Description:** In the Alkanes token detail modal on `/index/alkanes`, both primary action CTAs are broken:
  1. Clicking **`Mint`** navigates to `/alkanes/mint/2%3A391`, which silently renders the root Homepage with `HTTP 200` instead of an Alkanes mint flow or explicit unavailable state.
  2. Clicking **`Trade`** navigates to `/trade/alkanes/2%3A391`, which stalls indefinitely on `Loading markets` while 4 `/dev-api/alkanes/*` XHR/fetch requests fail with `status: 0`.
- **Steps to Reproduce:**
  1. Open `https://dev.bitcoinuniverse.io/index/alkanes` and open a token modal (e.g., `2:391`).
  2. Click `Mint` and observe navigation to `/alkanes/mint/2%3A391` rendering the Homepage.
  3. Go back, reopen the modal, click `Trade` (`/trade/alkanes/2%3A391`), and observe the network panel and `Loading markets` state.
- **Evidence:**
  - Browser Pass 2 (`w18_7_explorer_browser_p2.md`): `/alkanes/mint/2%3A391` returned `HTTP 200` rendering Homepage; `/trade/alkanes/2%3A391` stalled on `Loading markets` with 4 failed `/dev-api/alkanes/*` calls (`status: 0`).
- **Proposed Fix:** Wire `/alkanes/mint/:id` to the actual Alkanes mint route (or hide/disable the `Mint` CTA when minting is unsupported for that token), and fix the `/dev-api/alkanes/*` upstream/CORS/timeout failure while adding an error fallback instead of an infinite `Loading markets` spinner.
- **User Impact:** Users attempting to mint or trade Alkanes tokens from the Index hit a dead homepage redirect or an infinite loading screen.

---

#### [QA-EXP-WEB-20261218-04] Staging-to-production environment leakage across `<head>` SEO tags (`robots="index, follow"` + prod canonical/OG URLs), `Inscribe` header link, and `/developers` / `/llms.txt` / `/AGENTS.md`

- **ID:** QA-EXP-WEB-20261218-04
- **Timestamp:** 2026-12-18T09:16:30Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io` (`<head>`, top navigation `Inscribe` link, `/developers`, `/llms.txt`, `/AGENTS.md`, footer `API Documentation`)
- **Description:** Staging pages on `dev.bitcoinuniverse.io` leak production origins and invite search-engine indexing:
  1. `<head>` emits `<meta name="robots" content="index, follow">` alongside production `https://www.bitcoinuniverse.io` canonical, OpenGraph (`og:url`), and Twitter card URLs.
  2. Clicking the top navigation **`Inscribe`** link exits staging to production `https://inscribe.bitcoinuniverse.io/home` (alongside existing `Cmd+K` and `"Open address in Explorer"` leaks to prod `https://explorer.bitcoinuniverse.io/*`).
  3. `/developers`, `/llms.txt`, and `/AGENTS.md` hardcode production `https://api.bitcoinuniverse.io/...` cURL examples and endpoints on staging, and the footer `API Documentation` link points to production `https://docs.bitcoinuniverse.io/`.
- **Steps to Reproduce:**
  1. Open `https://dev.bitcoinuniverse.io/explorer` and inspect `<head>` meta/canonical tags and the `Inscribe` nav link target.
  2. Open `https://dev.bitcoinuniverse.io/developers`, `/llms.txt`, and `/AGENTS.md` and inspect all API base URLs and the footer `API Documentation` link.
- **Evidence:**
  - Browser Pass 1 (`w18_7_explorer_browser_p1.md`): `Inscribe` -> `https://inscribe.bitcoinuniverse.io/home`; `<head>` leaks `www.bitcoinuniverse.io` canonical/OG/Twitter URLs and `robots="index, follow"`.
  - Browser Pass 2 (`w18_7_explorer_browser_p2.md`): `/developers`, `/llms.txt`, and `/AGENTS.md` hardcode `https://api.bitcoinuniverse.io/...`; footer `API Documentation` links to `https://docs.bitcoinuniverse.io/`.
- **Proposed Fix:** Emit `X-Robots-Tag: noindex, nofollow` and `<meta name="robots" content="noindex, nofollow">` on all non-production hosts; derive canonical/OG/navigation/API/docs base URLs dynamically from runtime environment configuration so staging links stay inside `dev.*`.
- **User Impact:** Search engines can index unstable staging pages, and developers, QA engineers, or AI agents testing on staging are silently routed onto production apps and production APIs.

---

#### [QA-EXP-WEB-20261218-05] `/index/atomicals/arc20` serializes giant `data:image/*;base64` strings into `/dev-api/token-media/v1/.../?source=` query params alongside `503 token_logo_storage_requires_b2` failures across ARC-20, SRC-20, and Alkanes

- **ID:** QA-EXP-WEB-20261218-05
- **Timestamp:** 2026-12-18T09:18:10Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/index/atomicals/arc20`, `/index/src20`, `/index/alkanes`, `/dev-api/token-media/v1/*`
- **Description:** Across `/index/atomicals/arc20`, `/index/src20`, and `/index/alkanes`, dozens of token icon requests fail with `HTTP 503` (`{"message":"token_logo_storage_requires_b2"}`), leaving blank icons. Worse, on `/index/atomicals/arc20`, the frontend serializes entire raw `data:image/*;base64,...` image payloads directly into the `?source=` URL query string sent to `/dev-api/token-media/v1/...`, creating oversized GET URLs that waste bandwidth, pollute access logs, and risk `414 URI Too Long` / proxy header rejections.
- **Steps to Reproduce:**
  1. Open `https://dev.bitcoinuniverse.io/index/atomicals/arc20`, `/index/src20`, and `/index/alkanes` with the Network tab open.
  2. Inspect failing `/dev-api/token-media/v1/...` requests and query strings on ARC-20 tokens.
- **Evidence:**
  - Browser Pass 2 (`w18_7_explorer_browser_p2.md`): dozens of `HTTP 503` `/dev-api/token-media/v1/...` failures across ARC-20, SRC-20, and Alkanes, with ARC-20 embedding giant `data:image/*;base64` strings in `?source=`.
  - Phase 1 (`w18_7_explorer_phase1.md`): `/dev-api/token-media/v1/dust20/DUST/content` returned `503 {"message":"token_logo_storage_requires_b2","error":"SERVICE_UNAVAILABLE"}`.
- **Proposed Fix:** Configure staging Backblaze B2 credentials/bucket for `token-media` (or serve deterministic fallback avatars when B2 is disabled), and never serialize `data:image/*;base64` blobs into `?source=` query parameters: resolve on-chain/cached media server-side by token ID or render sanitized inline data URIs directly without proxying them in GET URLs.
- **User Impact:** Token index tables display broken/blank icons across multiple protocols and issue bloated, fragile image proxy requests.

---

#### [QA-EXP-WEB-20261218-06] API input-boundary & error-contract defects on `dev.explorer.bitcoinuniverse.io`: `text/html` on `/api/block-height/:h`, raw `RPC response status 500` leak, address validation bypassed before Electrum `502`, and HTML errors on encoded probes

- **ID:** QA-EXP-WEB-20261218-06
- **Timestamp:** 2026-12-18T09:11:02Z
- **Priority:** P2
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/block-height/:h`, `/api/block/:hash`, `/api/tx/:txid*`, `/api/address/:addr`
- **Description:** Systematic boundary testing of `dev.explorer.bitcoinuniverse.io` API endpoints revealed four concrete contract and error-handling bugs (while negative/non-numeric block heights and malformed non-64-hex txids cleanly returned `400 application/json`):
  1. **Wrong `Content-Type` on block-height lookups:** `GET /api/block-height/0` and `GET /api/block-height/980652` return `200 text/html; charset=utf-8` for a plain 64-char block hash (inconsistent with `/api/blocks/tip/hash`, which returns `text/plain; charset=utf-8`).
  2. **`HTTP 500` + internal RPC error leak on missing 64-hex hashes:** Non-existent 64-hex block/tx lookups return `500` across all 5 tested endpoints (`/api/block/0000...`, `/api/tx/0000...`, `/status`, `/hex`, `/merkle-proof`), and `/api/tx/0000.../merkle-proof` leaks `{"error":"RPC response status 500"}` instead of `404`.
  3. **Inconsistent pre-upstream address validation:** A 200-char string (`A*200`) returns `400 {"code":"invalid-address"}`, yet short invalid strings (`/api/address/invalidaddress`), Bitcoin Testnet addresses (`tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx`), and Dogecoin addresses (`DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L`) bypass local validation and hit the unreachable Electrum upstream, returning `502 upstream-unavailable`.
  4. **HTML fallback on encoded traversal/XSS API probes:** `/api/block-height/..%2F..%2Fetc%2Fpasswd`, `/api/tx/%3Cscript%3Ealert(1)%3C%2Fscript%3E`, and `/api/address/%3Cscript%3Ealert(1)%3C%2Fscript%3E` return `404 text/html` (128B placeholder), while `/api/block-height/%00` returns raw nginx `400 Bad Request` HTML.
- **Steps to Reproduce:**
  1. Run `curl -i https://dev.explorer.bitcoinuniverse.io/api/block-height/0` and check `Content-Type`.
  2. Run `curl -i https://dev.explorer.bitcoinuniverse.io/api/tx/0000000000000000000000000000000000000000000000000000000000000000/merkle-proof`.
  3. Run `curl -i https://dev.explorer.bitcoinuniverse.io/api/address/tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx` and `curl -i https://dev.explorer.bitcoinuniverse.io/api/address/DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L`.
- **Evidence:**
  - Phase 1 (`w18_7_explorer_phase1.md`): `/api/block-height/0` (`424ms`) and `/api/block-height/980652` (`1965ms`) -> `200 text/html; charset=utf-8`; `/api/tx/<0..0>/merkle-proof` (`1792ms`) -> `500 {"error":"RPC response status 500"}`; `/api/address/invalidaddress`, `/tb1q...`, `/DH5y...` -> `502 upstream-unavailable` vs `/A*200` -> `400 invalid-address`; encoded `%2F`/`<script>` probes -> `404 text/html 128B`.
- **Proposed Fix:** Set `Content-Type: text/plain; charset=utf-8` on `/api/block-height/:h`; map Bitcoin Core "not found" RPC errors (`-5`) cleanly to `404 application/json` without exposing raw RPC statuses; run strict mainnet address syntax/network validation before calling Electrum; configure nginx `/api/` error pages to emit JSON `400`/`404`.
- **User Impact:** API consumers misclassify missing transactions as server crashes (`500`), receive misleading `502` outages for typos or wrong-chain addresses, and risk content-sniffing/HTML parsing issues on `/api/block-height/:h`.

---

#### [QA-EXP-HP-20261218-07] `dev.explorer.bitcoinuniverse.io` omits all 6 security headers on non-API routes, omits CSP on API, exposes OS/host metadata in `/api/v1/init-data`, and regressed `ord(bitcoin)` to `unreachable`

- **ID:** QA-EXP-HP-20261218-07
- **Timestamp:** 2026-12-18T09:10:40Z
- **Priority:** P2
- **Status:** open
- **Platform:** homepage
- **Location:** `https://dev.explorer.bitcoinuniverse.io` (`/`, `/admin`, `/.well-known/*`, `/api/v1/init-data`, `/api/v1/universe/status`, `/api/v1/universe/sources`)
- **Description:** Security header and staging service health inspection uncovered three regressions/hardening gaps:
  1. **Missing security headers:** Non-API routes (`/`, `/AGENTS.md`, `/manifest.webmanifest`, `/robots.txt`, `/.well-known/agent-card.json`, `/admin` `403`) omit ALL 6 security headers (`Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`). API routes (`/api/v1/*`) set 5 of 6 but still omit `Content-Security-Policy` despite returning `text/html` on error and `/api/block-height/:h` routes.
  2. **Infrastructure metadata disclosure:** Anonymous `GET /api/v1/init-data` exposes `backendInfo.hostname` (`<redacted-internal-host>`), `backendInfo.osVersion` (`Linux 6.8.0-151-generic`), `backendInfo.coreVersion` (`/Satoshi:31.0.0/`), and full `releaseSha`.
  3. **Staging indexer regression:** `/api/v1/universe/status` degraded from `4 ready / 7 degraded / 7 unreachable` (2026-12-17) to **`3 ready / 7 degraded / 8 unreachable`** (`2026-12-18T09:08:37Z`) because `ord(bitcoin)` became unreachable (leaving only `index-chainbloom`, `index-drops-and-opdrop`, and `index-mezcal` ready).
- **Steps to Reproduce:**
  1. Run `curl -I https://dev.explorer.bitcoinuniverse.io/` and `curl -I https://dev.explorer.bitcoinuniverse.io/api/v1/blocks/tip/height`.
  2. Run `curl -s https://dev.explorer.bitcoinuniverse.io/api/v1/init-data` and inspect `backendInfo`.
  3. Run `curl -s https://dev.explorer.bitcoinuniverse.io/api/v1/universe/status` and `/api/v1/universe/sources`.
- **Evidence:**
  - Phase 1 (`w18_7_explorer_phase1.md`): All 6 security headers absent on `/`, `/admin`, `/.well-known/agent-card.json`; CSP absent on `/api/v1/blocks/tip/height`; `backendInfo` exposes hostname, `Linux 6.8.0-151-generic`, `/Satoshi:31.0.0/`; `/api/v1/universe/status` reports `{"configured":18,"ready":3,"stale":0,"degraded":7,"unreachable":8}` with `ord(bitcoin)` in `unreachable`.
- **Proposed Fix:** Apply HSTS (`includeSubDomains`), CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy` at the nginx `server` block level with `always`; strip internal `hostname` and `osVersion` from public `/api/v1/init-data`; restore staging `ord(bitcoin)` health.
- **User Impact:** Missing defense-in-depth headers weaken clickjacking/XSS protections, public server metadata aids reconnaissance, and the `ord(bitcoin)` outage further degrades Ordinals/Runes staging readiness.

---

#### [QA-EXP-WEB-20261218-08] Broken token Holders modals (`SOPHON` ARC-20 & `StamPunks` Stamps), raw unformatted SRC-20 supply numbers (`21000000000`), and `/coverage` claiming `With an index: 23` despite empty index tables

- **ID:** QA-EXP-WEB-20261218-08
- **Timestamp:** 2026-12-18T09:18:10Z
- **Priority:** P2
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/index/atomicals/arc20`, `/index/stamps`, `/index/src20`, `/coverage`, `/index/runes`, `/index/brc20`, `/index/tap`, `/trade/runes`
- **Description:** Deeper token-detail and catalog inspection across protocol indexes revealed data presentation and accuracy failures:
  1. Opening the Holders modal for **`SOPHON`** (ARC-20) shows `Holders unavailable`.
  2. Opening the Holders modal for **`StamPunks`** (Stamps) displays header count `3,156` holders yet renders `0 shown / Nothing to show`.
  3. On `/index/src20`, token **`mske`** displays raw unformatted integers (`21000000000` instead of `21,000,000,000`) and an empty `profile` box.
  4. `/coverage` advertises `With an index: 23` while `/index/runes`, `/index/brc20`, and `/index/tap` render empty tables, and `/trade/runes` hangs indefinitely on `"Loading..."`.
- **Steps to Reproduce:**
  1. Open `/index/atomicals/arc20` -> `SOPHON` -> Holders; open `/index/stamps` -> `StamPunks` -> Holders.
  2. Open `/index/src20` -> `mske` and inspect formatted supply and `profile` section.
  3. Open `/coverage`, note `With an index: 23`, then visit `/index/runes`, `/index/brc20`, `/index/tap`, and `/trade/runes`.
- **Evidence:**
  - Browser Pass 1 & 2 (`w18_7_explorer_browser_p1.md`, `w18_7_explorer_browser_p2.md`): verified `Holders unavailable` on `SOPHON`, `3,156` vs `0 shown / Nothing to show` on `StamPunks`, `21000000000` + empty `profile` box on `mske`, `With an index: 23` vs empty `/index/runes`, `/index/brc20`, `/index/tap`, and infinite `"Loading..."` on `/trade/runes`.
- **Proposed Fix:** Repair ARC-20 and Stamps holders pagination queries (or hide/disable Holders when unsupported), apply `Intl.NumberFormat` to SRC-20 supply/balance fields and omit empty `profile` boxes, and drive `/coverage` index status badges from live indexer health rather than static counts.
- **User Impact:** Users inspecting token distribution or market depth encounter contradictory counts, unreadable raw numbers, and misleadingly advertised protocol coverage.

---

#### [QA-EXP-WEB-20261218-09] Default Testnet Watchlist item triggers `HTTP 400` on `/dev-api/portfolio/summary`, and Dogecoin `TAP-DOGE` tab shows permanent grey loading skeletons after settling at `0 tokens` / `0 events`

- **ID:** QA-EXP-WEB-20261218-09
- **Timestamp:** 2026-12-18T09:16:30Z
- **Priority:** P2
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/explorer` (Watchlist / `/dev-api/portfolio/summary`) and `/explorer?address=DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` (`TAP-DOGE` tab)
- **Description:** Two state-handling bugs occur during standard Explorer address & Watchlist journeys:
  1. A default Testnet Watchlist entry triggers an unhandled `HTTP 400` against `/dev-api/portfolio/summary` on load.
  2. On Dogecoin Explorer, switching to the **`TAP-DOGE`** tab leaves permanent grey shimmer/skeleton placeholders visible even after the tab header settles at `0 tokens` / `0 events`.
- **Steps to Reproduce:**
  1. Open `https://dev.bitcoinuniverse.io/explorer` with network logging enabled and inspect `/dev-api/portfolio/summary` calls from the Watchlist.
  2. Search `DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L`, click the `TAP-DOGE` tab, and wait for the counters to settle at `0 tokens` / `0 events`.
- **Evidence:**
  - Browser Pass 1 (`w18_7_explorer_browser_p1.md`): default Testnet Watchlist item triggered `400` on `/dev-api/portfolio/summary`; `TAP-DOGE` tab displayed permanent grey skeletons after reporting `0 tokens` / `0 events`.
- **Proposed Fix:** Remove or filter incompatible Testnet addresses from default mainnet `/dev-api/portfolio/summary` requests (validating network compatibility client-side), and replace `TAP-DOGE` loading skeletons with a clean `"No TAP-DOGE tokens or events found"` empty state once the request resolves with zero results.
- **User Impact:** Users see background API errors on default Explorer state and wait indefinitely on fake loading skeletons when a Dogecoin address holds zero TAP-DOGE assets.

---

#### [QA-EXP-WEB-20261218-10] Responsive (`768x1024` & `320x667`) and keyboard-focus regressions: ARC-20 tall `<select>` filters & `"Refreshing..."` overflow, `320px` Paste/cURL/cookie-bar collisions, and `Escape` failing to restore focus on `More` & `Connect` dialogs

- **ID:** QA-EXP-WEB-20261218-10
- **Timestamp:** 2026-12-18T09:18:10Z
- **Priority:** P2
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io/index/atomicals/arc20`, `/explorer`, `/developers`, `/portfolio?mode=explore`, global `More` & `Connect` dialogs (`768x1024`, `320x667`)
- **Description:** Responsive and keyboard-accessibility audits across tablet (`768x1024`) and narrow mobile (`320x667`) viewports (with 0 horizontal page scroll) revealed four layout/a11y regressions:
  1. On `/index/atomicals/arc20`, filter `<select>` controls render abnormally tall with top-aligned text at both `768px` and `320px`, and the `"Refreshing..."` label overflows its button border at `320px`.
  2. At `320x667`, the sticky cookie consent bar truncates to `"Privacy cho..."` and overlaps Watchlist and `/developers` cURL blocks; on `/explorer`, the `Paste` button overlaps the search input placeholder; on `/developers`, cURL code clips mid-URL.
  3. Pressing `Escape` to close the **`More`** or **`Connect`** dialog dismisses the modal without returning keyboard focus to its trigger button (violating WAI-ARIA Dialog focus management).
  4. `/portfolio?mode=explore` renders two duplicate `Watchlist` sections stacked back-to-back.
- **Steps to Reproduce:**
  1. Resize to `768x1024` and `320x667` on `/index/atomicals/arc20`, `/explorer`, and `/developers`; inspect `<select>` heights, `"Refreshing..."` button, `Paste` button, cURL block, and cookie bar.
  2. Tab to `More` or `Connect`, press `Enter`, press `Escape`, and check `document.activeElement`.
  3. Open `/portfolio?mode=explore` and scroll through the Watchlist area.
- **Evidence:**
  - Browser Pass 2 (`w18_7_explorer_browser_p2.md`): verified all 4 defects across `768x1024` and `320x667` in Light & Dark modes.
- **Proposed Fix:** Fix explicit height/line-height and flex-shrink rules on ARC-20 `<select>`s and the refresh button; add right padding on the `/explorer` search input for `Paste`, `overflow-x: auto` on `/developers` cURL `<pre>`, and safe-area bottom spacing for the cookie banner; restore focus to the invoking trigger on dialog `Escape`; deduplicate the `Watchlist` component on `/portfolio?mode=explore`.
- **User Impact:** Narrow-screen mobile users encounter overlapping controls and truncated copy, and keyboard/screen-reader users lose their place in the page whenever closing global dialogs.

---

#### [QA-EXP-WEB-20261218-11] Search, semantic HTML & copy polish defects: `Cmd+K` omits Genesis Block `0` and suggests invalid `-1`/`Sat 999999999` lookups, `/admin` nests `<main>` inside `<main>`, empty `<h1>` on `/coverage`/`/developers`/`/legal/terms`, `/discover` cramped `320px` tabs, and duplicated `/agents` tool descriptions

- **ID:** QA-EXP-WEB-20261218-11
- **Timestamp:** 2026-12-18T09:18:10Z
- **Priority:** P3
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.bitcoinuniverse.io` (`Cmd+K`, `/admin`, `/discover`, `/coverage`, `/developers`, `/legal/terms`, `/agents`)
- **Description:** Five low-severity UX, landmark-accessibility, and microcopy defects were observed:
  1. `Cmd+K` omits Genesis Block `0` when typing `"0"`, yet offers nonsensical actions `"Look up -1 on SRC-20"` for `"-1"` and `"Sat 999999999"` for large invalid block heights.
  2. `/admin` nests a `<main>` landmark inside another `<main>` landmark.
  3. At `768x1024`, `/coverage` and `/developers` leave `<main>` with an empty `<h1>`, and `/legal/terms` flashes an empty `<h1>` during load.
  4. At `320x667`, `/discover` tab pills cramp text tightly.
  5. On `/agents` (`Tools` tab), every tool description is rendered twice.
- **Steps to Reproduce:**
  1. Open `Cmd+K` and type `0`, `-1`, and `999999999`.
  2. Visit `/admin`, `/coverage`, `/developers` (`768x1024`), `/legal/terms`, `/discover` (`320x667`), and `/agents` -> `Tools` tab.
- **Evidence:**
  - Browser Pass 1 & 2 (`w18_7_explorer_browser_p1.md`, `w18_7_explorer_browser_p2.md`): verified all 5 defects during interactive keyboard, responsive, and DOM landmark checks.
- **Proposed Fix:** Add explicit Genesis Block `0` recognition and negative-number guards in `Cmd+K`; remove the nested `<main>` on `/admin`; ensure a single non-empty `<h1>` on `/coverage`, `/developers`, and `/legal/terms`; make `/discover` tab pills horizontally scrollable on `320px`; deduplicate the description field in the `/agents` `Tools` card template.
- **User Impact:** Minor confusion in `Cmd+K` suggestions, noisy screen-reader landmarks, and repetitive copy on the `/agents` catalog.

---

### Additional UX & Product Improvement Opportunities (2026-12-18)

1. **Visible `DEV / STAGING` Environment Guardrail & Dynamic Base URLs:** Display a subtle `STAGING` environment pill in the header on `dev.*` hosts, emit `noindex, nofollow`, and drive all nav (`Inscribe`, `Explorer`), `<head>` canonical/OG, `/developers`, `/llms.txt`, and `/AGENTS.md` URLs from environment config so staging users and AI agents never cross into production accidentally.
2. **Honest Live Status Badges on `/coverage` & Protocol Indexes:** Replace static `"With an index: 23"` messaging and silent empty tables with live `Live` / `Empty` / `Degraded (503)` / `Disabled (501)` health indicators so users immediately distinguish genuine zero-activity chains from staging indexer outages.
3. **Canonical `/explorer/<address>` Redirect & Single Unified Watchlist:** Support direct `/explorer/<address>` paths (redirecting cleanly to `/explorer?address=...`), unify the duplicated Watchlist component across `/explorer` and `/portfolio?mode=explore`, add Dogecoin validation parity, and offer a 1-click auto-add toggle/toast after searching an address.
4. **Interactive Staging-Aware `/developers` Runner & Standardized Gateway Contract:** Add an inline `"Try it"` endpoint runner on `/developers` targeting the active environment, and standardize `dev.explorer.bitcoinuniverse.io/api/*` with consistent JSON `400`/`404`/`405` errors, `204` CORS preflights, and `RateLimit-*` headers matching `dev.bitcoinuniverse.io/dev-api/*`.
5. **Compact Mobile Filter Drawer on ARC-20 & Narrow-Viewport Polish:** Collapse the tall `<select>` filters on `/index/atomicals/arc20` into a compact mobile filter sheet below `768px`, ensure horizontal scroll on `/discover` tabs and `/developers` cURL snippets at `320px`, and reserve bottom safe-area clearance whenever the cookie consent bar is visible.

---

## 2026-12-19 Core Product Opportunity & Functional QA Discovery

### Scope & Execution Summary (2026-12-19 Wave 2)

- **Audit Window (UTC):** `2026-12-19T09:05:28Z` to `2026-12-19T09:22:00Z`
- **Target Staging Surface (production `explorer.bitcoinuniverse.io` untouched; zero mainnet broadcasts or mutations):**
  - Primary staging host: `https://dev.explorer.bitcoinuniverse.io` (frontend still serving 128-byte Oct 21 2026 placeholder HTML; live backend API still pinned at `gitCommit: "8dc62cecd"`, v3.3.1, Bitcoin Core `/Satoshi:31.0.0/`, synced to tip `980773`)
  - Secondary non-browser Core staging API parity check: `https://dev.bitcoinuniverse.io` (`/manifest.webmanifest`, `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/.well-known/agent-card.json`, `/dev-api/mempool/api/v1/address/*`, `/dev-api/token-media/v1/*`, `/dev-api/portfolio/summary`)
- **Repository Delta Since `2026-12-18T09:24:00Z`:**
  - `bitcoinuniverseio/mempool@develop`: 6 commits (`7a44e590`, `ced8a755`, `79fc7027` removing ANIMA/PATINA/TANDEM, `961b6692`, `41d18184`, `a9f36653`).
  - `bitcoinuniverseio/mempool@feat/2026-12-18-explorer-premium-ui`: 20+ active commits pushed today (`2026-12-19T05:22Z` to `09:05:13Z`, latest `797d4129`: history-snapshot stall fix `aca39fc3`, gateway drain `3c96bcad`, guided Speed up cards, protocols live-first demotion `733c072f`, RPC relay error-id fix `e99153b9`, Search Ask chips fix). None of these commits are deployed to `dev.explorer.bitcoinuniverse.io` yet.
- **Platform Coverage:**
  - `homepage` & `web`: Non-browser HTTP/TLS-WS/API audit (`p19_w2_explorer_phase1.md`) + 3 dedicated Antigravity Built-In Browser passes (`p19_w2_explorer_browser_p1.md`, `p2.md`, `p3.md`) across Desktop and Mobile (`390x844`).
  - `ios`, `android`, `chrome-extension`: **N/A** per Universe AGENTS.md (no native iOS Explorer app, no native Android Explorer APK, no OpenGroup Chrome extension).
- **1Password / Reviewer Account Check:** Verified secret-free `op_index_20261219.json` (2,904 items; 0 Explorer user-auth logins). Status: **N/A** (public read-only blockchain explorer).

---

### Pre-Timer Competitive Comparison (2026-12-19)

#### Concrete Job & Realistic Exception
- **Concrete Job:** Verify a high-value multi-protocol Bitcoin transaction carrying both BTC change and a Rune or Ordinal/Inscription (confirming which exact output index `vout` received the asset, proving it was not accidentally burned to miner fees or merged onto the wrong change UTXO, and producing a verifiable settlement record for a counterparty or accountant).
- **Realistic Exception:** Mempool fees suddenly spike during a minting wave (e.g., from `<2 sat/vB` to `>100 sat/vB`) and the sender issues an RBF replacement (or recipient attempts CPFP), mutating TXID, output ordering/amounts, or fee deductions while third-party meta-protocol indexers lag behind the chain tip.

#### Competitive Set (Dated Web Sources, 2025-2026)
1. **Strongest Competitor: `mempool.space` (`mempool/mempool` v3.3.x, `https://mempool.space/`, `https://github.com/mempool/mempool/releases`)**
   - *Published claims / observed capability:* Visual projected blocks, sub-1 sat/vB decimal fee tiers, Mempool Goggles tagging Runestones/inscriptions/RBF/CPFP/v3(TRUC)/P2A anchors, Full-RBF replacement timelines, CPFP effective fee calculation, Taproot taptree decoding, and paid Mempool Accelerator (Lightning/card/Apple Pay).
   - *Blind spot:* Tags the presence of Runestones/inscriptions in Goggles, but does not index per-UTXO cross-protocol balances/attachments (Runes/Ordinals/BRC-20/Alkanes/Stamps/Atomicals) or certify whether an RBF replacement preserved or burned a token offset.
2. **Emerging Challengers: `Ordiscan` (`https://ordiscan.com/`), `UniSat Explorer / UniScan` (`https://unisat.io/`), alongside `Ord.io` and `GeniiData`**
   - *Published claims:* Deep meta-protocol indexing across Ordinals, Rare Sats, BRC-20, Runes, and WASM-based **Alkanes** (plus Fractal Bitcoin on UniSat). Ordiscan publishes API tiers at Free ($0/mo, 1k req/mo), Standard ($59/mo, 1M req/mo), and Pro ($199/mo, 5M req/mo) plus x402 pay-per-request. UniSat advertises 300+ API endpoints, UTXO management tools, and an AI Kit (OpenAPI, MCP, CLI).
   - *Blind spot:* Weak or absent Bitcoin-Core-grade projected-block mempool visualization, live RBF replacement lineage graphs, v3/TRUC CPFP package math, and multi-chain DOGE/ZEC telemetry during congestion spikes.
3. **Adjacent Service: `Blockstream.info` (Esplora, `https://blockstream.com/`) + `Sparrow Wallet` (`https://ordinals.com/` & Sparrow UTXO Coin Control)**
   - *Published claims:* Clean Esplora REST/UTXO reads and self-hostable stack; Sparrow offers strict local coin control, UTXO Freeze, and RBF/CPFP fee-bumping against a user's own node.
   - *Blind spot:* Zero native Runes, BRC-20, Alkanes, Stamps, or Atomicals indexing; users must manually verify every `txid:vout` offset (`0`) on external sites before unfreezing or bumping fees, or risk permanent asset burns.
4. **Best Real Workaround:** Multi-tab triangulation across `mempool.space` (RBF timeline, projected block, CPFP effective sat/vB) + `Ordiscan` or `UniScan` (per-output Rune/Ordinal/BRC-20/Alkane attachment check) + `Sparrow Wallet` (UTXO Freeze and manual RBF/CPFP) + manual spreadsheet or screenshot for counterparty proof.

#### Effort, Cost, Reliability & Result Benchmark

| Alternative | Effort (Steps / Time) | Direct Cost | Reliability Under Fee Spike + RBF | Result Quality |
|---|---|---|---|---|
| `mempool.space` alone | 1 tab, ~30s | $0 (or Accelerator fee) | High for BTC/RBF/CPFP; 0% for per-vout Rune/Ordinal/Alkane safety | Proves BTC queue position and RBF chain, but cannot verify asset preservation or burn risk. |
| `Ordiscan` / `UniScan` alone | 1-2 tabs, ~1-2 min | $0 web ($59-$199/mo API) | Medium-low under spikes (lagging indexers, weak RBF/CPFP math) | Shows confirmed token balances, but poor live RBF replacement tracking and no fee-queue ETA. |
| 4-tool workaround (`mempool.space` + `Ordiscan`/`UniScan` + `Sparrow` + notes) | 4 tools, 8-12 steps, 5-15 min | $0-$59/mo + high burn risk | Fragile: human copy/paste across stale indexers; silent false-negatives when an indexer lags | Works for experts only; non-repeatable for teams/merchants/agents; no cryptographic receipt. |
| Bitcoin Universe Explorer (current staging `dev.explorer`) | Staging SPA blocked (128B placeholder); APIs partial | $0 (self-hosted) | Degraded today (RBF `503`, `ord` 432 blocks stale, heavy `/utxo` `502`, `POST .../batch` `403`) | Self-hosted architectural moat already exists (`Bitcoin Core 31.0.0`, `universe-transaction-asset-flow-v1`, `outpoints/:txid/:vout`, `negativeCompleteness`, `reorgEpoch`, ZEC/DOGE dashboards), not yet wired end-to-end. |

#### Evidence Separation (Observed vs Published Claims vs Forecasts) & Predicted Threat
- **Observed behavior (2026-12-19):** Live probes on `dev.explorer.bitcoinuniverse.io` confirmed Bitcoin Core `/Satoshi:31.0.0/`, sub-1 sat/vB precise fees (`1.506..0.1`), exact v3/TRUC CPFP math (`2.0067 sat/vB`), self-hosted `ord` serving `inscriptions`/`runes`/`sats` (432 blocks stale at `980341`), Zcash metaprotocols (`zerdinals`/`zrunes`/`zrc20`) synced to tip (`3692731`), Dogecoin/Zcash dashboards live, and `universe-transaction-asset-flow-v1` + `outpoints/:txid/:vout` schemas live in backend.
- **Published claims (2025-2026 web sources):** `mempool.space` v3.3.x Goggles/v3/P2A/Accelerator features; `Ordiscan` $0/$59/$199 API pricing and x402 support; `UniSat` 300+ endpoints and AI/MCP kit; Bitcoin Core Cluster Mempool (`getmempoolcluster`, `getmempoolfeeratediagram`) and TRUC/P2A specifications (`bitcoinops.org`, `bitcoincore.reviews`, `spark.money`).
- **Forecasts & Predicted Future Threat / Signal (12-18 months):**
  - *Threat 1:* As Bitcoin Core 31.x Cluster Mempool and P2A/TRUC package relay standardize, `mempool.space` will add cluster feerate diagrams and could extend Goggles from tag-only detection into decoded Runestone output cards. *Early signal:* `mempool/mempool` PRs adding Runestone edict decoding or `getmempoolcluster` API routes.
  - *Threat 2:* `UniSat` (already shipping an MCP/OpenAPI AI Kit) or `Ordiscan` could add live RBF timelines and projected-block fee estimation, closing the mempool half of the gap. *Early signal:* UniScan launching RBF replacement feeds or projected-block visualizers.

---

### 1. Verified Capabilities (2026-12-19)

| Capability | Platform | Status | Verification Evidence (2026-12-19) |
|---|---|---|---|
| Bitcoin Mainnet Block -> TX -> Outspends -> Merkle Proof -> Address -> UTXO Consistency | `web` | `passed` | Phase 1 + Pass 1 + Pass 2: tip `980773`, coinbase `315061372`, TX/outspends/hex/merkle-proof (valid tx) 200 OK; `validate-address` passed all 4 types; light address (`16phcQa...`) summary + `/txs` + `/utxo` sums match. |
| Mempool Projected Blocks, Sub-1 sat/vB Precise Fees & v3/TRUC Zero-Fee CPFP Math | `web` | `passed` | Phase 1 + Pass 1 + Pass 2: `106,822`-`106,992` mempool TXs, `/api/v1/fees/precise` (`1.506..0.1 sat/vB`), projected blocks, exact `2.00668896 sat/vB` v3/TRUC zero-fee parent CPFP package math, and `2.397 sat/vB` unconfirmed CPFP. |
| Difficulty Adjustment & Mining Hashrate/Rewards Telemetry | `web` | `passed` | Phase 1 + Pass 2: exact difficulty epoch math (`49.454365%`, `-2.107%`); `/api/v1/mining/hashrate/1m` (`200`, 1847ms) and `/api/v1/mining/blocks/rewards/1m` (`200`, 1266ms). |
| Universe Status, Protocol Manifest & Ready Bitcoin Overlays (`mezcal`, `op_drop`, `chainbloom`) | `web` | `passed` | Phase 1 + Pass 3: `/api/v1/universe/status` (`200`, 376-520ms: 17 sources / 4 ready / 1 stale / 10 degraded / 2 unreachable), `/protocols` (`200`, 39 entries), `/protocols/mezcal/activity` (`200`), `/protocols/op_drop/activity` (`200`), `/protocols/chainbloom/objects` (`200`). |
| Self-Hosted `ord` Direct Asset Lookups (`inscriptions`, `runes`, `sats`, `blocks/:h/inscriptions`) | `web` | `passed` | Phase 1 + Pass 3: `/api/v1/universe/inscriptions/6fb976...i0`, `/runes/DOG•GO•TO•THE•MOON`, `/sats/0`, and `/blocks/980340/inscriptions` all return `200 status: "ok"` up to `ord` checkpoint `980341`. |
| Zcash Metaprotocol Indexers (`zerdinals`, `zrunes`, `zrc20`) | `web` | `passed` | Phase 1: `/api/v1/zcash/protocols/zerdinals` (`632ms`), `/zrunes` (`558ms`, `GLASSTESTONE`), and `/zrc20` (`855ms`, 177 tokens including `ZERO`) all return `200 OK`, synced to tip `3692731` (0 blocks behind node). |
| Mining Pool Attribution & Reward Stats Windowing | `web` | `partial` | Pass 2: 24h pool counts (`121` blocks) and `reward-stats` at `10` & `50000` blocks are accurate, but `avgMatchRate`/`avgFeeDelta`/`avgBlockHealth` are `null`, and `reward-stats` breaks on `-1`, `0`, and `>91k` blocks. |
| Unconfirmed TX / CPFP / RBF Lineage | `web` | `partial` | Phase 1 + Pass 1: CPFP ancestors/descendants and transaction-times work (`200`), but `/api/v1/replacements` and `/api/v1/tx/:txid/rbf` fail `503 rbf_history_unavailable` (`snapshot-restore-failed`). |
| Bitcoin Address & UTXO Index (`/api/address/*` & `/holdings`) | `web` | `partial` | Phase 1 + Pass 1/2/3: summary & `/txs` recovered to `200` and light `/utxo` & `/holdings` return `200`, but heavy/active addresses hit `502`/`504` timeouts, `/capabilities` falsely reports `unavailable`, and `/txs/mempool` returns `404`. |
| Cross-Protocol Transaction Flow & Outpoint Attribution (`/universe/transactions/:txid` & `/outpoints/:txid/:vout`) | `web` | `partial` | Phase 1 + Pass 3: `d6794015...:0` lists 4 Ordinals positions at `980341` and distinguishes plain `:0` vs `OP_RETURN` `:1`, but `inputs: []`/`actions: []` are empty, `mempool-backend` checkpoint is stale at `969052`, and `POST .../batch` returns `403`. |
| Multi-Chain Dashboards & Structural Pending Doginals Parser (`Dogecoin` & `Zcash`) | `web` | `partial` | Phase 1 + Pass 1 + Pass 3: `/api/v1/dogecoin/dashboard` (`6504786`) and `/api/v1/zcash/dashboard` (`3692730`-`3692755`) return `200` and pending Doginals parser works, but `?chain=` is ignored on BTC endpoints, Doge `/tx` & `/address` return `503`, and Zcash readiness/IBD/assetFlow contradict each other. |
| Dedicated Staging Frontend UI (`dev.explorer.bitcoinuniverse.io/` Desktop & Mobile `390x844`) | `homepage` | `failed` | Phase 1 + Pass 1/2/3: all UI routes serve 128B Oct 21 placeholder HTML with 0 interactive nodes, no viewport tag, and zero security headers. |
| Agent & API Discovery Surfaces (`/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/manifest.webmanifest`, `/.well-known/*`) | `homepage` | `failed` | Phase 1 + Pass 2: all root discovery files return `200 text/html 128B`; `/.well-known/*` returns Apache `404`; `/api/v1/openapi.json` returns `404`. |
| Block Audit Pipeline & Bulk Block Reads (`/audit`, `/audit/score`, `/blocks-bulk`) | `web` | `failed` | Pass 2: `/audit` and `/blocks-bulk` return `404`, `/audit/score` returns `"null"`, and `matchRate`/`expectedFees` are `null`. |
| Live WebSocket Frames (`wss://.../api/v1/ws`) & Mainnet Broadcast (`POST /api/tx`) | `web` | `untested` | Phase 1 + Pass 3: raw TLS WS upgrade to `/api/v1/ws` returns `404` so live streaming frames could not be verified; `POST /api/tx` broadcast was intentionally not attempted on mainnet and is blocked by staging nginx `403`. |
| Native Mobile & Extension Surfaces (`ios`, `android`, `chrome-extension`) | `ios`, `android`, `chrome-extension` | `N/A` | Per Universe AGENTS.md, Bitcoin Universe Explorer has no native iOS app, no native Android APK, and no OpenGroup Chrome extension. |

#### Prior Findings Re-Verification Summary (2026-12-19)

| Prior ID | 2026-12-19 Status | Delta / Live Proof |
|---|---|---|
| `QA-EXP-HP-20261217-01` / `QA-EXP-HP-20261215-01` | `still_reproducing` | 128B placeholder HTML still served on `/`, `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/manifest.webmanifest`; nginx still returns `403 text/html` on all `POST /api/*`. |
| `QA-EXP-WEB-20261218-01` | `still_reproducing` | All 7 non-mainnet `/<chain>/api/*` prefixes still return `200 text/html 128B` (while `/api/v1/dogecoin/dashboard` & `/api/v1/zcash/dashboard` return `200 JSON`). |
| `QA-EXP-WEB-20261218-02` | `still_reproducing` | `OPTIONS` still advertises `POST, PUT, DELETE` while nginx returns `403`; `OPTIONS /tools/script/decode` returns `404`; 5x burst emits zero `RateLimit-*` headers. |
| `QA-EXP-WEB-20261218-06` / `EXP-WEB-122` | `partially_fixed` (still open) | **Improved:** `/api/block/0000...` & `/api/tx/0000...` now return `404 JSON`, and invalid/testnet/doge addresses return `400 invalid-address`. **Still open:** `/api/block-height/:h` returns `text/html`, `/merkle-proof` on missing txid returns `500`, encoded traversal/XSS probes return HTML `404`. |
| `QA-EXP-HP-20261218-07` | `partially_improved` (still open) | **Improved:** `ord(bitcoin)` recovered from `unreachable` to `stale` (lag 432). **Still open:** non-API routes omit all 6 security headers, API omits CSP, `/backend-info` & `/init-data` disclose internal host/OS/core metadata. |
| `EXP-WEB-001` | `partially_fixed` (still open) | **Improved:** `/api/address/:addr`, `/txs`, and light `/utxo` now return `200 OK`. **Still open:** heavy `/utxo` returns `502` and `/capabilities` still reports `unavailable` (detailed in `QA-EXP-WEB-20261219-02`). |
| `EXP-WEB-002` | `still_reproducing` | `32/39` protocols still `BLOCKED`; `tap`/`alkanes`/`stamps` `/activity` return `502`; `brc20` returns `200 unconfigured`. |
| `EXP-WEB-003` | `still_reproducing` | `/api/v1/replacements` and `/api/v1/tx/:txid/rbf` still return `503 snapshot-restore-failed`. |
| `EXP-HP-001` | `still_reproducing` | `/api/v1/prices` still disabled (`USD: -1`, `ageSeconds: 9760059`, ~113 days stale). |
| `EXP-HP-013` | `still_reproducing` | `wss://dev.explorer.bitcoinuniverse.io/api/v1/ws` still returns `HTTP/1.1 404 Not Found`. |
| `QA-EXP-WEB-20261217-07` / `QA-EXP-WEB-20261215-11` | `still_reproducing` | `/api/mempool` still returns `fee_histogram: []`; `/fees/recommended` (`2/1/1/1/1`) still inflates sub-1 sat/vB fees 5x-10x vs `/fees/precise` (`1.506..0.1`); multi-second read latencies persist. |
| `QA-EXP-WEB-20261217-04` / `BU-WEB-002` / `BU-WEB-006` | `partially_fixed` (still open) | **Improved:** `dev.bitcoinuniverse.io/dev-api/mempool/api/v1/address/*` recovered to `200` (10.6s). **Still open:** Core `/manifest.webmanifest` HTML `200`, `agent-card.json` `404`, `token-media` `503`, `portfolio/summary` `btcBalanceSats: null`. |

---

### 2. Functional Defects (New & Deduplicated, 2026-12-19)

#### [QA-EXP-WEB-20261219-01] Cross-protocol asset-flow corruption: `mempool-backend` stamped with 11,721-block-stale non-PoW checkpoint (`969052`), empty `inputs: []`/`actions: []`, missing confirmation fields on `/holdings`, and shadowed/blocked batch & runes routes

- **ID:** QA-EXP-WEB-20261219-01
- **Timestamp:** 2026-12-19T09:10:03Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/v1/universe/transactions/:txid`, `/api/v1/universe/transactions/batch`, `/api/v1/universe/outpoints/:txid/:vout`, `/api/v1/universe/outpoints/batch`, `/api/v1/universe/addresses/:addr/holdings`, `/api/v1/universe/runes`
- **Scenario:** Verifying per-input and per-output cross-protocol asset attachments (Ordinals, Runes, Rare Sats) on confirmed and unconfirmed Bitcoin transactions and address holdings.
- **Expected:** `universe-transaction-asset-flow-v1` reports the live `mempool-backend` tip checkpoint (`980773`) alongside each authority's real checkpoint, populates `inputs`, `outputs`, and `actions` for indexed inscription/rune TXs, includes `heightAtomic`/`confirmations` on address holdings, and routes batch and Runes list endpoints cleanly.
- **Actual:**
  1. `GET /api/v1/universe/transactions/:txid?chain=bitcoin&network=mainnet` stamps `mempool-backend` (`esplora-tx-v1`) with a severely stale checkpoint `heightAtomic: "969052"` (11,721 blocks behind tip `980773`, matching lagged `index-atomicals-nfts-and-realms`) and non-PoW `blockHash: "a45140afb7f4c1f0fd02df7440a9b52cd9ffb4a5345f6c6ecf8abac240a846a7"`, while `ord` sits at `980341` (432 blocks stale).
  2. Even for confirmed `ord`-indexed inscription transactions (`d6794015...` and `6fb976ab...`), `inputs: []` and `actions: []` are empty (`complete: false`), and `GET /api/v1/universe/outpoints/6fb976ab.../0` returns `status: "not-indexed"` / `unknownAttachments: true` despite `GET /api/v1/universe/inscriptions/6fb976ab...i0` returning `status: "ok"`.
  3. `/api/v1/universe/addresses/:addr/holdings` omits `heightAtomic` and `confirmations` (observed on `bc1q2s03...`), making 0-conf UTXOs indistinguishable from confirmed UTXOs.
  4. `GET /api/v1/universe/transactions/batch` is shadowed by `:txid` (`400`), `POST /api/v1/universe/transactions/batch` (required by `/pulse`) and `POST /api/v1/universe/outpoints/batch` return staging nginx `403 text/html 128B`, `/api/v1/universe/runes` returns `404`, and `/api/v1/universe/runes/registry` returns `502`.
- **Steps to Reproduce:**
  1. `GET /api/v1/universe/transactions/d4922e99eff7163f46342796e61ce0a75477e7f0eb09b1866eedeae9dd41c950?chain=bitcoin&network=mainnet` and inspect `checkpoint.heightAtomic`, `checkpoint.blockHash`, `inputs`, `outputs`, `actions`.
  2. `GET /api/v1/universe/transactions/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799?chain=bitcoin&network=mainnet` and `GET /api/v1/universe/outpoints/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799/0?chain=bitcoin&network=mainnet`.
  3. `POST /api/v1/universe/transactions/batch?chain=bitcoin&network=mainnet` with JSON `{"txids":["f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16"]}`.
  4. `GET /api/v1/universe/addresses/<addr>/holdings?chain=bitcoin&network=mainnet` and inspect confirmation fields.
- **Evidence:** Phase 1 (`p19_w2_explorer_phase1.md`), Browser Pass 1 (`p19_w2_explorer_browser_p1.md`), Browser Pass 3 (`p19_w2_explorer_browser_p3.md`).
- **Impact:** Wallets, users, and `/pulse` consumers cannot trust cross-protocol TX/UTXO attribution, cannot distinguish confirmed from unconfirmed holdings, and receive broken/stale provenance checkpoints.
- **Proposed Fix:** Preserve each authority's true individual checkpoint instead of propagating the minimum lagged indexer checkpoint onto `mempool-backend`; populate `inputs`/`outputs`/`actions` in `universe-transaction-asset-flow-v1` from `esplora-tx-v1` + `ord`; include `heightAtomic` & `confirmations` on every holding row; register `/batch` routes before `:txid` and allow read-only `POST .../batch` through staging nginx; restore `ord` sync to chain tip and wire `/runes` endpoints.

---

#### [QA-EXP-WEB-20261219-02] Address Index split-brain: `/api/v1/capabilities` falsely reports `addressLookup: unavailable`, active/heavy `/utxo` & `/holdings` fail `502`/`504`, and standard Esplora `/api/address/:addr/txs/mempool` returns HTML `404`

- **ID:** QA-EXP-WEB-20261219-02
- **Timestamp:** 2026-12-19T09:08:43Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/v1/capabilities`, `/api/address/:addr/utxo`, `/api/address/:addr/txs/mempool`, `/api/v1/universe/addresses/:addr/holdings`, `/api/mempool/txids`, `/api/block/:hash/txs/:start`
- **Scenario:** A wallet or SDK checks `/api/v1/capabilities`, fetches an address's UTXO set and pending mempool transactions via standard Esplora/mempool.space routes, and loads cross-protocol holdings for an active address.
- **Expected:** `/api/v1/capabilities` accurately reflects live Electrum health; `/utxo` and `/holdings` return paginated/complete results without 10s timeouts on moderate or active addresses; `/api/address/:addr/txs/mempool` returns a JSON array of unconfirmed transactions.
- **Actual:**
  1. `/api/v1/capabilities` reports `addressLookup: { enabled: true, state: "unavailable", reason: "The address index could not be probed." }` even while `/api/address/:addr` and `/txs` return live `200 OK` data.
  2. `/api/address/:addr/utxo` returns `200 OK` on a 3-TXO address (`16phcQa...`) yet fails with `502 upstream-unavailable` on `bc1qxy...` (1,228 TXOs) and `1A1z...` (83,962 TXOs). Electrum `/address` hits `HTTP 504 address-query-timeout` (~10s) even on moderate 59-TX `bc1p` addresses, and `/api/v1/universe/addresses/:addr/holdings` fails `502` (~10s) on active Ordinals address `bc1qm4qm4...` and timed out (`>12s`) on `16phcQa...`.
  3. Standard Esplora/mempool.space endpoint `GET /api/address/:addr/txs/mempool` returns Express HTML `404` (`Cannot GET /api/address/.../txs/mempool`) for every tested address.
  4. `/api/mempool/txids` times out (`>8s`) and `/api/block/<hash>/txs/50` exceeds `10s` on full blocks.
- **Steps to Reproduce:**
  1. `GET /api/v1/capabilities` and compare `features.addressLookup` against `GET /api/address/16phcQaJRm4ZLm5CFcrwYt5RSbXfgcCAz1`.
  2. `GET /api/address/bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh/utxo` and `GET /api/address/16phcQaJRm4ZLm5CFcrwYt5RSbXfgcCAz1/txs/mempool`.
  3. `GET /api/v1/universe/addresses/bc1qm4qm4.../holdings?chain=bitcoin&network=mainnet`.
- **Evidence:** Phase 1 (`p19_w2_explorer_phase1.md`), Browser Pass 1 (`p19_w2_explorer_browser_p1.md`), Browser Pass 2 (`p19_w2_explorer_browser_p2.md`), Browser Pass 3 (`p19_w2_explorer_browser_p3.md`).
- **Impact:** Esplora-compatible wallets break on `/txs/mempool`, feature-flag clients falsely disable address search based on `/capabilities`, and real active Bitcoin/Ordinals users cannot inspect their UTXO sets or holdings.
- **Proposed Fix:** Repair the `/api/v1/capabilities` Electrum health probe; implement `GET /api/address/:addr/txs/mempool`; add cursor/limit pagination and query timeouts/indexing on Electrum `/utxo`, `/holdings`, `/mempool/txids`, and `/block/:hash/txs/:start`.

---

#### [QA-EXP-WEB-20261219-03] Quantitative & analytics integrity failures: `reward-stats` crashes (`500`) on `-1` and silently corrupts `>91k` totals, Block Audit pipeline returns `null`/`404`, `fee-rates/24h` truncates `0.20 sat/vB` to `0`, and TX vs CPFP `effectiveFeePerVsize` disagree

- **ID:** QA-EXP-WEB-20261219-03
- **Timestamp:** 2026-12-19T09:16:00Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/v1/mining/reward-stats/:count`, `/api/v1/mining/blocks/fee-rates/24h`, `/api/v1/block/:hash/audit*`, `/api/v1/blocks-bulk`, `/api/v1/blocks/:height`, `/api/v1/tx/:txid` vs `/api/v1/cpfp/:txid`
- **Scenario:** Analysts, miners, and fee-estimation clients query historical reward totals, 24h block fee-rate percentiles, block template audit scores, and unconfirmed effective feerates.
- **Expected:** Invalid negative/zero windows return `400 JSON`; large windows return accurate cumulative totals or explicit bounds errors; sub-1 sat/vB block fee rates preserve decimal precision; TX and CPFP endpoints agree on `effectiveFeePerVsize`; block audit returns populated scores or explicit disabled status; out-of-range block height returns `404`.
- **Actual:**
  1. `GET /api/v1/mining/reward-stats/-1` crashes with `HTTP 500`; `0` returns `200` with all-`null` fields; `90000+` silently wraps `startBlock: 0` while summing only ~91k recent blocks (`290k BTC` instead of `20.03M BTC`).
  2. Block audit is broken/incomplete: `avgMatchRate`, `avgFeeDelta`, `avgBlockHealth`, `matchRate`, and `expectedFees` are all `null`; `/audit/score` returns `"null"`; `/audit` and `/blocks-bulk` return `404`.
  3. `/api/v1/mining/blocks/fee-rates/24h` truncates real `0.20 sat/vB` blocks down to integer `0`.
  4. `/api/v1/tx/:txid` and `/api/v1/cpfp/:txid` disagree on `effectiveFeePerVsize` (`699/217.25` vs `699/218` vsize rounding mismatch).
  5. `/api/v1/blocks/999999999` returns `200 []` instead of `404`.
- **Steps to Reproduce:**
  1. Call `GET /api/v1/mining/reward-stats/-1`, `/0`, and `/100000`.
  2. Call `GET /api/v1/mining/blocks/fee-rates/24h` during a sub-1 sat/vB regime and inspect `avgFee_0`/`minFee`.
  3. Compare `effectiveFeePerVsize` between `/api/v1/tx/<unconf_txid>` and `/api/v1/cpfp/<unconf_txid>`.
  4. Call `GET /api/v1/blocks/999999999` and inspect block audit endpoints.
- **Evidence:** Browser Pass 1 (`p19_w2_explorer_browser_p1.md`) and Browser Pass 2 (`p19_w2_explorer_browser_p2.md`).
- **Impact:** Downstream charts, mining dashboards, and wallets ingest silently fabricated supply numbers (`290k` vs `20M BTC`), false `0 sat/vB` fee floors, and conflicting effective feerates.
- **Proposed Fix:** Validate `reward-stats` range (`>= 1`, reject negative/zero with `400` and clamp or accurately aggregate `>91k` without lying about `startBlock: 0`); preserve floating-point precision in `fee-rates/24h`; unify `vsize` calculation across `/tx` and `/cpfp`; return `404` on future heights in `/api/v1/blocks/:height`; wire or cleanly gate block audit metrics.

---

#### [QA-EXP-WEB-20261219-04] Multi-chain backend integrity bugs: `?chain=zcash|dogecoin` silently returns Bitcoin mainnet height `980773`, Dogecoin live mempool `/tx` & `/address` return `503`, and Zcash exhibits readiness flapping, `initialBlockDownload: true` at tip, and `assetFlow.complete: false` despite `0` coverage gaps

- **ID:** QA-EXP-WEB-20261219-04
- **Timestamp:** 2026-12-19T09:11:11Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/v1/blocks/tip/height?chain=zcash|dogecoin`, `/api/v1/dogecoin/tx/:txid`, `/api/v1/dogecoin/address/:addr`, `/api/v1/zcash/dashboard`, `/api/v1/zcash/mempool`, `/api/v1/zcash/tx/:txid`
- **Scenario:** Multi-chain clients query Dogecoin and Zcash tips, mempool transactions, confirmed addresses, and asset flows via Universe Explorer APIs.
- **Expected:** Chain parameters either route to the requested chain or fail loudly with `400`; live Dogecoin mempool transactions and addresses resolve cleanly; Zcash node readiness, tip height, IBD status, NU8 fee parsing, and `assetFlow.complete` are internally consistent.
- **Actual:**
  1. Passing `?chain=zcash` or `?chain=dogecoin` to Bitcoin endpoints (e.g., `/api/v1/blocks/tip/height?chain=zcash`) silently ignores the query parameter and returns Bitcoin mainnet height `980773`.
  2. Dogecoin `GET /api/v1/dogecoin/tx/0a54872f...` (an active live mempool TX visible on the dashboard) and `GET /api/v1/dogecoin/address/DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` return `HTTP 503` (`dogecoin-confirmed-history-unavailable`).
  3. Zcash exhibits multiple state contradictions: readiness flaps (`ready: true -> false`, `node.reachability: unreachable`), dashboard tip skews by 1 block (`3692754` vs `3692755`), `/api/v1/zcash/mempool` reports `initialBlockDownload: true` while synced at tip `3692757`, an NU8 confirmed TX reports `fee-rule-unsupported`, and `assetFlow.complete` returns `false` even when `outOfCoverageCount: 0` and all 3 Zcash metaprotocols (`zerdinals`, `zrunes`, `zrc20`) are ready and complete.
- **Steps to Reproduce:**
  1. Call `GET /api/v1/blocks/tip/height?chain=zcash` and `?chain=dogecoin`.
  2. Call `GET /api/v1/dogecoin/address/DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` and query a live TXID from `/api/v1/dogecoin/dashboard` via `/api/v1/dogecoin/tx/:txid`.
  3. Call `GET /api/v1/zcash/dashboard`, `/api/v1/zcash/mempool`, and inspect a confirmed Zcash NU8 transaction's `assetFlow`.
- **Evidence:** Phase 1 (`p19_w2_explorer_phase1.md`), Browser Pass 1 (`p19_w2_explorer_browser_p1.md`), Browser Pass 3 (`p19_w2_explorer_browser_p3.md`).
- **Impact:** Multi-chain wallets can silently mix Bitcoin heights into Zcash/Dogecoin logic, Dogecoin users cannot inspect addresses or live mempool TXs, and Zcash consumers receive false IBD/incomplete-coverage warnings on a fully synced chain.
- **Proposed Fix:** Reject unsupported `?chain=` values on single-chain Bitcoin routes with `400` (or route explicitly); enable Dogecoin mempool-TX fallback and confirmed history index; fix Zcash IBD boolean derivation, NU8 fee-rule decoder, and `assetFlow.complete` calculation when `outOfCoverageCount === 0`.

---

#### [QA-EXP-WEB-20261219-05] Staging release drift: removed protocols (`anima`, `patina`, `tandem`) remain advertised in `dev.explorer.bitcoinuniverse.io` manifest and sources despite `2026-12-18` removal commits on `develop`

- **ID:** QA-EXP-WEB-20261219-05
- **Timestamp:** 2026-12-19T09:07:40Z
- **Priority:** P2
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/v1/universe/protocols`, `/api/v1/universe/sources`, `/api/v1/backend-info`
- **Scenario:** Verifying that `develop` commits removing deprecated protocols (`ced8a755`, `79fc7027` on `2026-12-18`) and recent backend/gateway reliability fixes reach staging.
- **Expected:** `dev.explorer.bitcoinuniverse.io` runs the latest `develop` build and excludes removed protocols (`anima`, `patina`, `tandem`) from `/api/v1/universe/protocols` and `/api/v1/universe/sources`.
- **Actual:** Staging backend remains pinned at `gitCommit: "8dc62cecd"`, still reporting `protocolCount: 39` including `anima`, `patina`, and `tandem` in `/api/v1/universe/protocols` and `index-anima`, `index-patina`, `index-tandem` in `/api/v1/universe/sources`.
- **Steps to Reproduce:**
  1. Call `GET /api/v1/backend-info` and note `gitCommit: "8dc62cecd"`.
  2. Call `GET /api/v1/universe/protocols` and filter for `anima`, `patina`, `tandem`.
- **Evidence:** Phase 1 (`p19_w2_explorer_phase1.md`): confirmed `protocolCount: 39` with `anima`, `patina`, `tandem` present while `develop` HEAD is `a9f36653` (post `ced8a755` & `79fc7027`).
- **Impact:** Staging API consumers and QA passes cannot validate `develop` protocol-removal guards or the `2026-12-19` reliability fixes prior to production promotion.
- **Proposed Fix:** Wire automated CI/CD deployment from `develop` to `dev.explorer.bitcoinuniverse.io` (both frontend SPA and backend gateway) and enforce the removed-protocol guard (`backend-apis#281`) on staging.

---

### 3. Core Product Opportunities (Ranked, 2026-12-19)

*The opportunities below target durable user needs that would remain unsolved even if every functional defect above were fixed today. Pure UI cosmetics, engagement tricks, and generic AI wrappers are excluded.*

#### Rank #1: Tiered "Safe-to-Spend / Safe-to-RBF" Multi-Protocol Outpoint Guardrail & Verifiable Settlement Receipt

- **Evidence Strength:** `high` (convergently observed across Phase 1 competitive gap + backend schema probe + Browser Pass 1 + Browser Pass 3).
- **Observations vs. Hypotheses:**
  - *Observed:* Bitcoin Universe Explorer already runs self-hosted Bitcoin Core `31.0.0`, self-hosted `ord` (`ordinals`/`runes`/`rare_sats`), Zcash metaprotocols, and already has `universe-transaction-asset-flow-v1` (with `sourceEvidence`, `negativeCompleteness`, `unknownAttachmentCount`, `outOfCoverageCount`, `reorgEpoch`) and `/api/v1/universe/outpoints/:txid/:vout`. Across live passes, indexers lag independently (`ord` 432 blocks, `atomicals` 11,721 blocks, `32/39` protocols blocked), and no competitor unifies mempool RBF/CPFP truth with lag-honest per-outpoint multi-protocol safety.
  - *Hypothesis:* Turning those raw self-hosted primitives into a single per-output **Safe-to-Spend / Safe-to-RBF Verdict** and **Verifiable Settlement Receipt** will eliminate the 4-tool triangulation workaround and prevent accidental high-value Rune/Ordinal burns during fee spikes.
- **Person:** Self-custodial Bitcoin + meta-protocol holders, OTC/NFT traders, treasury operators, and wallet/agent developers who hold BTC alongside Runes, Ordinals, Rare Sats, BRC-20, Alkanes, or Stamps in the same wallets.
- **Triggering Event:** Receiving or sending a multi-protocol Bitcoin transaction (or preparing an RBF fee-bump / UTXO consolidation when mempool fees spike) and needing certainty before spending a change output or confirming settlement to a counterparty.
- **Successful Starting Point:** Even after every staging defect is fixed, the user can open a transaction or address in Explorer and read raw BTC inputs/outputs alongside separate protocol tabs.
- **Remaining Burden:** The user still has to mentally cross-reference `vout` indexes, sat offsets, Runestone edicts/pointers, protocol indexer lag heights, and unconfirmed RBF/CPFP rules to answer two life-or-death questions: *"If I spend or RBF-bump this UTXO right now, will I burn a Rune or Ordinal?"* and *"Can I hand my counterparty a receipt they can verify without trusting a screenshot?"*
- **Frequency / Stakes:** Daily for active traders/desks and weekly for collectors/treasuries; stakes are catastrophic and irreversible ($500 to $100,000+ permanent asset burns to miners from a single naive spend or malformed RBF replacement).
- **Best Workaround + Evidence:** Triangulating 4 tools (`mempool.space` for RBF/CPFP + `Ordiscan`/`UniScan` for Rune/Ordinal offsets + `Sparrow Wallet` UTXO Freeze + manual screenshot/spreadsheet), taking 8-12 steps and 5-15 minutes per transaction, with silent false-negatives whenever an external indexer lags (documented in `ordinals.com` coin-control guides and Step A benchmark).
- **New Capability:** A unified **Outpoint Safety & Provenance Engine** exposed in both UI and `GET /api/v1/universe/outpoints/:txid/:vout/verdict` + shareable `/receipt/:txid` URL/JSON bundle that computes:
  1. **Tiered Spend/RBF Policy Verdict per `vout`:** `SAFE_BTC_SPEND` (verified empty across all Core Authorities synced to tip), `HOLD_CONFIRMED_ASSET` (exact Rune/Ordinal/Rare Sat/BRC-20/Alkane attachment + sat offset), `HOLD_PENDING_STRUCTURAL_ENVELOPE` (instant mempool script check detecting Taproot inscription witness, `6a5d` Runestone `OP_RETURN`, bare-multisig Stamp, or dust carrier before indexers confirm), or `UNVERIFIED_LAG_GAP` (explicitly naming which Core Authority lags behind the UTXO's height).
  2. **RBF Burn-Collision Diff:** When an unconfirmed TX is replaced via RBF (or when a user previews a candidate RBF/PSBT in Explorer), highlights whether output reordering or fee deduction alters a Runestone pointer or Ordinal sat offset.
  3. **Portable Verifiable Settlement Receipt:** A compact signed/canonical JSON + permalink bundling Bitcoin Core merkle proof, block hash, `reorgEpoch`, per-authority `checkpoint` heights, and `negativeCompleteness` coverage bounds.
- **First Useful Result:** Within 2 seconds of pasting any TXID, `txid:vout`, or address, every output displays a color-blind-safe safety badge (`Safe BTC` / `Carries Rune` / `Pending Envelope` / `Unverified: ord lagged`) and a 1-click **"Copy Verified Receipt"** link.
- **Hidden Clue:** Explorer's backend engineers already invented `negativeCompleteness`, `unknownAttachmentCount`, `outOfCoverageCount`, and `reorgEpoch` in `universe-transaction-asset-flow-v1`, plus structural pending Doginals script inspection (Pass 3), proving the hardest conceptual plumbing is already partially built in-house yet completely invisible to end users as a decision guardrail.
- **Possible False Alarm & Safe Recovery:**
  - *False alarm 1 (Pass 3 counterexample):* Marking an outpoint `UNSAFE` whenever any niche indexer is offline (`32/39` protocols currently blocked) would freeze every plain BTC spend and cause alert fatigue. *Safe recovery:* Separate **Core Authorities** (Ordinals/Runes/Rare Sats, BRC-20, Alkanes, Stamps, Atomicals) from **Opt-in Niche Indexers**, run instant structural script pre-filtering on mempool TXs, and offer a transparent override showing exact verified vs unverified protocol sets.
  - *False alarm 2 (Pass 1 counterexample):* Flagging a `0.21 sat/vB` consolidation or CPFP-accelerated parent as "stuck/risky" because integer fee rounding ignores sub-sat fees and descendant packages. *Safe recovery:* Compute effective package feerate (CPFP/TRUC) with sub-satoshi decimal precision before surfacing stuck-TX warnings.
- **Next Natural Occasion:** Every time the user sends a follow-up spend, consolidates UTXOs during a low-fee weekend, bumps a stuck TX during a mint spike, or settles an OTC trade requiring proof of delivery.
- **Friend-Referral Benefit:** Sharing a `/receipt/:txid` link in an OTC chat, Discord trade channel, or accounting ticket lets the recipient verify both Bitcoin confirmation and exact Rune/Ordinal delivery in one click without installing a wallet or trusting screenshots, naturally introducing every counterparty to Universe Explorer.
- **Competitive & Validation Rigor:**
  - *Strongest alternative:* `mempool.space` + `Ordiscan`/`UniScan` + `Sparrow Wallet` manual workflow.
  - *Remaining gap:* Zero existing tool combines live Bitcoin Core mempool/RBF/CPFP lineage, structural pending script inspection, lag-gated multi-protocol `negativeCompleteness`, and portable cryptographic receipts in one self-hosted surface.
  - *Measurable target to beat:* Reduce multi-protocol TX + UTXO spend-safety verification from `8-12 steps / 5-15 min across 4 tools` to **`1 paste / <3 seconds / 1 URL`** with **`0%` silent false-safe verdicts** when any Core Authority lags behind the UTXO creation height.
  - *Predicted competitive threat:* `mempool.space` adding decoded Runestone output cards or `UniSat` adding live RBF timelines + mempool visualization.
  - *Competing explanation:* Power users may prefer wallet-native UTXO freezing (UniSat/Xverse/Sparrow) and rarely visit a web explorer before spending, limiting standalone web adoption unless wallets also consume Explorer's `/verdict` API.
  - *Validation experiment:* Ship `/outpoints/:txid/:vout/verdict` (backed by Core Authorities + structural script filter) and a "Verify Receipt" share button on Explorer TX pages for 30 days; seed 10 active Runes/Ordinals OTC traders and 2 wallet integrations (starting with Universe Wallet).
  - *Outcome measure:* (1) % of TX detail sessions clicking "Copy Verified Receipt" or inspecting outpoint safety badges (`>= 15%`), (2) external click-through rate on shared `/receipt/:txid` links (`>= 2.0` unique viewers per shared receipt), and (3) 30-day repeat weekly usage by non-team addresses/API keys.
  - *Reason to reject:* Reject or descope to an internal wallet API if `<5%` of real TX inspections interact with safety badges/receipts and OTC counterparties continue pasting plain `mempool.space` links instead of `/receipt/:txid` after 30 days.

---

#### Rank #2: Pool-Aware Sub-Satoshi Fee & Package Clearing Advisor (Extending Explorer's `Speed up` Flow)

- **Evidence Strength:** `medium` (directly grounded in Browser Pass 2 live mainnet block observations and Phase 1 fee-regime probes; demand intensity still needs user validation).
- **Observations vs. Hypotheses:**
  - *Observed (Pass 2 & Phase 1):* Mainnet blocks currently clear `0.20 sat/vB` transactions via pools like Foundry and ViaBTC while F2Pool enforces a `1.0 sat/vB` minimum floor, and v3/TRUC zero-fee parent + CPFP child packages clear at exact `2.0067 sat/vB`. Meanwhile standard integer fee tiers (`1 sat/vB`) overcharge 5x-10x, and Explorer is actively building a guided `Speed up` UI (`feat/2026-12-18-explorer-premium-ui`).
  - *Hypothesis:* Adding empirical per-pool `minFee` policy coverage ("% of current hashrate accepting your feerate & v3/TRUC package") and protocol-safe RBF-vs-CPFP guidance directly inside Explorer's `Speed up` flow will save heavy senders/consolidators 50%-80% on fees while preventing unnecessary panic RBF bumps.
- **Person:** Bitcoin UTXO consolidators, Lightning/L2 node operators using v3/TRUC/P2A anchors, and senders whose sub-1 sat/vB or fee-spike transaction appears "stuck."
- **Triggering Event:** A user broadcasts a `0.25 sat/vB` consolidation or a v3/TRUC package, watches two consecutive blocks mined by a `1.0 sat/vB`-floor pool (e.g., F2Pool) pass without confirming their TX, and opens Explorer's `Speed up` tool to decide whether to panic-bump fees.
- **Successful Starting Point:** Even after `/fees/recommended`, `fee-rates/24h`, and RBF history bugs are fixed, the user can see their TX's decimal feerate and projected block position.
- **Remaining Burden:** Aggregate projected-block queues assume uniform miner mempool policy (`1.0 sat/vB` or global median). They do not tell the user that *68% of current hashrate accepts `0.20 sat/vB` while 32% filters `<1.0 sat/vB`*, causing users to needlessly RBF-bump right before a Foundry/ViaBTC block would have cleared them for 5x less.
- **Frequency / Stakes:** Continuous during low-fee consolidation regimes and every fee-spike transition; stakes are 5x-10x wasted fees on large multi-input consolidations plus accidental asset burns if a user RBF-bumps a multi-protocol TX when CPFP would have been safer.
- **Best Workaround + Evidence:** Manually inspecting recent block fee distributions on `mempool.space` block-by-block to guess which pools mine sub-1 sat/vB TXs, or blindly paying `1+ sat/vB` / paid Mempool Accelerator (observed in Pass 2 & Step A).
- **New Capability:** A **Pool Policy & Package Clearing Panel** inside TX details and `Speed up` that computes from Explorer's own confirmed blocks + mempool snapshots:
  1. **Empirical Pool `minFee` & Policy Matrix (rolling 144-block window):** Shows exact % of recent hashrate accepting sub-1 sat/vB tiers (`0.1`, `0.2`, `0.5`, `1.0+`) and v3/TRUC packages, turning "skipped by 2 blocks" into *"Expected in ~2 blocks (71% of hashrate accepts 0.25 sat/vB; last 2 blocks were 1.0-floor pools)."*
  2. **Protocol-Aware RBF vs. CPFP Route Guidance:** Before recommending an RBF bump in `Speed up`, checks the TX's outpoint verdict (Rank #1) and warns if RBF risks disturbing an attached Rune/Ordinal, steering the user to CPFP on a plain BTC change output when safer.
- **First Useful Result:** On any unconfirmed TX, a 1-line clearing reality check (*"68% of network hashrate mines your 0.25 sat/vB rate; wait ~18 min or bump to 1.05 sat/vB for 100% pool eligibility"*) with zero mental math.
- **Hidden Clue:** Pass 2 proved Explorer already ingests exact pool attribution (121 blocks/24h, 69 authentic pool SVGs shipped on `2026-12-18`) and exact v3/TRUC CPFP package math (`2.0067 sat/vB`), and `feat/2026-12-18-explorer-premium-ui` already ships a dedicated `Speed up` workflow.
- **Possible False Alarm & Safe Recovery:**
  - *False alarm (Pass 2 counterexample):* Treating low block-template `similarity` (`Braiins 980764` at `0.3272` or `SECPOOL 980760` at `0.4592`) as "miner censorship" or "restrictive fee floor" is a false alarm caused by ~17% post-previous-block TX arrivals and 12-second inter-block propagation races, while `F2Pool 980773`'s high `0.9563` masks its `1.0 sat/vB` floor.
  - *Safe recovery:* Derive pool `minFee` strictly from **propagation-adjusted confirmed TXs** (excluding TXs first seen `<30s` before block timestamp), display sample size (`N` blocks in last 24h/7d) with confidence intervals, and never display unverified "censorship" accusations.
- **Next Natural Occasion:** Every time a user batches UTXO consolidations, opens/closes Lightning channels with P2A anchors, or opens `Speed up` on a pending transaction.
- **Friend-Referral Benefit:** Users and educators link directly to Explorer's live "Sub-1 sat/vB Pool Acceptance" chart in Bitcoin fee discussions and consolidation guides instead of manually screenshotting individual blocks.
- **Competitive & Validation Rigor:**
  - *Strongest alternative:* `mempool.space` projected blocks + `mempool.space` mining pool pages.
  - *Remaining gap:* `mempool.space` assumes a single homogeneous template policy in its projected blocks and does not pair per-pool empirical `minFee` eligibility with protocol-safe RBF vs. CPFP advice.
  - *Measurable target to beat:* Reduce unnecessary fee-overpayment bumps on sub-1 sat/vB TXs by **`>= 40%`** and predict next-3-block clearing probability within **`+/- 10%`** calibration error across rolling 144-block windows.
  - *Predicted competitive threat:* `mempool.space` adding Bitcoin Core 31.x Cluster Mempool + per-pool `minFee` badges to projected blocks.
  - *Competing explanation:* If global fee regimes stay sustainably above `10+ sat/vB`, sub-1 sat/vB pool-floor divergence shrinks in relevance (though v3/TRUC/P2A policy divergence and protocol-safe RBF-vs-CPFP guidance still apply).
  - *Validation experiment:* Instrument Explorer's `Speed up` page with the read-only Pool Policy Clearing panel for 30 days and measure calibration accuracy + user action shifts (comparing RBF bump initiation rate when `>=60%` of hashrate already accepts the TX's feerate).
  - *Outcome measure:* Brier score / calibration error of clearing probability (`<= 0.12`), share of `Speed up` visitors interacting with the pool-policy breakdown (`>= 20%`), and outbound shares/API calls to `/api/v1/mining/pool-fee-policies`.
  - *Reason to reject:* Reject if empirical pool `minFee` spreads converge within `<0.1 sat/vB` across >90% of hashrate for 60 consecutive days or `<5%` of `Speed up` sessions engage with the policy panel.

## 2026-12-24 Core Product Opportunity & Functional QA Discovery

### Scope & Execution Summary (2026-12-24)
- **Audit Window (UTC):** `2026-12-24T02:01:11Z` to `2026-12-24T02:22:00Z`.
- **Target Staging Surface (production `explorer.bitcoinuniverse.io` untouched; zero mainnet broadcasts, zero mutations, strictly isolated from Open Group hosts):**
  - Primary staging host: `https://dev.explorer.bitcoinuniverse.io` (now serving the live 4,710 B `Universe Explorer` Angular SPA `a31ab6c`, backend `v3.3.1`, release SHA `404371b31` dated `2026-12-22T15:04:03Z`, Bitcoin Core `/Satoshi:31.0.0/`, mainnet tip height `981,379` -> `981,380`).
  - Execution coverage: Phase 0 baseline + competitive research, Phase 1 staging API/sovereignty/multi-chain probes, plus 3 consecutive 5-minute built-in browser passes (`0468bb22-7912-4306-9487-60ac31f67f19`, desktop + mobile `390x844`).
- **Platform Scope Note:** Bitcoin Universe Explorer is a web and public API product only. There are **no** native iOS, native Android, or Chrome extension apps for Explorer (`N/A`).
- **Repository Delta Since `2026-12-19T00:00:00Z`:**
  - `bitcoinuniverseio/mempool@develop`: **78 commits** (from `5f8884f5` on `2026-12-19T09:25Z` through `abd03a5f` on `2026-12-23T05:57Z`), including merged PRs `#210` through `#231` (Pulse/Protocols/Hashrate/Dogecoin/Zcash hydration fixes, on-chain art wall, Rune page redesign, visual trails, chain dashboard in-flight read stability).
  - Active open PRs: **20 open PRs** (`#240` through `#259`, updated through `2026-12-24T01:49Z` targeting `ux/minimal-visual-31` and `develop`), covering Fulcrum hang recovery, confirmed-transaction and last-known address reads, trading proofs, relay page, speed-up UX, ABSP/DBTC search, and no-dash copy hygiene.

---

### Pre-Timer Competitive Comparison

#### Concrete Job & Realistic Exception
- **Concrete Job:** Verify whether a mixed Bitcoin UTXO holds Ordinals, Runes, BRC-20, or Stamps (and trace exact output ownership) before consolidating UTXOs, spending BTC, or bumping a stuck transaction with RBF or CPFP.
- **Realistic Exception:** A minting rush drives fees sharply upward while one or more off-chain asset indexers lag hundreds of blocks behind the Bitcoin tip (or go offline). A user who needs an urgent RBF bump or spend cannot tell whether a UTXO is genuinely plain BTC or simply unverified by a lagging indexer, creating a high-stakes choice between freezing urgent funds or risking an irreversible asset burn.

#### Competitive Set (Dated Web Sources, Checked 2026-12-24)
1. **mempool.space** (`https://mempool.space/`, `https://mempool.space/accelerator`, `https://mempool.space/enterprise`, checked `2026-12-24`)
   - *Published Claims:* Real-time projected mempool blocks, sub-1 sat/vB precision, Full-RBF tracking, CPFP analysis, Mempool Goggles tagging, Mempool Accelerator out-of-band mining-pool acceleration, and Enterprise 99.99% SLA unmetered REST and Electrum RPC; community `mempool-mcp-server` wrappers exist.
   - *Blind Spot:* Tags presence of Runestones/inscriptions in Goggles, but does not certify per-UTXO cross-protocol balances across Ordinals, Runes, BRC-20, Stamps, and Alkanes or attach a lag-honest UTXO safety proof to RBF/CPFP fee bumps.
2. **Ordiscan** (`https://ordiscan.com/`, checked `2026-12-24`)
   - *Published Claims:* API-first Ordinals, Runes, BRC-20, and rare-sat explorer with published tiers: Free ($0/mo, 1,000 req/mo, 100 rpm), Standard ($59/mo, 1M req/mo), Pro ($199/mo, 5M req/mo, 300 rpm), plus keyless pay-per-request **x402** payments in USDC and MCP server integration.
   - *Blind Spot:* Narrower mempool/RBF/CPFP/cluster-mempool tooling and no Dogecoin or Zcash multi-chain parity.
3. **UniScan / UniSat** (`https://uniscan.cc/`, `https://unisat.io/`, checked `2026-12-24`)
   - *Published Claims:* Multi-protocol explorer and Open API covering BRC-20, Runes, Ordinals, and Alkanes across Bitcoin and Fractal Bitcoin; Tester Free (1k calls/day, 5 rps), Specialist ($48/mo, 10k/day), Enterprise ($360/mo, 100k/day), PAYG ($0.50 per 1k calls). Paired with UniSat wallet UTXO lock/split controls.
   - *Blind Spot:* Tightly coupled to the UniSat wallet stack; lacks neutral cross-wallet RBF/CPFP package modeling and Dogecoin/Zcash support.
4. **Ord.io** (`https://ord.io/`, checked `2026-12-24`)
   - *Published Claims:* Consumer-oriented visual Ordinals and Runes discovery, collections, and marketplace feeds; minimal standalone public developer API tiers.
5. **Blockstream.info (Esplora)** (`https://blockstream.info/`, `https://blockstream.com/`, checked `2026-12-24`)
   - *Published Claims:* High-reliability Esplora REST API for Bitcoin and Liquid addresses, UTXOs, and transactions; enforces unauthenticated quotas (~500k req/mo and 700 req/hr per IP), moving production workloads to API keys and paid tiers. Zero meta-protocol indexing.
6. **OKLink** (`https://www.oklink.com/`, checked `2026-12-24`)
   - *Published Claims:* Multi-chain explorer spanning Bitcoin, Dogecoin, EVM, and Solana, but sunset/suspended its legacy public Explorer API service, pushing developers toward alternative data stacks.
7. **Market Inflection (Hiro L1 Shutdown)** (`https://www.hiro.so/`, checked `2026-12-24`)
   - *Published Claims:* Hiro deprecated and shut down its Layer-1 Bitcoin Ordinals, Runes, and BRC-20 APIs (while keeping Stacks APIs active), leaving builders searching for dependable, self-hosted multi-protocol Bitcoin indexers.

#### Effort, Cost, Reliability & Result Benchmark
| Dimension | mempool.space + Ordiscan/UniScan (Manual Split) | Blockstream Esplora + Separate Wallet Lock | Universe Explorer (Current Staging `dev.explorer.bitcoinuniverse.io`) |
|---|---|---|---|
| **Effort to verify mixed UTXO before RBF** | High (3-4 tabs: mempool.space for RBF/CPFP + Ordiscan/UniScan/Stampchain for asset protocols) | High (Esplora has zero meta-protocol awareness; manual wallet coin-control) | Blocked today on staging (`POST /outpoints/batch` returns `403`; 18/22 indexers down/lagging; `/bump` shows static disclaimer only) |
| **API / Tooling Cost** | $0 free tier up to $59-$360/mo paid APIs or x402 USDC per call | Free up to 700 req/hr per IP, then paid API tiers | $0 first-party self-hosted (zero external API vendor fees) |
| **Reliability under indexer lag** | Conflicting balances across separate explorers; no unified lag vector | Accurate raw BTC UTXOs only; blind to meta-protocols | Honest partial-coverage badge (`◐ Partial`) on `/portfolio`, but `/system-status` shows 18/22 indexers degraded/down and `/universe/{status,manifest,protocols}` return `502` |
| **Verifiable result** | No combined BTC + multi-protocol safety proof or RBF PSBT handoff | Raw TX/UTXO JSON only | Strong RBF vs CPFP math on `/bump` + Cluster Mempool Mining Groups on `/package`, but no UTXO-safety scan, PSBT builder, or signed receipt |

#### Evidence Separation (Observed vs Published Claims vs Forecasts) & Predicted Threat
- **Observed (Direct Phase 1 + Browser Passes 1-3 on `2026-12-24`):** Universe Explorer runs 100% self-hosted with zero external API fallbacks across HTML, docs, OpenAPI, and all 4 Angular bundles (`main.efdfb53dad63448c.js`, 1.52 MB). Live `/tx/.../bump?targetFeerate=15` computes accurate RBF vs CPFP tradeoffs and enumerates removed descendants; `/tx/.../package` renders Cluster Mempool Mining Groups; `/portfolio` displays honest `◐ Partial` coverage when indexers lag. However, staging nginx blocks all `POST /api/*` with `403`, `/mcp` returns `502`/`200 HTML`, and 18/22 asset indexers are down or lagging.
- **Published Claims (Dated `2026-12-24` Vendor Docs/Reports):** Ordiscan's $59/$199/x402 USDC tiers and MCP integration, UniSat's $48/$360/PAYG tiers and Alkanes coverage, Blockstream's 500k/mo and 700/hr Esplora caps, Mempool Accelerator Pro and Enterprise 99.99% SLA, Hiro's L1 Ordinals/Runes/BRC-20 API shutdown, and OKLink's legacy Explorer API sunset.
- **Forecasts & Plausible Future Entrant/Shift:** A keyless agent-native "UTXO Safety Oracle + Fee-Bump Gateway" combining `x402`/L402 micropayments, MCP `tools/list`, and wallet-ready PSBT safety signing (for example, Ordiscan expanding its x402+MCP stack into RBF/CPFP safety checks, or mempool.space adding an official per-UTXO asset safety check alongside Accelerator Pro).
- **Observable Leading Signal:** Adoption of `x402`/L402 per-call billing plus official MCP servers on major Bitcoin explorers, paired with Taproot hardware-wallet signing guardrails following the industry Taproot migration wave.

---

### 1. Verified Capabilities

| Platform | Surface / Capability | Status | Direct Proof (`2026-12-24`) |
|---|---|---|---|
| **homepage** | `/` Live SPA delivery, self-hosted sovereignty & core chain metrics | `partial` | Served 4,710 B `Universe Explorer` Angular SPA (`a31ab6c`, `v3.3.1`), live block advance `981,379` -> `981,380` (`SECPOOL`, 5,516 txs), mempool `82,053 -> 80,159`, Difficulty `-5.43%`. **Self-hosted sovereignty: PASS** (0 references to `mempool.space`, `hiro.so`, `unisat.io`, `ordiscan.com`, `blockstream.info`, `oklink.com`, `ord.io`, or `coingecko` across HTML, docs, OpenAPI, and all 4 JS bundles; 0 outbound competitor links). Degraded by initial `502` on chunk `6989.*.js`, `Reconnecting/Offline` header flicker, and frozen fee-retry button (`QA-EXP-HP-20261224-05`). |
| **web** | `/mining` Difficulty, pool donut & hashrate charts | `passed` | Difficulty card, `860 EH/s`, `134.68T`, pool donut (`492x375`) and hashrate/difficulty chart (`506x355`) rendered cleanly without squishing (Pass 1); `/api/v1/mining/hashrate/1m` (`200`, 1.8s) and `/pools/1w` (`200`, 4.2s). |
| **web** | `/block/:height` & `/tx/:txid` Confirmed inspection + mobile `390x844` | `partial` | `/block/981379` (`1.77 MB`, `0.15 - 201 sat/vB`, `3.132 BTC`, `F2Pool`, `6,660 txs`, treemap + `OP_RETURN CORE` tag, 0 mobile overflow); `/tx/d6821508...` (`0.38160992 BTC`, `Confirmed`, `1 From -> 18 To`, `100.17 sat/vB`, `Batch payment`, `SegWit`, `RBF`, `Multisig 2 of 3`, reload-persistent). Partial due to `href="/block/undefined"` and `/block/981380` pagination bugs (`QA-EXP-WEB-20261224-07`). |
| **web** | `/tx/:txid/bump` (Speed up) & `/tx/:txid/package` (Cluster Mempool) | `partial` | `/tx/1614f21c.../bump?targetFeerate=15` accurately priced RBF (`2,700 sat` extra, `3,700 sat` total, listing 3 removed descendants) vs CPFP (`36,075 sat` child on `:0`); `/tx/.../package` rendered Cluster Mempool Mining Groups (`25 txs in 7 groups`). Partial due to `?targetFeerate=1` collapsing `Custom rate` and hiding `Price it` (`QA-EXP-WEB-20261224-06`). |
| **web** | `/portfolio` Honest partial-coverage UX & example view | `partial` | `/portfolio` `Try an example` populated cleanly; modest SegWit address `/portfolio/bitcoin/mainnet/bc1q4l9p...` loaded `200` with explicit `"Holdings source coverage is not complete."`, `◐ Partial` badge, and `Bitcoin 0.11459411 ✓ Proven`. Heavy address `1A1zP1eP...` hangs on `"Loading..."` (`502` on `/holdings`). |
| **web** | `/zcash` Dashboard & Zcash meta-protocols (`Zerdinals`, `ZRunes`, `ZRC-20`) | `partial` | `/zcash` dashboard loaded cleanly (`3,708,983..3,708,976`, `35.22 GSol/s`, `zerdinals`/`zrunes`/`zrc20` `ready`/`qualified`/`complete`), and `/api/v1/zcash/dashboard` returned `200` (5.6s). Clicking any Zcash block fails `404` (`QA-EXP-WEB-20261224-03`). |
| **web** | `/dogecoin` & `/dogecoin/mining` Dashboards & APIs | `failed` | Backend `/api/v1/dogecoin/dashboard` (`200`, tip `6,511,221`), `/dogecoin/block/:hash` (`200`), and `/dogecoin/tx/:txid` (`200`) answer, but browser `/dogecoin` & `/dogecoin/mining` hang indefinitely on skeleton cubes and `/dogecoin/address/DH5yaie...` times out (`QA-EXP-WEB-20261224-04`). |
| **web** | `/pulse`, `/protocols`, `/agents`, `/data` & Agent Discovery | `failed` | Static `/AGENTS.md` (6,057 B), `/llms.txt` (3,213 B), `/openapi.json` (10,797 B, 19 paths), `/api/v1/data/catalog` (`200`), `/data` JSON/NDJSON/CSV downloads (`16 KB` / `13 KB`), `/tools/workbench` read-only decoders, invalid search (`"NOTHING FOUND..."`), and `/api/v1/intelligence/quantum/pqsb` (`200`, `complete`) work. All interactive `POST /api/*` tools fail `403`, `/mcp` fails `502`/`200 HTML`, and Universe gateway endpoints return `502`/timeout (`QA-EXP-WEB-20261224-01`, `QA-EXP-WEB-20261224-02`). |
| **ios** | Native iOS app | `N/A` | No native iOS app exists for Bitcoin Universe Explorer. |
| **android** | Native Android app | `N/A` | No native Android app exists for Bitcoin Universe Explorer. |
| **chrome-extension** | Chrome Extension | `N/A` | No Chrome extension exists for Bitcoin Universe Explorer. |

#### Verified Fixes Since Prior Run (`2026-12-19` -> `2026-12-24`)
- **`EXP-WEB-003` (FIXED):** Live RBF history is restored: `GET /api/v1/replacements` (`200 OK`, 11.9 KB), `GET /api/v1/tx/:txid/rbf` (`200 OK`, 1.9s), and `init-data.rbfHistoryAvailability.status: "available"` (previously `503 snapshot-restore-failed`).
- **Frontend SPA & Agent Docs Live (Partial fix for `QA-EXP-HP-20261217-01`):** Staging no longer serves the 128 B Oct 21 placeholder HTML on `/`, `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/robots.txt`, and `/sitemap.xml`.
- **Mining Charts Unsquished (Fixed per `2026-12-19` xloop task):** `/mining` pool donut (`492x375`) and hashrate/difficulty chart (`506x355`) render at full container dimensions.
- **Capabilities Address Lookup Fixed (Partial fix for `QA-EXP-WEB-20261219-02`):** `/api/v1/capabilities` now accurately reports `addressLookup.state: "ready"`, `indexedTip: 981379`, `lagBlocks: 0`, `backendKind: "electrum"`, and `mempoolIntelligence.state: "ready"`.
- **Asset-Flow Stale PoW Checkpoint Fixed (Partial fix for `QA-EXP-WEB-20261219-01`):** `sourceEvidence[0]` (`mempool-backend`) in `/api/v1/universe/transactions/:txid` now stamps live PoW tip `981380` instead of the 11,721-block-stale `969052` checkpoint.
- **`QA-EXP-WEB-20261218-06` Input-Boundary Errors (FIXED on verified routes):** `/api/block-height/99999999` (`404 JSON`), `/api/block-height/abc` (`400 JSON`), `/api/address/not-a-valid-address` (`400 JSON`), and `/api/v1/dogecoin/tx/nonexistent` (`400 JSON`) now return clean JSON errors.
- **Zcash Dashboard & Portfolio Coverage Disclosure (Partial fix for `QA-EXP-WEB-20261219-04`):** `/zcash` dashboard hydrates cleanly with live `zerdinals`/`zrunes`/`zrc20`, `/api/v1/dogecoin/tx/:txid` & `/block/:hash` answer `200`, and `/portfolio` honestly discloses incomplete coverage with `◐ Partial`.

---

### 2. Functional Defects

#### Prior Findings Re-Verification Summary (2026-12-24)
| Prior ID | 2026-12-24 Status | Verified Evidence |
|---|---|---|
| `EXP-WEB-003` | `fixed` | `/api/v1/replacements` (`200`), `/api/v1/tx/:txid/rbf` (`200`), `rbfHistoryAvailability: available`. |
| `QA-EXP-WEB-20261218-06` | `fixed` | `/api/block-height/99999999` (`404 JSON`), `/block-height/abc` (`400 JSON`), `/address/not-a-valid-address` (`400 JSON`). |
| `QA-EXP-HP-20261217-01` | `partially_fixed` | SPA & `/AGENTS.md`, `/llms.txt`, `/openapi.json` now live; `POST /api/*` still blocked `403`, `/manifest.webmanifest` returns SPA HTML, `/.well-known/agent-card.json` returns `404`. |
| `QA-EXP-WEB-20261218-01` | `still_reproducing` | All 7 non-mainnet `/<chain>/api/*` prefixes (`/dogecoin`, `/zcash`, `/testnet`, `/testnet4`, `/signet`, `/litecoin`, `/liquid`) return misleading `200 text/html` (4,710 B SPA). |
| `QA-EXP-WEB-20261218-02` | `still_reproducing` | `OPTIONS /api/v1/fees/recommended` advertises `GET, POST, PUT, DELETE, OPTIONS` while nginx `403`s all `POST /api/*`; zero `RateLimit-*` headers. |
| `QA-EXP-WEB-20261218-04` | `still_reproducing` | Staging-to-production leakage persists in `root.html` (head SEO link -> `explorer.bitcoinuniverse.io`), `robots.txt` (`Allow: /` + prod Sitemap), `AGENTS.md`, `llms.txt`, `openapi.json`, and `/agents` MCP URL. |
| `QA-EXP-HP-20261218-07` | `still_reproducing` | All 6 security headers missing on `/`, `/AGENTS.md`, `/openapi.json`; CSP missing on API; `/api/v1/init-data` still exposes `hostname: "universe-indexers-2"` and `osVersion: "Linux 6.8.0-151-generic"`. |
| `QA-EXP-WEB-20261217-07` | `still_reproducing` | `/api/mempool` returns `fee_histogram: []`; `/fees/recommended` (`1/1/1/1/1`) inflates `/fees/precise` (`1/0.5/0.197/0.197/0.1`) 5x-10x. |
| `EXP-HP-001` | `still_reproducing` | `/api/v1/prices` disabled (`USD: -1`, `ageSeconds: 10163831`, ~118 days stale). |
| `EXP-HP-013` | `still_reproducing` | `wss://dev.explorer.bitcoinuniverse.io/api/v1/ws` returns `HTTP/1.1 404 Not Found`. |
| `QA-EXP-WEB-20261219-01` | `partially_fixed` | `mempool-backend` checkpoint fixed to live `981380`; `inputs: []`, `outputs: []`, `actions: []`, `complete: false`, `unknownAttachmentCount: 6`, `/outpoints/:txid/:vout` `unavailable`, and `POST /transactions/batch` `403` remain open. |
| `QA-EXP-WEB-20261219-02` | `partially_fixed` | `/capabilities` now reports `addressLookup: ready`; `/api/address/:addr/txs/mempool` still returns Express HTML `404` and heavy address `1A1zP1eP...` `/utxo` & `/holdings` fail `502`. |
| `QA-EXP-WEB-20261219-03` | `still_reproducing` | `/reward-stats/-1` (`500`), `/reward-stats/92000` (`startBlock: 0`), `/block/:hash/audit` (Express HTML `404`), `/fee-rates/24h` truncates sub-1 sat/vB to `0`, and `/cpfp/:txid` uses ceil'd vsize (`981/110 = 8.918` vs `981/109.25 = 8.979`). |
| `QA-EXP-WEB-20261219-04` | `partially_fixed` | `/zcash/dashboard`, `/dogecoin/dashboard`, `/dogecoin/block/:hash`, `/dogecoin/tx/:txid` return `200`; `?chain=dogecoin|zcash` on `/api/blocks/tip/height` still returns BTC `981380`; Dogecoin address times out; Zcash block clicks `404`. |
| `QA-EXP-WEB-20261219-05` | `unverified` | Unverifiable on staging during this pass because `/api/v1/universe/manifest` and `/protocols` returned `502 upstream-unavailable` (34-36s). |

---

#### [QA-EXP-WEB-20261224-01] Edge nginx `POST /api/* -> HTTP 403` breaks five interactive Explorer workflows and MCP RPC, while `/mcp` returns `502`/`200 HTML`
- **ID:** QA-EXP-WEB-20261224-01
- **Timestamp:** 2026-12-24T02:05:31Z
- **Priority:** P0
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/v1/universe/transactions/batch`, `/api/v1/universe/outpoints/batch`, `/api/v1/address/:addr/utxo-reconstruction` (and `/v2`), `/api/v1/data/mcp/rpc`, `/api/v1/data/query`, `/mcp`
- **Scenario:** Using interactive staging features shipped in the live Angular SPA and advertised in `/openapi.json`: Pulse live batch feed, Address `Coins held` Quick/Careful scan, `Asset holdings` outpoint batch lookup, `/agents` `List tools`, and `/data` interactive table query.
- **Expected:** Read-only `POST` query/RPC endpoints advertised by Explorer's own frontend and `/openapi.json` return `200 OK` JSON payloads, and `/mcp` serves valid MCP protocol responses.
- **Actual:** Staging nginx intercepts every `POST /api/*` call and returns `HTTP 403` with the 4,710 B `text/html` Angular SPA shell. This breaks: (1) `/address/bc1q4l9p...` `Coins held` Quick and Careful scans (`POST /utxo-reconstruction` and `/v2` -> `403`); (2) `Asset holdings` (`POST /api/v1/universe/outpoints/batch` -> `403`); (3) `/pulse` (`POST /api/v1/universe/transactions/batch?chain=bitcoin&network=mainnet` -> `403`); (4) `/agents` `List tools` (`POST /api/v1/data/mcp/rpc` -> `403`); and (5) `/data` query runner (`POST /api/v1/data/query` -> `403`). Separately, `GET /mcp` fails with `502 Bad Gateway` (6.3s) and `POST /mcp` returns misleading `200 text/html` (4,710 B SPA).
- **Steps to Reproduce:**
  1. Open `https://dev.explorer.bitcoinuniverse.io/address/bc1q4l9paspmx3p6zcvrx6863cqy0wqgfqq4wwqclp` and trigger `Coins held` Quick or Careful scan -> observe `HTTP 403` on `POST /utxo-reconstruction` and `POST /universe/outpoints/batch`.
  2. Open `/agents` and click `List tools`, or run a table query on `/data`, or `POST` JSON-RPC to `/api/v1/data/mcp/rpc` -> observe `HTTP 403` HTML response.
  3. Send `GET /mcp` and `POST /mcp` -> observe `502 Bad Gateway` and `200 text/html`.
- **Evidence:** Phase 1 API probes (`2026-12-24T02:05Z`), Browser Pass 1 (`u1_explorer_browser_p1.md`), Browser Pass 2 (`u1_explorer_browser_p2.md`), Browser Pass 3 (`u1_explorer_browser_p3.md`).
- **Impact:** Five core user-facing Explorer capabilities and the entire advertised agent/MCP RPC interface are completely non-functional on staging despite being wired in both the UI and `/openapi.json`.
- **Proposed Fix:** Allowlist the read-only `POST` query/batch/RPC routes in staging nginx (with strict JSON body-size limits and rate limiting), return JSON `405`/`403` instead of SPA HTML for disallowed methods on `/api/*`, and fix the `/mcp` upstream proxy target so `GET`/`POST /mcp` reaches the live MCP handler.

#### [QA-EXP-WEB-20261224-02] Staging Universe Protocol Gateway returns `502`/timeouts across status, manifest, protocols, pulse, tokens, and chains while 18/22 indexers are degraded or down
- **ID:** QA-EXP-WEB-20261224-02
- **Timestamp:** 2026-12-24T02:08:39Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/api/v1/universe/{status,manifest,protocols,pulse,tokens,sources}`, `/api/v1/chains`, `/api/v1/{bitcoin,dogecoin,zcash}/status`, `/protocols/runes`, `/system-status`
- **Scenario:** Checking multi-protocol health, browsing `/protocols/runes` or `/pulse`, or querying the public OpenAPI chain/source status routes.
- **Expected:** Gateway status, manifest, protocol, and chain routes answer within 2-5s with current indexer health, and `/protocols/runes` hydrates cleanly.
- **Actual:** `/api/v1/universe/status` (35.6s), `/api/v1/universe/manifest` (34.1s), and `/api/v1/universe/protocols` (35.7s) fail with `502 {"error":"upstream-unavailable"}`. `/api/v1/universe/pulse`, `/api/v1/universe/tokens`, `/api/v1/universe/sources`, `/api/v1/chains`, and `/api/v1/{bitcoin,dogecoin,zcash}/status` all time out (>20-35s). In the browser, `/protocols/runes` remains stuck on loading skeletons for >20s, `/pulse` stalls at `4/22 sources` (`"Asset source offline..."`), and `/system-status` confirms only 4/22 sources `Working` (`bitcoin`, `mezcal`, `chainbloom`, `drops/op_drop`), 10 `Partly working` (`ordinals`/`rare_sats`/`runes` lagging ~240 blocks at `981,141`; `tap` at `919,930`; `dmt` at `919,430`; 7 unheighted), and 8 `Down` (`arc20`, `brc20`, `op_return/op_names`, `op_names`, `stamps/src20/src101`, `unat`, `witness_circles`, `ordex`).
- **Steps to Reproduce:**
  1. Request `GET /api/v1/universe/status`, `/api/v1/universe/protocols`, and `/api/v1/chains` with a 35s timeout -> observe `502 upstream-unavailable` or socket timeout.
  2. Navigate to `/protocols/runes` and `/system-status` -> observe >20s skeleton stall on Runes and 18/22 sources degraded or down on `/system-status`.
- **Evidence:** Phase 1 35s sequential probe (`2026-12-24T02:08Z`), Browser Pass 1 (`u1_explorer_browser_p1.md`), Browser Pass 3 (`u1_explorer_browser_p3.md`).
- **Impact:** Multi-protocol asset discovery (`/pulse`, `/protocols/runes`, `/tokens`) and cross-protocol UTXO attribution cannot complete reliably on staging.
- **Proposed Fix:** Enforce fast per-source timeouts (e.g., 1.5s) and cached last-known health snapshots in the Universe gateway so slow or offline indexers never stall aggregate `/status`, `/manifest`, `/protocols`, or `/chains` responses for 35s, and restore the down/lagging staging indexers (`ordinals`/`runes`, `brc20`, `stamps`, `arc20`).

#### [QA-EXP-WEB-20261224-03] Zcash block drill-down fails `HTTP 404` on every live block clicked from `/zcash` and renders empty `<main>` by height
- **ID:** QA-EXP-WEB-20261224-03
- **Timestamp:** 2026-12-24T02:19:16Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/zcash/block/:hash`, `/zcash/block/3708800`, `/api/v1/zcash/dashboard`
- **Scenario:** Opening `/zcash` and clicking any live block card (e.g., `3,709,004` or `3,708,816`) or navigating directly to a Zcash block height (`/zcash/block/3708800`).
- **Expected:** Clicking a live Zcash block opens its block details, transactions, and metadata; Zcash mempool and address history subsystems stay fresh.
- **Actual:** Every live Zcash block clicked from `/zcash` returns `HTTP 404` with the error `"The node that serves this chain's own blocks and transactions did not answer"`, and `/zcash/block/3708800` renders a blank `<main>` container. Additionally, `/api/v1/zcash/dashboard` reports `mempool` degraded (`mempool-collector-stale`, ~80 min lag: `00:49Z` vs `02:09Z`, `txCountAtomic: 0`) and `address-history` marked `stale: true`.
- **Steps to Reproduce:**
  1. Navigate to `https://dev.explorer.bitcoinuniverse.io/zcash` and click the latest block (`3,709,004` or `3,708,816`).
  2. Navigate directly to `/zcash/block/3708800`.
- **Evidence:** Browser Pass 3 (`u1_explorer_browser_p3.md`), Phase 1 `/api/v1/zcash/dashboard` probe (`2026-12-24T02:10Z`).
- **Impact:** Users can view the Zcash dashboard summary, but every block inspection click dead-ends in a `404` or empty page.
- **Proposed Fix:** Verify the Zcash block-by-hash and block-by-height backend route mapping and upstream node RPC reachability, render an explicit error state instead of empty `<main>` on height lookup failure, and restart/monitor the Zcash mempool collector.

#### [QA-EXP-WEB-20261224-04] `/dogecoin` and `/dogecoin/mining` web dashboards still hang indefinitely on skeleton cubes while Dogecoin address lookups time out
- **ID:** QA-EXP-WEB-20261224-04
- **Timestamp:** 2026-12-24T02:08:58Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/dogecoin`, `/dogecoin/mining`, `/api/v1/dogecoin/address/:addr`, `/api/v1/dogecoin/dashboard`
- **Scenario:** Navigating to `/dogecoin` or `/dogecoin/mining` in the browser, or inspecting a Dogecoin address (`DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L`).
- **Expected:** `/dogecoin` and `/dogecoin/mining` hydrate into live block cubes, mempool stats, and mining charts within a few seconds, and address lookups return bounded paginated responses.
- **Actual:** Despite `/api/v1/dogecoin/dashboard` answering `200 OK` directly (in 7.2s-10.8s, tip `6,511,221`), browser routes `/dogecoin` and `/dogecoin/mining` remain stuck indefinitely on skeleton cubes with pending/aborted `dogecoin/*` client fetches. Directly calling `GET /api/v1/dogecoin/address/DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` timed out (>21.6s), and all 4 Dogecoin protocol indexers in `dashboard.subsystems` are degraded or unavailable (`doginals:protocol-authority-stale`, `drc20:authority-capability-disabled`, `tap_doge:protocol-authority-unavailable`, `dunes:authority-capability-disabled`).
- **Steps to Reproduce:**
  1. Navigate to `https://dev.explorer.bitcoinuniverse.io/dogecoin` and `/dogecoin/mining` -> observe skeleton cubes never resolving.
  2. Request `GET /api/v1/dogecoin/address/DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L` -> observe >20s timeout.
- **Evidence:** Browser Pass 1 (`u1_explorer_browser_p1.md`), Phase 1 Dogecoin probes (`2026-12-24T02:09Z` - `02:10Z`).
- **Impact:** Dogecoin Explorer pages appear completely broken to web users on staging even though the underlying dashboard endpoint is reachable.
- **Proposed Fix:** Confirm commit `5bcad786` / PR `#231` ("Chain dashboards: never cancel a read in flight") is deployed to staging with client timeout headroom above the 7-11s `/api/v1/dogecoin/dashboard` response time, cache the Dogecoin dashboard snapshot for sub-second TTFB, and paginate heavy Dogecoin address lookups.

#### [QA-EXP-HP-20261224-05] Homepage `/` initial chunk `502`, `Reconnecting/Offline` header flicker, frozen `"Fee estimates unavailable"` retry, and `/data/live` `"Connecting"` hang
- **ID:** QA-EXP-HP-20261224-05
- **Timestamp:** 2026-12-24T02:08:58Z
- **Priority:** P1
- **Status:** open
- **Platform:** homepage
- **Location:** `https://dev.explorer.bitcoinuniverse.io/`, `/6989.54b33ee8a1103fb0.js`, `wss://dev.explorer.bitcoinuniverse.io/api/v1/ws`, `/data/live`
- **Scenario:** Cold-loading the Explorer homepage `/` and opening `/data/live` to watch live fee estimates, block timeline updates, and real-time streams.
- **Expected:** All lazy JS chunks load cleanly, WebSocket or polling fallback keeps header status accurate, fee estimates render (or cleanly recover on `Retry`), and `/data/live` connects.
- **Actual:** Cold load hit `HTTP 502` on lazy JS chunk `6989.54b33ee8a1103fb0.js` (`ChunkLoadError`). The `/` header flickers between `Reconnecting` and `Offline` (corroborated by `wss://dev.explorer.bitcoinuniverse.io/api/v1/ws` returning `HTTP/1.1 404 Not Found`), projected block cubes stall on grey `"Updating..."`, and the fee card shows `"Fee estimates unavailable."` where clicking `Retry` freezes the button permanently disabled in `"Updating fee estimates."`. On `/data/live`, the live stream hangs indefinitely on `"Connecting"`.
- **Steps to Reproduce:**
  1. Cold-load `https://dev.explorer.bitcoinuniverse.io/` and inspect console/network -> observe `502` on `6989.*.js`, `Reconnecting`/`Offline` header flicker, and grey `"Updating..."` cubes.
  2. Click `Retry` on `"Fee estimates unavailable."` -> observe button locks disabled in `"Updating fee estimates."`.
  3. Open `/data/live` -> observe permanent `"Connecting"` state.
- **Evidence:** Browser Pass 1 (`u1_explorer_browser_p1.md`), Browser Pass 3 (`u1_explorer_browser_p3.md`), Phase 1 WebSocket handshake (`HTTP/1.1 404 Not Found`).
- **Impact:** First-time visitors immediately see an unstable, offline-looking homepage with a dead fee-retry control and a broken real-time data stream.
- **Proposed Fix:** Serve immutable hashed JS chunks from persistent static storage/CDN rather than an unstable upstream, wire the nginx WebSocket upgrade proxy for `/api/v1/ws` (or cleanly fall back to HTTP polling without `Offline` flicker), and add a `finalize()` timeout guard on the fee `Retry` handler so it never stays permanently disabled.

#### [QA-EXP-WEB-20261224-06] Unconfirmed TX displays blank `ETA` and false `"could not check whether replaced"` despite `GET /rbf -> 200`, and `/bump?targetFeerate=1` hides `Price it`
- **ID:** QA-EXP-WEB-20261224-06
- **Timestamp:** 2026-12-24T02:14:25Z
- **Priority:** P1
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/tx/:txid` (unconfirmed, e.g., `e0b3ac64...`), `/tx/:txid/bump?targetFeerate=1`
- **Scenario:** Inspecting a live unconfirmed Bitcoin transaction (`3.17 sat/vB`, `SegWit, RBF`) and opening `Speed up` (`/bump`) to test a custom target feerate (`1 sat/vB`).
- **Expected:** Unconfirmed TX displays a clear confirmation ETA, reflects the real `200 OK` RBF replacement check result, and `/bump` displays preset fee tiers plus a functional `Custom rate` input and `Price it` button for any valid `targetFeerate` query parameter.
- **Actual:** On `/tx/e0b3ac64...`, the `ETA` row is completely blank and a warning banner falsely claims `"We could not check whether this payment was replaced"` even though `GET /api/v1/tx/:txid/rbf` returns `HTTP 200`. On `/tx/1614f21c.../bump`, initial load omits preset fee tiers, and navigating with `?targetFeerate=1` collapses the `Custom rate` input and hides the `Price it` action.
- **Steps to Reproduce:**
  1. Open any live unconfirmed RBF-enabled mempool transaction on `/tx/:txid` -> observe blank `ETA` row and false replacement-check error banner while network tab shows `GET /rbf -> 200`.
  2. Open `/tx/1614f21c.../bump?targetFeerate=1` -> observe collapsed `Custom rate` field and missing `Price it` button.
- **Evidence:** Browser Pass 2 (`u1_explorer_browser_p2.md`), Browser Pass 3 (`u1_explorer_browser_p3.md`), Phase 1 `GET /api/v1/tx/:txid/rbf -> 200 OK` verification.
- **Impact:** Users trying to diagnose a stuck payment get misleading replacement warnings, no ETA, and a broken fee-rate adjustment flow when selecting `1 sat/vB`.
- **Proposed Fix:** Parse empty-replacement `200 OK` payloads from `/api/v1/tx/:txid/rbf` as `"Not replaced"` rather than a lookup error, compute ETA from projected mempool-block position (with fallback when WS is offline), keep `Custom rate` and `Price it` visible for any positive `targetFeerate`, and render default preset tiers on initial `/bump` load.

#### [QA-EXP-WEB-20261224-07] Block pagination & heading link corruption (`href="/block/undefined"`, `href="/"`, hanging `?page=3`), stale SPA title, and `/agents` broken anchor / prod origin leakage
- **ID:** QA-EXP-WEB-20261224-07
- **Timestamp:** 2026-12-24T02:14:25Z
- **Priority:** P2
- **Status:** open
- **Platform:** web
- **Location:** `https://dev.explorer.bitcoinuniverse.io/block/981379`, `/block/981380?page=3`, `/portfolio`, `/agents`, `/AGENTS.md`, `/manifest.webmanifest`, `/.well-known/agent-card.json`
- **Scenario:** Browsing block transaction pages, switching via SPA nav to `/portfolio`, or following developer onboarding links on `/agents`.
- **Expected:** Block headings and pagination links carry valid target URLs and paginate reliably; `document.title` updates on every route; `/agents` links to valid in-page targets and environment-matched origins; agent/PWA metadata serves proper MIME types and status codes.
- **Actual:** (1) On `/block/981379`, the `Block 981379` heading link has `href="/block/undefined"`. (2) On `/block/981380`, all pagination links emit `href="/"` and navigating to `?page=3` (`/txs/20`) hangs. (3) SPA navigation to `/portfolio` leaves `document.title` stuck on `"Protocols - Universe Explorer..."`, and `/portfolio/bitcoin/mainnet/1A1zP1eP...` hangs indefinitely on `"Loading..."`. (4) On `/agents`, `"Connect in one step"` links to a non-existent `/#connect` anchor and the MCP URL hardcodes production `https://explorer.bitcoinuniverse.io`; `/AGENTS.md` omits `Content-Type`, `/manifest.webmanifest` returns `200 text/html` SPA, and `/.well-known/agent-card.json` returns Apache `404`.
- **Steps to Reproduce:**
  1. Inspect the heading anchor on `/block/981379` and pagination anchors on `/block/981380`; click page 3 (`?page=3`).
  2. Navigate via header from `/protocols` to `/portfolio` and check `document.title`.
  3. Open `/agents` and inspect `"Connect in one step"` href and displayed MCP endpoint URL; `curl -I` `/AGENTS.md`, `/manifest.webmanifest`, and `/.well-known/agent-card.json`.
- **Evidence:** Browser Pass 1 (`u1_explorer_browser_p1.md`), Browser Pass 2 (`u1_explorer_browser_p2.md`), Phase 1 header/metadata probes (`2026-12-24T02:04Z`).
- **Impact:** Breaks shareable block/page deep links (middle-click / copy-link), strands users on page 3 of large blocks, and misroutes developer/agent clients from staging to production or dead anchors.
- **Proposed Fix:** Bind block heading links to `block.id` / `block.height` only once loaded, render proper `routerLink` + `queryParams` on pagination anchors and diagnose the `/txs/20` stall, wire route title updates for `/portfolio`, resolve `/agents` origin dynamically from `window.location.origin` with a real anchor target, set `Content-Type: text/markdown; charset=utf-8` on `/AGENTS.md`, and serve real JSON for `/manifest.webmanifest` and `/.well-known/agent-card.json`.

---

### 3. Core Product Opportunities (Ranked)

#### Rank #1: Lag-Honest 3-Tier UTXO Asset-Safety Gate + PSBT Fee-Bump Handoff & Signed Settlement Receipt
- **Evidence Strength:** `high` (directly grounded in Browser Passes 2-3 live `/tx/.../bump`, `/tools/workbench`, `/portfolio`, and `/system-status` evidence, Phase 1 outpoint/asset-flow probes, and `2026-12-24` competitive benchmarking).
- **Observations vs. Hypotheses:**
  - *Observed:* `/tx/1614f21c.../bump?targetFeerate=15` already computes exact RBF (`2,700 sat` extra, `3,700 sat` total, enumerating 3 removed descendants) vs CPFP (`36,075 sat` child on `:0`), `/tx/.../package` already renders Cluster Mempool Mining Groups (`25 txs in 7 groups`), `/portfolio` already ships honest `◐ Partial` coverage disclosure, and `/system-status` tracks live height/lag across 22 asset sources. Today `/bump` only prints a static warning (`"Some outputs may hold inscriptions or runes. Check them before you spend."`) with zero indexer check, zero PSBT export, and zero settlement receipt; `/tools/workbench` is read-only.
  - *Hypothesis:* Even after all staging `403`/indexer defects are fixed, users and wallets will still refuse to trust a bare fee calculator during mint spikes unless the fee-bump flow pairs exact UTXO safety verification (with explicit lag transparency) directly with a downloadable unsigned RBF/CPFP PSBT and a verifiable proof receipt.
- **Person:** Active Bitcoin holders, OTC traders, and treasury operators managing Taproot/SegWit wallets that mix raw BTC with Ordinals, Runes, BRC-20, or Stamps.
- **Triggering Event:** A pending payment gets stuck during a fee spike (or a user prepares a low-fee UTXO consolidation) and needs to run RBF/CPFP without accidentally burning an inscription, Rune, or Stamp attached to one of the inputs or change outputs.
- **Successful Starting Point:** Even with every 2026-12-24 defect repaired, `/bump` calculates exact RBF vs CPFP satoshi costs and `/portfolio` shows address holdings, yet the user must still manually cross-check every input/output outpoint across protocol tabs, hand-construct the replacement transaction in an external wallet, and keep screenshots as proof.
- **Remaining Burden:** Manual multi-tab verification under fee pressure, zero machine-readable bridge from Explorer's RBF/CPFP math to a hardware or software wallet (PSBT), and no shareable, timestamped proof showing which indexers verified the outpoints at what block heights.
- **Frequency / Stakes:** Occurs on every stuck high-value transfer, OTC settlement, and periodic UTXO consolidation; a single mistake permanently burns five- or six-figure Ordinals/Runes/Stamps.
- **Best Workaround + Evidence:** Opening 3-4 separate explorers (`mempool.space` for RBF/CPFP math + `Ordiscan` / `UniScan` / Stampchain for asset checks), locking UTXOs manually in Sparrow or UniSat Wallet, and pasting screenshots into OTC chats (`2026-12-24` competitive research).
- **New Capability:** Upgrade `/tx/:txid/bump` and `/tools/workbench` into a **Lag-Honest 3-Tier Asset-Safety Gate + Unsigned PSBT Builder + Verifiable Receipt**:
  1. Automatically inspect every input and output outpoint of the transaction against Explorer's self-hosted protocol indexers and return a 3-tier verdict: `CONTAINS_ASSET` (exact protocol, asset ID, output index), `UNVERIFIED_COVERAGE` (lists every lagging/offline indexer with exact lag blocks and requires explicit user acknowledgement to override), or `VERIFIED_PLAIN_BTC` (all required indexers caught up to tip with negative-completeness proof).
  2. Export an **unsigned RBF or CPFP PSBT** (BIP-174) pre-populated with the chosen target feerate and asset-safe output ordering so any hardware or desktop wallet (Sparrow, Xverse, Coldcard, Ledger) can sign without re-typing.
  3. Generate a downloadable, hash-verifiable JSON and shareable `/receipt/:txid` summary recording the exact block heights and per-protocol indexer states observed at signing/confirmation time.
- **First Useful Result:** Within 3 seconds of opening `Speed up`, the user sees a per-output safety verdict (e.g., `"Output :0 holds Rune DOG*GO*TO*THE*MOON; Output :1 is plain BTC (all 6 core indexers at tip 981,380)"`) and one-click `Download Unsigned RBF PSBT` + `Save Safety Receipt`.
- **Hidden Clue:** Explorer already owns all three hard prerequisites in one self-hosted stack: live Bitcoin Core + Cluster Mempool package math (`/bump`, `/package`), multi-protocol indexer health and lag metadata (`/system-status`, `◐ Partial` UX), and BIP-174 PSBT parsing (`/tools/workbench`).
- **Counterexample / Possible False Alarm & Safe Recovery:** *Counterexample:* Hard-blocking fee bumps whenever *any* of the 22 indexers is down or lagging (as observed today with 18/22 degraded/down) would freeze urgent BTC rescues and make Explorer unusable during congestion. Conversely, showing `"100% Safe"` while `ordinals`/`runes` lags 240 blocks and `brc20`/`stamps`/`arc20` are offline would directly cause irreversible asset burns. *Safe Recovery:* Never emit a false green check under lag; surface `UNVERIFIED_COVERAGE` with the exact missing/lagging protocol list (e.g., `"Ordinals/Runes lagging 240 blocks; BRC-20/Stamps offline"`), let the user choose a protocol scope (e.g., `"I only hold Ordinals/Runes"`), and require an explicit override toggle before generating the PSBT, recording the exact coverage caveat inside the receipt.
- **Next Natural Occasion:** Every time a user clicks `Speed up` on an unconfirmed TX, opens `/tools/workbench` to inspect a PSBT, or verifies an incoming OTC transfer.
- **Friend-Referral Benefit:** OTC counterparties, support desks, and wallet guides share `/receipt/:txid` links and unsigned RBF PSBTs that prove both Bitcoin confirmation and multi-protocol UTXO safety in a single self-hosted link.
- **Strongest Alternative:** `mempool.space` (RBF/CPFP + Accelerator) combined manually with `Ordiscan` or `UniScan` + Sparrow Wallet coin control.
- **Gap:** No single neutral, self-hosted explorer combines Cluster-Mempool-aware RBF/CPFP pricing, lag-honest cross-protocol UTXO safety verdicts, unsigned PSBT generation, and a verifiable receipt.
- **Measurable Target:** >=25% of `/bump` sessions export either an unsigned PSBT or a safety receipt within 60 days of launch, with zero false `"VERIFIED_PLAIN_BTC"` verdicts emitted when any core protocol indexer lags >0 blocks.
- **Predicted Threat:** `Ordiscan` pairing its x402 API with a wallet PSBT builder, or `mempool.space` launching a paid UTXO asset-safety add-on inside Mempool Accelerator Pro.
- **Validation Experiment:** Ship the 3-tier safety check + unsigned RBF PSBT download + JSON receipt behind a flag on `/tx/:txid/bump` for Bitcoin mainnet transactions and measure completion rates on real stuck-TX sessions across 14 days (tracking `CONTAINS_ASSET` catches, `UNVERIFIED_COVERAGE` override rates, and PSBT downloads).
- **Outcome Measure:** Share of `/bump` visits that complete a safety check and download a PSBT or receipt, plus user-reported zero accidental burns during beta.
- **Reason to Reject:** Reject or narrow to receipt-only if <5% of `/bump` visitors download PSBTs over 30 days because wallets fully internalize cross-protocol RBF building, or if keeping core indexers (`ordinals`, `runes`, `brc20`, `stamps`) within <=2 blocks of tip proves operationally unsustainable.

#### Rank #2: Keyless Agent-Ready Multi-Protocol UTXO & Mempool Query Gateway (MCP + Batch Contract with Per-Protocol Freshness Guarantees)
- **Evidence Strength:** `medium-high` (directly grounded in Phase 0 Hiro L1 API shutdown + OKLink legacy API sunset + Ordiscan x402/MCP benchmark, and Phase 1 verified `/openapi.json`, `/llms.txt`, `/AGENTS.md`, `/api/v1/data/catalog`, and 100% self-hosted sovereignty).
- **Observations vs. Hypotheses:**
  - *Observed:* Explorer already ships `/AGENTS.md`, `/llms.txt`, `/openapi.json` (19 routes), `/api/v1/data/catalog`, `JSON`/`NDJSON`/`CSV` dataset exports, and self-hosted multi-chain infrastructure (Bitcoin, Dogecoin, Zcash, PQSB quantum telemetry) with zero third-party vendor lock-in. Meanwhile, Hiro shut down its L1 Ordinals/Runes/BRC-20 APIs, OKLink sunset its legacy Explorer API, Blockstream enforces 700 req/hr caps, and Ordiscan launched keyless x402 USDC + MCP access.
  - *Hypothesis:* Even after staging `POST /api/*` `403`s and `/mcp` `502`s are fixed, AI agents, trading bots, and independent wallets will struggle to adopt Explorer's API unless every batch outpoint/address/mempool response carries standardized, machine-readable freshness metadata (exact per-protocol `indexedTip` and `lagBlocks`), deterministic latency budgets, and frictionless zero-account access (free fair-use tier + optional L402/x402 high-throughput metering).
- **Person:** Bitcoin wallet engineers, automated trading/treasury bot developers, and AI-agent builders migrating off deprecated Hiro/OKLink APIs or hitting Blockstream/UniSat rate caps.
- **Triggering Event:** An engineering team or autonomous agent needs one reliable, read-only endpoint to batch-verify 50 UTXOs across Ordinals/Runes/BRC-20/Stamps plus mempool feerate/RBF status without stitching together four paid SaaS keys or risking silent stale-indexer reads.
- **Successful Starting Point:** Once `POST /api/v1/data/mcp/rpc`, `POST /api/v1/data/query`, and `POST /api/v1/universe/outpoints/batch` return `200`, callers can query individual endpoints, but responses still lack guaranteed latency bounds, consistent `RateLimit-*` headers, and a unified "fail-closed vs allow-stale" contract parameter.
- **Remaining Burden:** Developers must write custom timeout, retry, and cross-endpoint health-check glue to prevent a single lagging protocol indexer (e.g., `dmt` lagging 60k blocks) from silently poisoning or blocking an entire batch UTXO lookup.
- **Frequency / Stakes:** Continuous automated traffic (thousands to millions of calls/day); silent stale responses cause bots to misprice OTC/marketplace bids or broadcast asset-burning transactions.
- **Best Workaround + Evidence:** Paying $59-$360/mo across Ordiscan + UniSat + a separate mempool.space/Esplora backend and running custom quorum-diff scripts (`2026-12-24` competitive benchmark).
- **New Capability:** Turn Explorer's existing OpenAPI + MCP surface into a **Freshness-Guaranteed Agent & Batch UTXO Gateway**:
  1. Add a first-class `maxLagBlocks` / `requiredProtocols` query contract on `/api/v1/universe/outpoints/batch` and MCP tools (`check_utxo_safety`, `estimate_rbf_cpfp`, `query_dataset`) so callers explicitly choose fast partial answers vs strict tip-locked proofs.
  2. Emit standard `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` headers and deterministic `<2s` partial-response deadlines (never 35s hangs when one sub-indexer is offline).
  3. Publish an authoritative `/.well-known/agent-card.json` + working streamable HTTP `/mcp` endpoint with live interactive curl/MCP playground examples on `/agents`.
- **First Useful Result:** A developer or AI agent points Claude/Cursor or a wallet backend at `https://explorer.bitcoinuniverse.io/mcp`, runs `check_utxo_safety(outpoints=[...], requiredProtocols=["ordinals","runes"], maxLagBlocks=2)`, and receives a deterministic <500ms JSON proof with per-protocol tip heights and zero API-key signup friction.
- **Hidden Clue:** Universe already built the hardest part (self-hosted multi-chain nodes + `/openapi.json` + `/llms.txt` + `/AGENTS.md` + `/api/v1/data/catalog` + PQSB quantum feed) without any external API dependencies.
- **Counterexample / Possible False Alarm & Safe Recovery:** *Counterexample:* Opening a rich batch + MCP endpoint without strict per-IP/per-outpoint budgets could let a single scraper flood Electrum or protocol indexers (as seen today with heavy `1A1zP1eP...` timeouts). *Safe Recovery:* Enforce hard batch caps (e.g., max 50 outpoints per call), pre-warmed Redis/in-memory read caches, standard `429` + `Retry-After` headers, and graceful degradation returning cached protocol states clearly tagged `stale: true` rather than hanging upstream connections.
- **Next Natural Occasion:** Every time a builder searches for a Hiro L1 API replacement, configures an MCP server for Bitcoin analysis, or audits multi-chain (BTC/DOGE/ZEC) wallet state.
- **Friend-Referral Benefit:** Open-source wallet repos, MCP server directories (`mcpservers.org`), and developer tutorials link directly to Universe Explorer's zero-key `/mcp` and `/AGENTS.md` as the default sovereign Bitcoin+multi-protocol MCP endpoint.
- **Strongest Alternative:** Ordiscan (`x402` + MCP + $59-$199/mo tiers) paired with `mempool-mcp-server`.
- **Gap:** Ordiscan's MCP does not combine Cluster-Mempool RBF/CPFP math, Dogecoin/Zcash parity, and PQSB quantum telemetry in one sovereign read-only endpoint with explicit `maxLagBlocks` freshness SLAs.
- **Measurable Target:** 100+ weekly active distinct agent/API callers using `/mcp` or `/api/v1/universe/outpoints/batch` within 60 days of launch, with p95 response latency <1.5s and 0% unannounced stale-data responses.
- **Predicted Threat:** Ordiscan or UniSat launching a unified mempool + multi-protocol MCP gateway bundled with x402 micropayments.
- **Validation Experiment:** After fixing `POST /api/*` `403`s and `/mcp` `502`s, ship `maxLagBlocks` + `RateLimit-*` headers + `/.well-known/agent-card.json` + 3 core MCP tools (`check_utxo_safety`, `estimate_rbf_cpfp`, `get_chain_status`), list the server in public MCP registries, and measure 30-day active callers, p95 latency, and error rates.
- **Outcome Measure:** Weekly active unique callers, successful `tools/call` completion rate (>99%), and p95 latency (<1.5s) without degrading web UI responsiveness.
- **Reason to Reject:** Reject high-volume metered gateway expansion if 30-day organic MCP/batch developer adoption remains <20 weekly unique callers after public listing or if self-hosted indexer infrastructure cannot sustain predictable <1.5s p95 reads under batch load.

---

## Production check, 2026-12-26 20:30 UTC (data and backend only)

Read on `https://explorer.bitcoinuniverse.io` with single requests, no browser. The findings of 24 December were made on the dev site, which has its own proxy.

| Finding | Production | Still open |
| --- | --- | --- |
| `20261224-01` | Transaction batch, `data/query` and `data/mcp/rpc` answer POST with 200 JSON. | `/mcp` is not an endpoint: GET returns the page, POST 405. The documented address is `/api/v1/data/mcp/rpc`. The dev proxy still needs its POST rule (Codex). |
| `20261224-02` | `status`, `protocols`, `sources` and `chains` answer in under 1 s. Of 22 sources, 7 are ready, 5 degraded, 3 stale, 6 not configured and 1 not reachable. | The sources themselves (Indexers). `bitcoin/status` took 3.5 s. |
| `20261224-03` | The latest Zcash block opens by hash with 200 in 0.4 s. | Block page by height: design. |
| `20261224-04` | Dogecoin dashboard 0.9 s, the named address 2.8 s, both 200. | None. A live check saw empty block strips, but it had only read the placeholder too early (design, #272). |
| `20261224-05` | The live socket connects (101). | Dev socket 404 (Codex), retry button: design. |
| `20261224-06` | `rbf` answers 200 with empty lists for a transaction that was not replaced. | How the page reads it, and the missing estimate: design. |
| `20261224-07` | Pages of a block's transactions answer: 1.1 s, 6.9 s, 1.1 s. | `/.well-known/agent-card.json` is 404. Links and titles: design. |
| `20261219-03` | Still wrong. | Fixed in mempool PR #277, not live. |

Ranks of 24 December: the data part of rank 2 (freshness per protocol in the output batch) is backend-apis PR #327, merged as e679fdf35, not live. Rank 1 (safety check in three steps, unsigned fee bump, receipt) builds on `/outpoints/:txid/:vout/verdict` and `/receipt/:txid`, which are live; the rest is not started.
