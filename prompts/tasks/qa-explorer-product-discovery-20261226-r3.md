# explorer.bitcoinuniverse.io | QA Verification & Core Product Discovery (2026-12-26 Pass R3)

STATUS: active
OWNER: universe-feature-task
UPDATED: 2026-12-26T21:59Z
DONE: Claimed on 2026-12-26. The release with the smaller mobile layout movement (PR #276) is live. On feat/bump-safety: the loader that lets each Workbench tool read a transaction of the chosen chain (O01, logic), check_outputs for agents with a freshness limit and proof per output (O02, tool), a reader for Zcash addresses that runs only in the browser (O03, phase 1), the redirect of the interface description, and a fix that keeps seed phrases and private keys typed into search from leaving the browser. /protocols/atomicals is solved on the design branch ux/after-272. Mining pool figures and pages that stay empty are with design.
NEXT: Release PR #277, then open the pull request for feat/bump-safety. Design wires the Workbench loader and the agent runner into the pages. This session wires the Zcash address hint into search and the key guard into the quick search after PR #272. Then repeat the eight findings of this pass on production.
BLOCKER: POST /api/* answers 403 and the live socket 404 on the dev site. Both are settings of the public web server, Codex owns them. Production is not affected.
REF: https://dev.explorer.bitcoinuniverse.io | https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/qa-explorer-product-discovery-20261226.md | https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/2026-12-26-qa-audit-explorer.md | /home/ubuntu/qa-op-20261226-r3/evidence/explorer.bitcoinuniverse.io/

---

## 1. Scope, Environment, and Prior Coverage Check

- **Target Environment**: `https://dev.explorer.bitcoinuniverse.io` (staging/dev only; production was never touched).
- **Observed Deployed Build**: `v3.3.1 a31ab6c` (`Last-Modified: Sat, 19 Dec 2026 19:21:53 GMT`).
- **PR #276 Deployment Status**: Recent default-branch (`develop`) commits reviewed:
  - `c735ac36` (`2026-12-26T09:49:38Z`): Merge PR #276 consolidated Explorer release of 26 December.
  - `de7c9f28` / `aab7beeb` (`2026-12-26T07:28Z-07:29Z`): Homepage tokens and collections late-load layout stability fix.
  - `3202db2e` (`2026-12-26T03:23:47Z`): Retry failed proof reads while node stays silent (`confirmed-reads.ts`).
  - `7bb3666a` (`2026-12-26T01:52:26Z`): Dogecoin and Zcash placeholder text line fix.
  - **Verification Result**: None of these Dec 26 commits are deployed on `dev.explorer.bitcoinuniverse.io` yet (still serving Dec 19 `v3.3.1 a31ab6c`, and Mobile `390x844` homepage still exhibits `CLS = 0.3539` across 50 shifts). Therefore `verified_fixes` is empty (`0`) for this run.
- **Execution Environment (Strict Universe Isolation)**: `master-universe` (`ubuntu@51.161.86.121`), RAM headroom verified before testing (`50,308 MiB` available of `128,765 MiB`, `39.1%` free). Isolated Playwright Chromium profiles (`/tmp/qa-r3-explorer-bitcoinuniverse-io-p1`, `p2`, `p3`) were created and deleted immediately after every pass.
- **Platform Applicability (Verified Against `bitcoinuniverseio/prompts/AGENTS.md` and `.github/workflows`)**:
  - `homepage`: Tested live (`1440x900` and `390x844`).
  - `web`: Tested live (`1440x900` and `390x844`).
  - `chrome_extension`: `not_applicable` for Explorer (per Universe `AGENTS.md`, only `wallet.bitcoinuniverse.io` ships a Chrome extension; `/docs/faq` confirms Explorer ships no extension or mobile app).
  - `ios`: `not_applicable` (no Universe iOS app; zero iOS workflows in `bitcoinuniverseio/mempool/.github/workflows`).
  - `android`: `not_applicable` (no Universe Android app; zero Android workflows in `bitcoinuniverseio/mempool/.github/workflows`).
- **Fresh Journeys Covered in Pass R3 (Building on Earlier Dec 26 Audits)**:
  - Earlier Dec 26 runs (`qa-explorer-product-discovery-20261226.md` and `2026-12-26-qa-audit-explorer.md`) covered basic homepage, block 900000/981616/981649, SegWit address `bc1qxy2k...`, Genesis `1A1z...`, `/portfolio/new`, `/tx/push`, `/rbf`, `/tx/:txid/bump`, `/pulse`, `/dogecoin`, and `/zcash` drilldowns.
  - Pass R3 deliberately targeted **fresh interactive journeys and deeper root-cause verification**:
    1. Homepage layout stability (`CLS` + shift count on desktop and mobile) and clicking a live showcase item (`Runes`).
    2. `/mining` -> `/mining/pool/foundryusa` -> mined Block `#981687` attribution chain + direct API audit (`GET /api/v1/mining/pool/foundryusa`).
    3. Interactive submission and invalid-input mutation across **all 7 tabs** of `/tools/workbench` (`Script`, `Descriptor`, `PSBT`, `Input check`, `Stack trace`, `Miniscript`, `Taproot tree`), which earlier audits had only viewed passively.
    4. Full Mobile `390x844` CRUD lifecycle for `/saved` local bookmarks (save live Block `#981687` -> reload `/saved` -> verify `localStorage` persistence -> click `Remove` -> reload -> verify deletion).
    5. Role B (AI Agent Operator): `/agents` UI, `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/api/v1/data/openapi.json`, live read-only JSON-RPC `initialize` against `POST /api/v1/data/mcp/rpc` (and `GET` method check), plus `/data` Data Studio network inspection.
    6. Interactive `/tools/calculator` math (`1.25 BTC` -> `125,000,000 sats`), footer `Preferences` / `#amount-select` reachability check, fresh protocol pages (`/protocols/atomicals`, `/protocols/rare-sats`, `/protocols/chainbloom`), `/docs/faq`, and search edge cases (Zcash shielded `zs1...` address and future block height `99999999`).

---

## 2. Competitive Benchmark (Prepared Outside Active Clock, Accessed 2026-12-26)

### Landscape Comparison

| Dimension | Universe Explorer (Observed on dev) | Mempool.space (Strongest Competing Product) | Ordiscan / UniSat AI Kit (Emerging Challengers) | Blockstream Esplora / Blockchair / Bitfeed (Adjacent Services) |
|---|---|---|---|---|
| **Core Scope** | Self-hosted BTC + DOGE + ZEC explorer, 28 Bitcoin metaprotocols, Script/Miniscript/Taproot Workbench, local encrypted portfolio, and `/agents` MCP | Open-source Bitcoin, Lightning, and Liquid mempool explorer, projected blocks, RBF tracking, and paid Mempool Accelerator | Deep Ordinals, Runes, BRC-20, Rare Sats indexing plus developer SDKs, MCP servers, and CLI tools | Blockstream Esplora (privacy-first open-source BTC/Liquid explorer with Tor); Blockchair (SQL-like multi-chain analytics); Bitfeed (live visual mempool) |
| **Published Pricing (2026-12-26)** | Free web UI, zero accounts, zero tracking; public MCP advertised on `/agents` | Free public web and rate-limited API (~10 req/s); Mempool Enterprise from \$1,499/mo with 99.9%-99.99% SLA; Accelerator Pro retrospective optimal bidding (`mempool.space/enterprise`, `mempool.space/accelerator`) | Ordiscan: Free 1k req/mo, Standard \$59/mo (1M req/mo), Pro \$199/mo (5M req/mo), plus `x402` USDC pay-per-request without API keys (`ordiscan.com/docs/api`); UniSat Open API + AI Kit tiered developer/enterprise plans (`docs.unisat.io`) | Blockstream Esplora: free open source; Blockchair: 1k/day free testing, \$10-\$500 one-time packs, \$25-\$1,000+/mo plans (`blockchair.com/api/docs`) |
| **Effort & Result** | Unified multi-chain + Workbench + Agent docs under one origin; currently severely degraded on dev by nginx `403` on all `POST /api/*` routes and `404` WebSockets | Sub-2s live mempool queue position, RBF timeline, and projected block ETA; zero Script/Miniscript/PSBT workbench | Fast token/inscription lookups and working MCP/CLI connectors for AI agents; no Zcash/Dogecoin or Bitcoin Core script debugging | Esplora offers clean minimal-JS privacy; Blockchair enables filtered multi-chain CSV exports; neither integrates Bitcoin Script Workbench or Zcash viewing-key verification |
| **Reliability** | Degraded on dev (every `POST /api/*` returns `403` SPA HTML, WS `404`, mobile CLS `0.3539`, slow 13.5s-16.8s cold hydration) | High WebSocket reliability across 6 global data centers | Reliable REST and MCP APIs for Bitcoin metaprotocols; proprietary backends | Esplora highly reliable and self-hostable; legacy explorers (e.g. Blockchain.com) criticized for ads/bloat; OXT.me offline |

### Concrete Job, Realistic Exception, and Workaround
- **Concrete Job**: A Bitcoin developer or AI agent operator verifies a live transaction's spending script, Taproot commitment, or multi-chain settlement state (BTC, DOGE, or ZEC) and hands a verifiable proof artifact to a teammate or automated workflow.
- **Realistic Exception**: A developer needs to debug a failing Taproot/Miniscript spend or verify a Zcash shielded (`zs1...` / `u1...`) payout while a metaprotocol indexer lags behind tip by several blocks (`ChainBloom` observed 5 blocks behind Bitcoin tip `981,687` at `981,682`) or an AI agent queries MCP during a fee or congestion spike.
- **Best Real Workaround Today**: Run local `bitcoin-cli` + `btcdeb` for raw script/prevout extraction, cross-check `mempool.space` for queue state, query `Ordiscan` or `UniSat` for Ordinals/Runes metadata, sync a full Zcash mobile wallet (`Zashi` / `Ywallet`) for shielded memo verification, and paste screenshots/JSON snippets manually into Slack, GitHub, or spreadsheets.

### Evidence Classification & Future Threat Signal
- **Observed Behavior (Dev, 2026-12-26)**: `dev.explorer.bitcoinuniverse.io` serves `v3.3.1 a31ab6c`, exposes `/AGENTS.md`, `/llms.txt`, `/openapi.json`, `/tools/workbench`, `/mining`, `/saved`, and multi-chain dashboards, but nginx rejects every `POST /api/*` with `HTTP 403` `text/html` (`index.html`), WebSockets return `404`, and mobile CLS reaches `0.3539`.
- **Published Claims (Accessed 2026-12-26)**:
  - `https://mempool.space/enterprise` and `https://mempool.space/accelerator`: 150M+ daily API scale, 99.9%-99.99% SLA, Enterprise starting ~\$1,499/mo, Accelerator Pro API retrospective fee bidding.
  - `https://ordiscan.com/docs/api`: \$0/\$59/\$199 API tiers, official `ordiscan` SDK, Ordiscan MCP server, and `x402` USDC pay-per-request billing without API keys.
  - `https://docs.unisat.io/`: UniSat Open API plus UniSat AI Kit shipping dedicated MCP and CLI servers for AI agents.
  - `https://blockchair.com/api/docs`: SQL-like blockchain query filtering with \$10-\$500 one-time and \$25-\$1,000+/mo tiers.
  - `https://bitcoinops.org/en/topics/cluster-mempool/` and `https://bitcoinops.org/en/topics/package-relay/`: Bitcoin Core 2025-2026 rollout of Cluster Mempool, Package Relay, TRUC v3 (`BIP 431`), and sub-satoshi minimum relay fee floors (`0.1 sat/vB`).
- **Forecast (Plausible Future Entrant / Platform Change)**:
  - **AI-agent MCP registries (`Ordiscan MCP` with `x402` USDC, `UniSat AI Kit MCP`) and Bitcoin Core Cluster Mempool / TRUC v3 debugging tools** will capture developer and autonomous-agent workflows away from passive HTML block explorers. If Universe Explorer fixes its `POST`/WS routing and turns its unique combination (self-hosted BTC/DOGE/ZEC + 28 protocols + Bitcoin Core Script Workbench + zero-account MCP) into chain-linked developer tools and proof-stamped MCP responses, it can defend a differentiated niche no single competitor covers.

---

## 3. Timed Active QA Execution Log (3 Consecutive Passes, Each <= 5 Active Minutes)

| Pass | Role & Viewport | Start UTC | End UTC | Active Duration | Evidence Saved (`master-universe:/home/ubuntu/qa-op-20261226-r3/evidence/explorer.bitcoinuniverse.io/`) |
|---|---|---|---|---|---|
| **Pass 1** | Role A: Bitcoin Developer / Power User (`1440x900` Desktop + Homepage) | `2026-12-26T13:14:09Z` | `2026-12-26T13:17:24Z` | `3m 15s` | `pass1_trace.json`, `p1_01_home_desktop.png`, `p1_01b_home_showcase.png`, `p1_02_showcase_drilldown.png`, `p1_03_mining_pool.png`, `p1_04_workbench_script.png`, `p1_05_workbench_psbt.png`, `p1_06_workbench_taproot.png` |
| **Pass 2** | Role A/B: Mobile Operator & Script Developer (`390x844` Mobile) | `2026-12-26T13:19:14Z` | `2026-12-26T13:20:57Z` | `1m 43s` | `pass2_trace.json`, `p2_01_mobile_home.png`, `p2_03_mobile_saved.png`, `p2_04_mobile_wb_script.png`, `p2_05_mobile_wb_psbt.png`, `p2_06_mobile_wb_taproot.png` |
| **Pass 3** | Role B: AI Agent Operator & Power Analyst (`1440x900` Desktop + Coverage/Counterexample Probe) | `2026-12-26T13:22:09Z` | `2026-12-26T13:23:13Z` | `1m 04s` | `pass3_trace.json`, `p3_01_agents_desktop.png`, `p3_02_data_studio.png`, `p3_03_calculator.png`, `p3_04_protocol_atomicals.png` |

All three temporary browser profiles (`/tmp/qa-r3-explorer-bitcoinuniverse-io-p1`, `p2`, `p3`) were deleted immediately after each pass and verified absent (`ALL_TEMP_PROFILES_CLEAN=OK`).

---

## 4. Verified Capabilities (Strictly Separated From Defects and Ideas)

| Section | Role | Platform | Scenario | Result | Proof |
|---|---|---|---|---|---|
| **Local Bookmarks CRUD (`/saved` + Block `Save`)** | Mobile visitor | `web` (`390x844`) | Save live Block `#981687`, open `/saved`, reload page, verify `universe.bookmarks.v2` persistence and chain/kind filters, click `Remove`, reload again to verify empty state | `passed` | `pass2_trace.json` (`steps.saved_crud`), `p2_03_mobile_saved.png` (`Save` -> `Saved`, reload retained `Block #981687`, `Remove` + reload cleared `localStorage` to `[]` and showed `"Nothing saved yet"`). |
| **Mobile Viewport Layout & PWA Banner Dismiss** | Mobile visitor | `homepage`, `web` (`390x844`) | Check horizontal overflow across `/` and all 7 Workbench tabs; dismiss PWA install banner | `passed` | `pass2_trace.json`: `scrollW === 390` on `/` and all 7 Workbench tabs; `pwaDismissed: true`; `0` broken images (`p2_01_mobile_home.png`). |
| **Documentation FAQ (`/docs/faq`)** | Anonymous visitor | `web` (`1440x900`) | Load FAQ and verify core educational sections and scope disclosures | `passed` | `pass3_trace.json` (`steps.faq_check`): renders Basics, Stuck tx help, Using this website, Advanced, About (`"We only show blockchain data. For wallet help, ask your wallet provider."`); zero extension/mobile app claims. |
| **Mining Dashboard -> Pool -> Block Attribution (`/mining` -> `/mining/pool/foundryusa` -> `/block/981687`)** | Power user | `web` (`1440x900`) | Open `/mining`, click `Foundry USA`, inspect hashrate/dominance chart and recent blocks, click Block `#981687` and confirm matching miner and reward | `partial` | `pass1_trace.json` (`steps.mining_pool_journey`), `p1_03_mining_pool.png`: chart and block rows (`981687`, `981684`, `3.15 BTC`, `3,524` TXs, `1.66 MB`) loaded and matched `/block/981687` (`Foundry USA`, `3.153 BTC`); however top KPI cards remained blank (`D02`) and block tx rows did not populate below pagination (`D07`). |
| **Amount Converter (`/tools/calculator`)** | Developer / User | `web` (`1440x900`) | Enter `1.25` in `#calculator-bitcoin` and verify live satoshi conversion | `partial` | `pass3_trace.json` (`steps.calculator_and_prefs`), `p3_03_calculator.png`: `#calculator-satoshis` updated accurately to `125000000` (`₿ 1.25 000 000 BTC / 125,000,000 sats`), while `#calculator-fiat` stayed disabled (`Unavailable`) due to broken fiat oracle (`D07`). |
| **Agent Discovery Static Docs (`/agents`, `/AGENTS.md`, `/llms.txt`, `/openapi.json`)** | AI Agent Operator | `web` (`1440x900`) | Open `/agents` UI and fetch static discovery artifacts | `partial` | `pass3_trace.json` (`steps.agents_and_mcp`), `p3_01_agents_desktop.png`: `/AGENTS.md` (200, 6,057B), `/llms.txt` (200, 3,213B), `/openapi.json` (200, 10,797B OpenAPI 3.1.0); however URLs hardcode prod on dev and live `POST /api/v1/data/mcp/rpc` fails `403` (`D01`). |
| **Fresh Protocol Metadata Pages (`/protocols/rare-sats`, `/protocols/chainbloom`)** | Collector / Analyst | `web` (`1440x900`) | Open protocol detail pages and verify metadata and indexed heights | `partial` | `pass3_trace.json` (`steps.fresh_protocols`): `Rare Sats` (`Live`, up to block `981,687`) and `ChainBloom` (`Live`, up to block `981,682`) rendered metadata cards with 0 broken images, while `Live activity` failed on `403` batch `POST` (`D01`). |
| **Homepage (`/`)** | Anonymous visitor | `homepage` (`1440x900`, `390x844`) | Cold load, measure hydration, CLS, security headers, live blocks and fees | `partial` | `pass1_trace.json`, `pass2_trace.json`, `p1_01_home_desktop.png`, `p2_01_mobile_home.png`: renders live Block `981,687`, `132,010 waiting`, recent blocks table, 0 broken images; degraded by WS `404` (`Fee estimates unavailable`), mobile `CLS = 0.3539`, slow hydration (`13.5s`-`16.8s`), and missing security headers (`D05`, `D07`). |
| **Developer Workbench (`/tools/workbench` - All 7 Tabs)** | Bitcoin Developer | `web` (`1440x900`, `390x844`) | Click `Try sample` and submit on `Script`, `Descriptor`, `PSBT`, `Input check`, `Stack trace`, `Miniscript`, `Taproot tree`; test invalid input mutations | `failed` | `pass2_trace.json`, `pass3_trace.json`, `p2_04_mobile_wb_script.png`, `p2_05_mobile_wb_psbt.png`, `p2_06_mobile_wb_taproot.png`: all 7 tools failed with `HTTP 403` `text/html` (`index.html`) and printed `"Not available yet."` (`D01`). |
| **Live MCP JSON-RPC Endpoint (`POST /api/v1/data/mcp/rpc`) & `/data` Studio** | AI Agent Operator | `web` (`1440x900`) | Send read-only JSON-RPC `initialize` to dev MCP and load `/data` | `failed` | `pass3_trace.json`, `p3_02_data_studio.png`: `POST /api/v1/data/mcp/rpc` returned `403` `text/html` (`GET` returned `405`); `/data` stuck on `"Loading..."` (`D01`, `D04`). |
| **Showcase Drilldown (`/protocols/runes`) & `/protocols/atomicals`** | Collector | `web` (`1440x900`) | Click `Runes` from homepage; navigate to `/protocols/atomicals` | `failed` | `pass1_trace.json` (`p1_02_showcase_drilldown.png`) blank body on `/protocols/runes`; `pass3_trace.json` (`p3_04_protocol_atomicals.png`) `"Protocol not found"` on `/protocols/atomicals` (`D03`). |
| **Footer Preferences (Amount Unit / Language Toggle)** | Anonymous visitor | `web` (`1440x900`, `390x844`) | Locate and toggle `Preferences` -> `#amount-select` and reload | `untested` | Blocked by `D08`: footer displays `"Preferences"` text without an interactive `button`/`a` trigger, and `#amount-select` stays hidden (`element is not visible`). |
| **Native Apps & Chrome Extension** | N/A | `ios`, `android`, `chrome-extension` | Check Universe `AGENTS.md`, `.github/workflows`, and `/docs/faq` | `untested` | `not_applicable` for Explorer: Universe ships zero iOS/Android apps and Chrome extension belongs exclusively to `wallet.bitcoinuniverse.io`. |

---

## 5. Functional Defects (Strictly Separated From Product Opportunities)

### `QA-EXPLORER-20261226R3-D01` - Systemic Nginx HTTP 403 (`index.html`) Blocks Every `POST /api/*` Request, Breaking All 7 `/tools/workbench` Tabs, Live MCP (`/api/v1/data/mcp/rpc`), and Protocol Batch Feeds
- **Timestamp**: `2026-12-26T13:19:50Z` (Pass 2) & `2026-12-26T13:22:20Z` (Pass 3)
- **Priority**: `P1`
- **Status**: `open` (root-cause expansion of prior `QA-EXPLORER-20261226-D02` and `D03`)
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/tools/workbench`, `/agents`, `/protocols/*`, and all `POST /api/*` routes
- **Scenario**: Submit built-in `"Try sample"` payloads on all 7 Workbench tabs (`Script`, `Descriptor`, `PSBT`, `Input check`, `Stack trace`, `Miniscript`, `Taproot tree`) and invoke read-only JSON-RPC `initialize` on `POST /api/v1/data/mcp/rpc`.
- **Expected vs Actual**:
  - Expected: HTTP 200 JSON responses decoding scripts/descriptors/PSBTs/miniscript/Taproot trees, responding to MCP `initialize`, and returning protocol activity batches.
  - Actual: Nginx (`server: nginx`) rejects **every single `POST /api/*` request** with `HTTP 403` and `content-type: text/html` serving the Angular SPA `index.html` (`<!doctype html> <html lang="en-US"...`). Specifically verified:
    - `POST /api/v1/intelligence/workbench/script/analyze` -> `403`
    - `POST /api/v1/intelligence/workbench/descriptors/parse` -> `403` (breaks both `Descriptor` and `Taproot tree`)
    - `POST /api/v1/intelligence/workbench/psbt/analyze` -> `403`
    - `POST /api/v1/intelligence/workbench/transaction/verify` -> `403` (`Input check`)
    - `POST /api/v1/intelligence/workbench/script/simulate` -> `403` (`Stack trace`)
    - `POST /api/v1/intelligence/workbench/miniscript/compile` -> `403` (`Miniscript`)
    - `POST /api/v1/data/mcp/rpc` -> `403` (meanwhile `GET /api/v1/data/mcp/rpc` returned `405`, proving the backend/route recognizes the path and only `POST` is intercepted!)
    - `POST /api/v1/universe/transactions/batch?chain=bitcoin&network=mainnet` -> `403` (observed on `/protocols/runes`, `/protocols/atomicals`, `/protocols/rare-sats`, `/protocols/chainbloom`, and `/mining/pool/foundryusa`)
  - Every Workbench tab displays `"Not available yet."` to the user even on built-in sample data.
- **Steps to Reproduce**:
  1. Open `https://dev.explorer.bitcoinuniverse.io/tools/workbench`.
  2. Click `Try sample` then `Analyze script` (or repeat across any of the 7 tabs).
  3. Or send `POST https://dev.explorer.bitcoinuniverse.io/api/v1/data/mcp/rpc` with `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"qa","version":"1.0"}}}`.
- **Evidence**: `pass2_trace.json` (`failed_requests` + `steps.mobile_workbench`), `pass3_trace.json` (`failed_requests` + `steps.agents_and_mcp.agentProbes.mcp_init` + `steps.workbench_extra`), screenshots `p2_04_mobile_wb_script.png`, `p2_05_mobile_wb_psbt.png`, `p2_06_mobile_wb_taproot.png`.
- **Impact**: Disables four flagship interactive pillars of Universe Explorer on dev simultaneously: Script/Taproot/PSBT Workbench, AI Agent MCP server, live protocol feeds (`/pulse` and `/protocols/*`), and transaction broadcast (`/tx/push`).
- **Proposed Correction**: Audit nginx / reverse-proxy / WAF `limit_except` or `POST` rewrite rules on `dev.explorer.bitcoinuniverse.io` so `/api/*` `POST` traffic proxies to the backend instead of returning `403` + `index.html`, and add a CI smoke check verifying non-403 JSON responses on `POST /api/v1/data/mcp/rpc` and `POST /api/v1/intelligence/workbench/script/analyze`.

### `QA-EXPLORER-20261226R3-D02` - `/mining/pool/:slug` Leaves All KPI Summary Cards Blank and Fails to Hydrate on Direct Load Despite Backend Returning HTTP 200 JSON
- **Timestamp**: `2026-12-26T13:14:55Z` (Pass 1) & `2026-12-26T13:22:55Z` (Pass 3)
- **Priority**: `P1`
- **Status**: `open`
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/mining/pool/foundryusa`
- **Scenario**: Navigate from `/mining` -> `Foundry USA` (Pass 1) and open `/mining/pool/foundryusa` directly (Pass 3).
- **Expected vs Actual**:
  - Expected: Populate `Addresses`, `Reward`, `Hashrate (24h)`, `Blocks (24h / 1w / All)`, chart, and mined blocks table from `GET /api/v1/mining/pool/foundryusa`.
  - Actual: Navigating from `/mining` loaded `/blocks` and `/hashrate` (rendering the chart and blocks `981687`, `981684`), yet left all top KPI cells (`Addresses`, `Reward`, `Hashrate (24h)`, `Blocks 24h/1w/All`) blank. Opening `/mining/pool/foundryusa` directly left both KPI cards and the blocks table empty after 4.5s without requesting `/api/v1/mining/pool/foundryusa` at all, even though fetching `GET /api/v1/mining/pool/foundryusa` in the same session immediately returned HTTP 200 JSON (`blockCount: {all: 27054, 24h: 32, 1w: 224}`, `blockShare: {24h: 0.2406, 1w: 0.2525}`, 4 payout addresses).
- **Steps to Reproduce**:
  1. Visit `https://dev.explorer.bitcoinuniverse.io/mining` and click `Foundry USA`, or open `/mining/pool/foundryusa` directly.
  2. Observe blank `Addresses`, `Reward`, `Hashrate (24h)`, and `Blocks (24h/1w/All)` values, then fetch `/api/v1/mining/pool/foundryusa` directly to confirm 200 JSON.
- **Evidence**: `pass1_trace.json` (`steps.mining_pool_journey.poolDetail` + `api_statuses`), `p1_03_mining_pool.png`, `pass3_trace.json` (`steps.mining_pool_audit`).
- **Impact**: Mining analysts and pool operators cannot see pool payout addresses, 24h hashrate, or block share counts on pool pages, and shared pool links load empty shells.
- **Proposed Correction**: Decouple the pool detail component's `GET /api/v1/mining/pool/:slug` subscription from the failing WebSocket stream so pool metadata, KPI cards, and blocks hydrate reliably on both SPA navigation and direct deep links.

### `QA-EXPLORER-20261226R3-D03` - `/protocols/runes` Renders Blank Body From Homepage Navigation and `/protocols/atomicals` Returns `"Protocol not found"`
- **Timestamp**: `2026-12-26T13:14:40Z` (Pass 1) & `2026-12-26T13:22:45Z` (Pass 3)
- **Priority**: `P1`
- **Status**: `open`
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/protocols/runes` and `/protocols/atomicals`
- **Scenario**: Click the homepage `Runes` link (Pass 1) and open `/protocols/atomicals` directly (Pass 3).
- **Expected vs Actual**:
  - Expected: Render Runes protocol overview/tokens and Atomicals protocol page (matching `/protocols/rare-sats` and `/protocols/chainbloom`).
  - Actual: Navigating from `/` to `/protocols/runes` rendered only header + PWA banner + footer (zero `<main>` content) while `POST /api/v1/universe/transactions/batch` returned `403`. Navigating to `/protocols/atomicals` rendered `"Protocol not found / We do not know this protocol."` even though prior registry audits listed Atomicals among live protocols.
- **Steps to Reproduce**:
  1. From `https://dev.explorer.bitcoinuniverse.io/`, click `Runes` (`/protocols/runes`) and wait 4.5s.
  2. Navigate to `https://dev.explorer.bitcoinuniverse.io/protocols/atomicals`.
- **Evidence**: `pass1_trace.json` (`steps.showcase_drilldown`), `p1_02_showcase_drilldown.png`, `pass3_trace.json` (`steps.fresh_protocols`), `p3_04_protocol_atomicals.png`.
- **Impact**: Users clicking a featured homepage protocol chip land on an empty page, and direct protocol slugs are inconsistent.
- **Proposed Correction**: Ensure `/protocols/runes` renders static metadata and indexed summary even if the live activity batch fails, and align `/protocols/atomicals` slug routing with the `/api/v1/universe/protocols` registry.

### `QA-EXPLORER-20261226R3-D04` - `/data` (Data Studio & MCP Playground) Stays Permanently Stuck on `"Loading..."` With Zero Data API Requests
- **Timestamp**: `2026-12-26T13:22:25Z` (Pass 3)
- **Priority**: `P1`
- **Status**: `open` (extends prior `QA-EXPLORER-20261226-D01` with root-cause API trace)
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/data` (linked as `"Playground"` on `/agents` and `"Data Studio & MCP"` in footer)
- **Scenario**: Navigate to `/data` at `1440x900` and wait 5.5 seconds while logging all `/api/*` traffic.
- **Expected vs Actual**:
  - Expected: Datasets, query controls, and live stream tabs load cleanly.
  - Actual: Renders `"Data / Datasets / Live / Loading..."` indefinitely while issuing zero `/api/v1/data/*` requests (only `/api/v1/universe/protocols` succeeded; initialization appears gated on the 404 WebSocket or blocked data endpoint).
- **Steps to Reproduce**:
  1. Open `https://dev.explorer.bitcoinuniverse.io/agents` and click `Playground`, or visit `/data` directly.
  2. Inspect Network tab and main content after 5+ seconds.
- **Evidence**: `pass3_trace.json` (`steps.data_studio`), `p3_02_data_studio.png`.
- **Impact**: Developers and analysts clicking `"Playground"` from `/agents` or `"Data Studio & MCP"` from the footer hit a dead loading state.
- **Proposed Correction**: Decouple `/data` dataset catalog loading from WebSocket readiness, surface explicit error states if catalog calls fail, and add a loading timeout fallback.

### `QA-EXPLORER-20261226R3-D05` - PR #276 (`c735ac36`) Not Deployed to Dev; Mobile `390x844` Homepage Suffers Severe Layout Shift (`CLS = 0.3539`, 50 Shifts) and Slow Hydration (`13.5s`-`16.8s`)
- **Timestamp**: `2026-12-26T13:14:25Z` (Pass 1) & `2026-12-26T13:19:27Z` (Pass 2)
- **Priority**: `P2`
- **Status**: `open` (also confirms prior `QA-EXPLORER-20261226-D08` missing security headers still open)
- **Platform**: `homepage`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/`
- **Scenario**: Cold load `/` at `1440x900` and `390x844` with `PerformanceObserver` measuring `layout-shift` entries and inspect HTTP response headers.
- **Expected vs Actual**:
  - Expected: Recent PR #276 (`de7c9f28` / `7bb3666a`, merged `2026-12-26T09:49:38Z`) deployed to dev, keeping mobile `CLS < 0.1`, hydration fast, and standard security headers present.
  - Actual: Dev still serves `v3.3.1 a31ab6c` (`Last-Modified: Sat, 19 Dec 2026 19:21:53 GMT`). Mobile `390x844` recorded **`CLS = 0.3539` across 50 layout shifts** (above the `0.25` poor threshold) with `13.5s` hydration; desktop recorded `16.8s` hydration and `181` layout shifts (`CLS = 0.0489` after scroll). HSTS, CSP, X-Frame-Options, and X-Content-Type-Options headers remain `null`.
- **Steps to Reproduce**:
  1. Load `https://dev.explorer.bitcoinuniverse.io/` at `390x844` in a fresh browser profile with a `layout-shift` observer.
  2. Check footer build string, `Last-Modified` header, and security headers.
- **Evidence**: `pass1_trace.json` (`steps.home`, `steps.home_showcase`), `pass2_trace.json` (`steps.mobile_home`), `p1_01_home_desktop.png`, `p2_01_mobile_home.png`.
- **Impact**: Mobile visitors experience jarring jumps while reading or tapping above-the-fold links, and merged Dec 26 visual fixes cannot be verified on staging until deployed.
- **Proposed Correction**: Deploy PR #276 (`c735ac36`) to `dev.explorer.bitcoinuniverse.io`, re-measure mobile `CLS` below `0.1`, and add standard security headers at nginx.

### `QA-EXPLORER-20261226R3-D06` - Search Edge Cases: Zcash Shielded Address (`zs1...`) Fails Silently and Future Block Height (`99999999`) Leaves Infinite `"Updating... BLOCK"` Shell
- **Timestamp**: `2026-12-26T13:20:35Z` (Pass 2)
- **Priority**: `P2`
- **Status**: `open`
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/` search bar and `/block/99999999`
- **Scenario**: Search a valid Zcash Sapling shielded address (`zs1z7rejlpsa98s2rrrfkwmaxu53e4ue0ulcrw0h4x5g8jl04tak0d3mm47vdtahatqrlkngh9sly`) and a non-existent future block height (`99999999`) in the universal search bar and press Enter.
- **Expected vs Actual**:
  - Expected: Searching `zs1...` should explain that Zcash shielded addresses are private by design and have no public balance on-chain; searching `99999999` should display `"Block not found"` (or estimated future date).
  - Actual: Searching `zs1...` called `GET /api/address-prefix/zs1...` (200) and stayed silently on `/` with zero feedback. Searching `99999999` navigated to `/block/99999999` and rendered a permanently empty `"Updating...\nBLOCK\n\n\n"` shell.
- **Steps to Reproduce**:
  1. Type `zs1z7rejlpsa98s2rrrfkwmaxu53e4ue0ulcrw0h4x5g8jl04tak0d3mm47vdtahatqrlkngh9sly` into `Search the chain` and press Enter.
  2. Type `99999999` into `Search the chain` and press Enter.
- **Evidence**: `pass2_trace.json` (`steps.search_edge_cases`).
- **Impact**: Zcash users think search is broken when pasting shielded addresses, and mistyped block heights strand users on an infinite loading shell.
- **Proposed Correction**: Add client-side detection for Zcash `zs1...` and `u1...` addresses with clear privacy feedback, and validate block heights against the current tip height so non-existent heights show a clear `"Block not mined yet"` / `"Not found"` card.

### `QA-EXPLORER-20261226R3-D07` - Block Detail Transaction List Empty Below Pagination + Re-Verified Prior Open Platform Defects (WS 404, Fiat Prices `-1`, Dev Agent Host Hardcoding, `/api/v1/data/openapi.json` 404)
- **Timestamp**: `2026-12-26T13:15:05Z` (Pass 1) & `2026-12-26T13:22:15Z` (Pass 3)
- **Priority**: `P2`
- **Status**: `open` (consolidates re-verified prior Dec 26 defects `D01`, `EXP-WEB-20261226-04`, `07`, `08`)
- **Platform**: `homepage`, `web`
- **Location**: `/block/0000000000000000000096d60f721a35725613ef0c16fe944d11a93e41caf446`, `wss://dev.explorer.bitcoinuniverse.io/api/v1/ws`, `/tools/calculator`, `/agents`, `/api/v1/data/openapi.json`
- **Scenario**: Open live Block `#981687` from Foundry USA pool page, open `/tools/calculator`, and inspect `/agents` discovery links on dev.
- **Expected vs Actual**:
  - Block `#981687` displayed `"3,524 transactions"` and pagination `1 2 3 4 5` with zero rendered transaction rows after 4s (`GET /api/block/.../txs/0` returned 200 in Pass 2, yet Pass 1 desktop rendered no rows).
  - `wss://dev.explorer.bitcoinuniverse.io/api/v1/ws` still returns `404` across all routes (23 console errors in Pass 1, 22 in Pass 2, 19 in Pass 3), triggering repeated `/api/v1/init-data` and `/api/v1/chains/*` polling and leaving homepage fees on `"Fee estimates unavailable. Retry"`.
  - `#calculator-fiat` remains disabled (`"Fiat prices are not available right now."`).
  - `/agents`, `/AGENTS.md`, `/llms.txt`, and `/openapi.json` on dev still hardcode `https://explorer.bitcoinuniverse.io/...`, and `GET /api/v1/data/openapi.json` returns an Express HTML `404` (`Cannot GET /api/v1/data/openapi.json`).
- **Steps to Reproduce**: Open `/block/0000000000000000000096d60f721a35725613ef0c16fe944d11a93e41caf446`, `/tools/calculator`, `/agents`, and fetch `/api/v1/data/openapi.json`.
- **Evidence**: `pass1_trace.json` (`console_errors`, `api_statuses`, `poolDetail.clickedBlock`), `pass3_trace.json` (`steps.agents_and_mcp`, `steps.calculator_and_prefs`), `p3_01_agents_desktop.png`, `p3_03_calculator.png`.
- **Impact**: Degrades core block exploration, real-time fee estimates, fiat conversions, and staging agent discovery.
- **Proposed Correction**: Fix WebSocket upgrade routing on dev, restore the fiat price oracle, render block tx rows reliably as soon as `/txs/0` resolves, and derive dev agent discovery URLs from request origin.

### `QA-EXPLORER-20261226R3-D08` - Footer `"Preferences"` Trigger Is Not an Accessible Button or Link and Leaves `#amount-select` Hidden
- **Timestamp**: `2026-12-26T13:17:20Z` (Pass 1) & `2026-12-26T13:22:38Z` (Pass 3)
- **Priority**: `P3`
- **Status**: `open`
- **Platform**: `web`
- **Location**: `https://dev.explorer.bitcoinuniverse.io/` global `<footer>` (`Preferences` / `<select id="amount-select">`)
- **Scenario**: Attempt to open `Preferences` in the footer to toggle display units (`BTC` vs `sats`) and verify reload persistence.
- **Expected vs Actual**:
  - Expected: `"Preferences"` in the footer is a keyboard-accessible `<button>` or `<a>` that visibly reveals `#amount-select` and language controls.
  - Actual: Footer text displays `"Preferences"` and `<select id="amount-select">` exists in the DOM, but neither `footer button` nor `footer a` matches `Preferences`, and `#amount-select` remains hidden (`element is not visible`), preventing standard keyboard/assistive-tech and user interaction.
- **Steps to Reproduce**:
  1. Scroll to the footer on `https://dev.explorer.bitcoinuniverse.io/`.
  2. Query `footer button, footer a` for `Preferences` and check visibility of `#amount-select`.
- **Evidence**: `pass1_trace.json` (`fatal_error` showing `#amount-select` resolved in DOM but `element is not visible`), `pass2_trace.json` (`steps.preferences.found: false`), `pass3_trace.json` (`steps.calculator_and_prefs.prefNav.found: false`).
- **Impact**: Users (especially keyboard and screen-reader users) cannot reliably reach unit and language preferences from the footer.
- **Proposed Correction**: Use a semantic `<button type="button" aria-expanded="...">` (or dedicated `/settings` link) for `Preferences` so `#amount-select` and language selectors open reliably and pass keyboard accessibility checks.

---

## 6. Core Product Opportunities (Post-Fix Value Discovery, Ranked)

Every opportunity below addresses a recurring real-world burden that **would remain even after every functional defect above is fixed**. Observed facts are strictly separated from hypotheses.

### Rank 1: `QA-EXPLORER-20261226R3-O01` - Live-Chain Context Linking & Shareable Pre-Spend Verification Inside `/tools/workbench`
- **Timestamp**: `2026-12-26T13:25:00Z` | **Priority**: `P1` | **Status**: `proposed` | **Platform**: `web` | **Location**: `/tools/workbench`, `/tx/:txid`, `/address/:addr` | **Evidence Strength**: `strong`
- **Person & Triggering Event**: A Bitcoin developer, custody engineer, or security auditor inspecting a live mainnet Taproot (`bc1p...`), multisig, or timelock transaction (or investigating why a spend failed) who wants to verify its script execution, prevout match, or Taproot leaf commitment.
- **Successful Starting Point (Observed)**: Explorer already ships a 7-tab Bitcoin Core-backed Workbench (`/tools/workbench`: `Script`, `Descriptor`, `PSBT`, `Input check`, `Stack trace`, `Miniscript`, `Taproot tree`) alongside live block/tx/address inspection (`Block #981687`, `Foundry USA` payout addresses including `bc1p8k4v...`) and 28 metaprotocol definitions.
- **Remaining Burden (Even After All 403/WS Bugs Are Fixed)**: `/tools/workbench` is an isolated hex-paste island. On `Input check`, the UI explicitly warns `"Runs one input against its previous output. It does not sign, broadcast, or establish present spendability"`, and users must manually supply raw transaction hex, prevout script hex, and stack items. There is no `"Open in Workbench"` button on any `/tx/:txid` or `/address/:addr` page, no `txid:vout` auto-loader, and no URL permalink to share an inspection with a teammate (reloading `/tools/workbench` reset to an empty `Script` tab in Pass 1).
- **Frequency & Stakes**: Occurs weekly to daily for wallet/protocol engineers and treasury ops during signing reviews, incident triage, and Taproot/Miniscript audits; manual hex-slicing mistakes lead to wrong script diagnosis or accidentally spending an encumbered UTXO.
- **Best Real Workaround**: Run local `bitcoin-cli getrawtransaction` + `btcdeb`, cross-check `mempool.space` for live spendability, and check `Ordiscan`/`UniSat` for Rune/Ordinal attachment before pasting snippets into GitHub or Slack.
- **Observed Evidence (vs Hypothesis)**:
  - *Observed*: Pass 1 & Pass 2 confirmed all 7 Workbench tabs require manual hex/descriptor/PSBT paste, `Input check` explicitly lacks spendability context, reload drops active tab/state (`wbAfterReload` reset to empty `Script` tab), and `/tx` / `/block` pages offer no direct link into Workbench.
  - *Hypothesis*: Developers inspecting live transactions on Explorer will run 3x more Workbench verifications if they can enter from a live `txid` / `txid:vout` in 1 click and share reproducible links.
- **New Capability & Day-One Useful Result**: Add (1) `"Inspect in Workbench"` deep-links on every `/tx/:txid` input/output and `/address/:addr` script header, (2) direct `txid` / `txid:vout` lookup inside Workbench that automatically loads the raw tx, parent `prevout` script/amount, live UTXO unspent/spent status (with block height), and any tracked metaprotocol attachment, and (3) opt-in `"Copy shareable link"` permalinks for public chain inspections.
- **Hidden Clue**: Foundry USA's own pool payout list from `GET /api/v1/mining/pool/foundryusa` already mixes legacy (`12KK...`), SegWit (`bc1q...`), and Taproot (`bc1p8k4v...`) addresses, yet Explorer forces users to leave the pool/tx view and manually assemble hex to inspect those scripts.
- **Possible False Alarm (Counterexample) & Safe Recovery / Permission Boundary**:
  - *Counterexample*: A developer inspecting an **unpublished draft PSBT, private cold-storage descriptor, or pre-broadcast recovery script** MUST NOT have their draft hex sent to chain-lookup endpoints automatically or written into the URL bar/browser history!
  - *Safe boundary*: Keep default mode strictly manual with zero automatic URL serialization; trigger chain fetches only when the user pastes a public `txid` or explicitly clicks `"Load from chain"`; generate shareable URLs only on explicit `"Copy shareable link"` click with a warning if unpublished hex/xpubs are present; never request private keys or signing. User verifies every loaded prevout by clicking the linked parent `txid:vout` and block height.
- **Repeat Use & Tell-a-Friend Benefit**: Reused every time a developer reviews a PSBT, Taproot spend, or incident ticket; sending a colleague one verified Universe Workbench permalink instead of a 4KB raw-hex paste immediately shows why Explorer beats passive explorers.
- **Strongest Alternative, Gap, Measurable Target, and Predicted Threat**:
  - *Strongest alternative & gap*: `Mempool.space` has zero Script/Miniscript/PSBT/Taproot Workbench; `btcdeb` / `bitcoin-cli` require local node setup and lack live multi-protocol UTXO awareness.
  - *Measurable target to beat*: From any live mainnet tx to verified prevout + script + live spendability verdict in **< 5 seconds (1 click)** instead of 3-8 minutes of CLI hex assembly.
  - *Predicted threat*: Web-based Miniscript/Simplicity debuggers and wallet-bundled PSBT simulators adding direct Esplora `txid` loaders (dated signal: 2025-2026 Bitcoin Core TRUC v3 / Taproot Miniscript / Cluster Mempool adoption cited on `bitcoinops.org`, accessed `2026-12-26`).
- **Competing Explanation, Validation Experiment, Outcome Measure, and Reason to Reject**:
  - *Competing explanation*: Most Explorer visitors are retail balance checkers who never open Script tools, and serious Bitcoin Core engineers prefer local CLI scripts regardless of web convenience.
  - *Validation experiment*: After fixing `D01` (`403` POST block), ship `"Inspect in Workbench"` links on `/tx/:txid` and `txid:vout` auto-load in `Input check` / `Script` for 14 days.
  - *Outcome measure*: Percentage of `/tx/:txid` technical-details viewers clicking into Workbench, and 7-day repeat Workbench session rate.
  - *Reason to reject*: Reject further investment if `< 1.5%` of Technical Details / Workbench visitors use `txid` auto-load or `< 10%` of Workbench users return within 14 days once backend `POST` endpoints are healthy.

---

### Rank 2: `QA-EXPLORER-20261226R3-O02` - Proof-Stamped Live MCP Sandbox & Per-Source Freshness Envelopes Inside `/agents`
- **Timestamp**: `2026-12-26T13:25:00Z` | **Priority**: `P1` | **Status**: `proposed` | **Platform**: `web` | **Location**: `/agents`, `/api/v1/data/mcp/rpc`, `/data` | **Evidence Strength**: `strong`
- **Person & Triggering Event**: An AI engineer or ops lead wiring `Claude`, `Claude Desktop`, `Cursor`, or an autonomous treasury/alert agent into Universe Explorer's MCP server to check Bitcoin, Dogecoin, Zcash, or metaprotocol state before taking a downstream action.
- **Successful Starting Point (Observed)**: Explorer already serves rich machine-readable discovery artifacts (`/AGENTS.md` 6KB, `/llms.txt` 3.2KB, `/openapi.json` 10.8KB OpenAPI 3.1.0) and a dedicated `/agents` onboarding page with connector instructions (`Claude`, `Claude Desktop`, `Cursor`, `curl`) and `"Try it now"` / `"List tools"` triggers.
- **Remaining Burden (Even After All 403/WS Bugs Are Fixed)**: Two gaps remain once `POST /api/v1/data/mcp/rpc` returns 200: (1) developers have no interactive in-page tool runner on `/agents` showing exact tool schemas, live latency, and copyable verified JSON-RPC examples without switching into `/data` or debugging blind inside Claude/Cursor logs; and (2) protocol indexers advance at different heights (observed live in Pass 3: `Rare Sats` was at block `981,687` while `ChainBloom` was 5 blocks behind at `981,682`, and only `11/28` protocols are live). Without a standardized `proof` freshness block (`node_tip_height`, `indexer_height`, `lag_blocks`, `status`) on every MCP response, an autonomous AI agent can mistake a 5-block indexer lag or paused protocol for a `"0 balance"` or `"unconfirmed"` state and make costly mistakes.
- **Frequency & Stakes**: Fires on every autonomous agent query (hundreds to thousands of calls/day once connected); one hallucinated `"balance = 0"` or `"unconfirmed"` decision can halt payouts or trigger duplicate transactions.
- **Best Real Workaround**: Developers write custom wrapper scripts that separately poll `/system-status` or chain tips before trusting an explorer API, or pay for `Ordiscan` (`x402` / \$59-\$199/mo) and `UniSat` separately and hardcode manual retry sleeps.
- **Observed Evidence (vs Hypothesis)**:
  - *Observed*: Pass 3 directly measured live protocol height skew (`Rare Sats` at `981,687` vs `ChainBloom` at `981,682`, a 5-block lag at the exact same minute), verified `/AGENTS.md`, `/llms.txt`, and `/openapi.json` are served live, and saw `/agents` `"Playground"` redirect to a stalled `/data` view.
  - *Hypothesis*: Making `/agents` a live single-click MCP sandbox and stamping every MCP tool response with deterministic per-source `proof` freshness metadata will increase active MCP connector adoption and eliminate stale-data agent errors.
- **New Capability & Day-One Useful Result**: Embed an interactive read-only **Live MCP Tool Runner** directly on `/agents` (select tool -> run -> inspect exact JSON-RPC request, response, latency, and copyable `curl`/Claude snippet) and attach a compact `proof` envelope (`chain`, `node_tip_height`, `source_height`, `lag_blocks`, `freshness: "synced" | "lagging" | "paused"`) to every MCP tool output.
- **Hidden Clue**: Explorer's own `/protocols/rare-sats` (`981,687`) and `/protocols/chainbloom` (`981,682`) already track exact indexed block heights per protocol, so the backend already possesses the exact data needed to stamp `lag_blocks` deterministically!
- **Possible False Alarm (Counterexample) & Safe Recovery / Permission Boundary**:
  - *Counterexample*: When an AI agent queries base Bitcoin tip block `981,687` (`lag_blocks: 0`), marking the response `"lagging"` just because an unrelated metaprotocol (`ChainBloom`) is 5 blocks behind would cause unnecessary agent aborts!
  - *Safe boundary*: Scope the `proof` envelope strictly to the data source(s) actually touched by that tool call; keep `/agents` sandbox 100% read-only (zero user keys, zero write actions); let agents inspect exact `lag_blocks` to enforce their own tolerance threshold.
- **Repeat Use & Tell-a-Friend Benefit**: Developers return to `/agents` whenever adding a new agent prompt or debugging a tool schema; `"it tells my Claude agent when an indexer is lagging instead of returning fake zeros"` is an immediately shareable engineering advantage.
- **Strongest Alternative, Gap, Measurable Target, and Predicted Threat**:
  - *Strongest alternative & gap*: `Ordiscan MCP` (`ordiscan.com/docs/api`, with `x402` USDC) and `UniSat AI Kit` (`docs.unisat.io`, MCP + CLI) cover Bitcoin metaprotocols only, require paid keys/USDC at scale, lack Dogecoin/Zcash + Bitcoin Core script tools, and do not standardize per-source proof-lag envelopes.
  - *Measurable target to beat*: Go from landing on `/agents` to running and copying a verified live MCP tool call in **< 15 seconds**, with **0%** silent stale-zero responses when a queried indexer lags by > 2 blocks.
  - *Predicted threat*: `Ordiscan MCP` (`x402`) and `UniSat AI Kit` becoming the default Bitcoin MCP listings in Claude Connectors and Cursor MCP directories (dated signal: 2025-2026 Ordiscan MCP/`x402` and UniSat AI Kit MCP launches, accessed `2026-12-26`).
- **Competing Explanation, Validation Experiment, Outcome Measure, and Reason to Reject**:
  - *Competing explanation*: Most AI agent users copy the MCP URL straight into Claude/Cursor without using a web sandbox and ignore extra metadata fields in JSON responses.
  - *Validation experiment*: After fixing `D01` (`POST /api/v1/data/mcp/rpc` 403), ship the inline tool runner on `/agents` and `proof` metadata envelope for 14 days.
  - *Outcome measure*: Share of `/agents` visitors executing >= 1 sandbox tool call AND 14-day retention of distinct MCP clients making > 10 tool calls.
  - *Reason to reject*: Reject expanded Data Studio sandbox features if `< 5%` of `/agents` visitors run a sandbox call or if MCP client retention shows no lift vs baseline once `403` is resolved.

---

### Rank 3: `QA-EXPLORER-20261226R3-O03` - Client-Side Zcash Shielded Address Inspector & Opt-In Local Viewing-Key Tx Verifier
- **Timestamp**: `2026-12-26T13:25:00Z` | **Priority**: `P2` | **Status**: `proposed` | **Platform**: `web` | **Location**: Universal Search Bar and `/zcash` | **Evidence Strength**: `moderate`
- **Person & Triggering Event**: A Zcash recipient, donor, or merchant who pastes a Sapling (`zs1...`) or Unified (`u1...`) address into Universe Explorer to verify whether a payment arrived or confirm address validity before sending funds.
- **Successful Starting Point (Observed)**: Explorer already operates a live first-party Zcash dashboard (`/zcash`, block `3,715,666+`), supports cross-chain transparent `t1...` search auto-detection, and explicitly promotes offline privacy tooling in its PWA banner (`"Installed, the transaction and privacy tools keep working without a network"`).
- **Remaining Burden (Even After Search Defect `D06` Is Fixed)**: Showing a static `"Shielded addresses cannot be looked up"` notice stops the silent failure, yet still leaves the Zcash user unable to verify a `u1...` Unified Address's embedded receivers (e.g., whether it contains Orchard, Sapling, and/or transparent `t1...` receivers) or prove a single shielded payment without syncing a full mobile/desktop Zcash wallet (`Zashi` / `Ywallet`) for several minutes.
- **Frequency & Stakes**: Occurs on every shielded Zcash invoice verification, donation audit, or address check; users who mistakenly think a shielded payment `"failed"` because the explorer shows nothing often resend funds or open support disputes.
- **Best Real Workaround**: Open a full Zcash wallet (`Zashi` / `Ywallet`), wait for compact-block sync, locate the tx, and send a manual screenshot of the decrypted memo/amount.
- **Observed Evidence (vs Hypothesis)**:
  - *Observed*: Pass 2 confirmed pasting a valid Sapling address `zs1z7rejlpsa98s2rrrfkwmaxu53e4ue0ulcrw0h4x5g8jl04tak0d3mm47vdtahatqrlkngh9sly` hit `GET /api/address-prefix/zs1...` and failed silently on `/`; Pass 1-3 also confirmed Explorer's PWA explicitly promises local, offline-capable privacy tools.
  - *Hypothesis*: Turning `zs1...` and `u1...` lookups into instant client-side address inspection (plus strictly opt-in local WASM viewing-key decryption for a single `txid`) converts a dead end into a unique Zcash capability no mainstream web explorer offers.
- **New Capability & Day-One Useful Result**: On any `zs1...` or `u1...` search: (1) instantaneously validate checksum and decode receiver types 100% client-side (linking any transparent `t1...` receiver inside a `u1...` Unified Address while clearly explaining shielded privacy), and (2) provide a strictly **opt-in local WASM tab** (`"Decrypt one transaction locally in this browser"`) that accepts a `txid` + viewing key solely in browser memory to verify amount/memo without transmitting the key over the network.
- **Hidden Clue**: Universe Explorer's own PWA message already highlights local privacy tools working without a network; client-side Zcash viewing-key verification is the exact high-trust use case that fulfills that promise.
- **Possible False Alarm (Counterexample) & Safe Recovery / Permission Boundary**:
  - *Counterexample*: Most visitors pasting a `zs1...` address simply want to check if an address is valid or why no public balance appears; immediately asking them for a viewing key would feel intrusive and resemble a phishing site!
  - *Safe boundary*: Default view NEVER asks for any key  -  it shows only offline format/receiver validation and a plain privacy explanation (`"Private by design - balances are not public on-chain"`). The viewing-key verifier lives behind an explicit opt-in toggle, executes purely in client-side WASM with zero network upload of the key, actively rejects seed phrases or spending keys (`secret-extended-key...`), and clears memory immediately on close/navigation. User verifies network isolation via DevTools or offline PWA mode.
- **Repeat Use & Tell-a-Friend Benefit**: Used whenever validating a `u1...` / `zs1...` address or proving a shielded Zcash invoice without installing a wallet; Zcash community members readily share a zero-tracking, self-hosted verifier that never uploads viewing keys.
- **Strongest Alternative, Gap, Measurable Target, and Predicted Threat**:
  - *Strongest alternative & gap*: `Blockchair` and legacy Zcash explorers show opaque shielded pool totals only and offer zero Unified Address receiver decoding or local WASM tx decryption; native wallets require syncing compact blocks.
  - *Measurable target to beat*: Offline `zs1...`/`u1...` address validation and receiver breakdown in **< 1 second**, and single-tx local viewing-key verification in **< 5 seconds** with **0 bytes** of key material transmitted over the network.
  - *Predicted threat*: Native Zcash wallets (`Zashi` / ECC ZIP-321 payment request tooling) embedding portable zero-knowledge payment proofs directly inside wallet apps (dated signal: Zcash NU6/NU8 network upgrade rollout observed on `/zcash` at block `3,716,502+`, accessed `2026-12-26`).
- **Competing Explanation, Validation Experiment, Outcome Measure, and Reason to Reject**:
  - *Competing explanation*: Zcash traffic on Universe Explorer may be too small relative to Bitcoin to justify maintaining a client-side WASM decryptor, and privacy-conscious Zcash users may distrust entering a viewing key in any browser tab regardless of WASM guarantees.
  - *Validation experiment*: Ship Phase 1 (purely client-side `zs1...`/`u1...` address validation and receiver decomposition + an `"Would you use local browser viewing-key tx verification?"` opt-in intent check) for 14 days before building the WASM decryptor.
  - *Outcome measure*: Volume of `zs1...`/`u1...` searches and opt-in interest rate on the local decryption tab.
  - *Reason to reject*: Reject building the WASM viewing-key decryptor if Zcash shielded searches are `< 20/week` or if `< 5%` of shielded-address searchers express opt-in intent for local tx decryption.

---

## 7. Access Gaps and Untested Areas (Reported Honestly)

- **Access Gaps**:
  - No authenticated `/admin` credentials exist for Universe Explorer dev in scope for this public-surface audit; `/admin` routes were not tested.
  - No dedicated Universe Explorer Chrome extension or native iOS/Android apps exist (`not_applicable` per Universe `AGENTS.md`).
- **Untested Areas (Due to Active 5-Minute Caps or Blocking Defects)**:
  - **End-to-end Workbench successful execution** (`Script`, `Descriptor`, `PSBT`, `Input check`, `Stack trace`, `Miniscript`, `Taproot tree` valid output accuracy) could not be verified because `D01` (`HTTP 403` on all `POST /api/*`) blocked every submission.
  - **Live MCP tool execution (`tools/list` and `tools/call`)** could not be verified because `POST /api/v1/data/mcp/rpc` returned `HTTP 403` (`D01`).
  - **Live Taproot `bc1p...` address `Coins held` UI drilldown**: In Pass 3, querying `/api/block/<tipHash>/txs/0` returned zero `v1_p2tr` outputs in the first page of 25 transactions of Block `#981687`, so Taproot `Coins held` UI verification remains untested (note: Foundry USA's Taproot address `bc1p8k4v4xuz55dv49svzjg43qjxq2whur7ync9tm0xgl5t4wjl9ca9snxgmlt` was discovered in `GET /api/v1/mining/pool/foundryusa` and is ready for the next pass).
  - **Footer Preferences unit/language persistence across reload** could not be verified because `#amount-select` stayed hidden (`D08`).
  - **PR #276 (`c735ac36`) regression verification** (`de7c9f28` late-loading tokens/collections CLS fix, `7bb3666a` DOGE/ZEC placeholder line, `3202db2e` silent-node proof retry) awaits deployment of `c735ac36` to `dev.explorer.bitcoinuniverse.io`.
