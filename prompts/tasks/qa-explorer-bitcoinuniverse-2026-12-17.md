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
  - **Apple Reviewer / Demo Account Status:** Re-checked secret-free `universe_op_index.json` (26 items across Universe vaults) — zero Apple reviewer or Explorer demo user accounts exist (public read-only + non-custodial wallet surface).

### 2026-12-18 Prior Findings Verification

| Original ID | Original Date | Platform | Summary | Status (2026-12-18) | Verification Evidence (2026-12-18) |
|---|---|---|---|---|---|
| `QA-EXP-HP-20261217-01` | 2026-12-17 | homepage | `dev.explorer` 200 HTML placeholders & 403 HTML on `POST /api/*` | **still_reproducing** | Browser Pass 0 + Phase 1: `/`, `/blocks`, `/watchlist`, `/index/*`, `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`, `/agents`, `/dogecoin/api/*`, `/zcash/api/*` all return `200 text/html 128B`; `/.well-known/*` return Apache `404`; `/api/docs` returns `301 -> /docs/api/rest`; `POST /api/*` returns `403 text/html 128B`; disabled `/api/v1/*` return Express HTML `404`. |
| `QA-EXP-WEB-20261217-02` | 2026-12-17 | web | `/index/ordinals` 503s, empty protocol indexes, `/index/dust20` token-media 503s | **still_reproducing** | Browser Pass 1 + Phase 1: `/index/ordinals` shows `0 Collections` (`503 ORDEX_DISABLED` + `3x 429`); `/index/drc20`, `/index/doginals`, `/index/op20`, `/index/mezcal`, `/index/dust20` remain empty/failing; `/dev-api/token-media/v1/dust20/DUST/content` returns `503 token_logo_storage_requires_b2`; `/dev-api/unisat/v3/market/collection/auction/actions` returns `400` not allowlisted; `/api/v1/universe/status` regressed to `3 ready / 7 degraded / 8 unreachable`. |
| `QA-EXP-WEB-20261217-03` | 2026-12-17 | web | `/index/bitmap` hijacks to empty `OP-20` with `Page not found` title | **partially_fixed** | Browser Pass 1: `/index/bitmap` no longer hijacks to `OP-20` (now displays `"Protocol unavailable"`), **but** `<title>` remains `"Page not found | Universe"`, stale `Atomicals / ARC-20` header persists, and `/explorer` Protocols still lists `"Bitmap"`. |
| `QA-EXP-WEB-20261217-04` | 2026-12-17 | web | `dev.bitcoinuniverse.io` serves `text/html` on `/manifest.webmanifest` & `404` on `agent-card.json` | **still_reproducing** | Phase 1: `/manifest.webmanifest` returns `200 text/html` (`3815B`, `Last-Modified: Fri, 18 Dec 2026 04:47:03 GMT`); `/.well-known/agent-card.json`, `apple-app-site-association`, and `assetlinks.json` return Apache `404` (`236B`). |
| `QA-EXP-WEB-20261217-05` | 2026-12-17 | web | Watchlist bulk-import rejects valid Dogecoin addresses as `1 INVALID` | **still_reproducing** | Browser Pass 1: pasting a valid Dogecoin address into `/explorer` Watchlist still yields `0 new · 1 invalid`. |
| `QA-EXP-WEB-20261217-06` | 2026-12-17 | web | BTC address summary KPIs contradict loaded holdings & stuck `Loading...` | **still_reproducing** | Browser Pass 1 + Phase 1: `Total Assets: —` and `All: — Unavailable` still contradict loaded ARC-20 (`SOPHON 73,974`) and 4 BRC-20 tokens; `/dev-api/mempool/api/v1/address/*` still returns `503 PRIVATE_MEMPOOL_UNAVAILABLE`. |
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
- **Description:** Expanding beyond Dogecoin and Zcash, systematic multi-chain parity testing shows that ONLY Bitcoin Mainnet (`/api/v1/blocks/tip/height` and `/api/blocks/tip/height`) resolves to the live backend (`200 text/plain`, `980652`). Every other network/chain API prefix — Signet, Testnet, Testnet4, Dogecoin, Litecoin, Zcash, and Liquid — falls through to nginx's 128-byte placeholder HTML with `HTTP 200 text/html`.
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
- **Proposed Fix:** Configure staging Backblaze B2 credentials/bucket for `token-media` (or serve deterministic fallback avatars when B2 is disabled), and never serialize `data:image/*;base64` blobs into `?source=` query parameters — resolve on-chain/cached media server-side by token ID or render sanitized inline data URIs directly without proxying them in GET URLs.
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
