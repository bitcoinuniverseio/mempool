# Universe Explorer: autonomous AI-first product evolution, integrations, and web/Chrome UX

## Task record

- Product: https://explorer.bitcoinuniverse.io
- Primary repository: https://github.com/bitcoinuniverseio/mempool
- Branch for task ownership: \`develop\`
- Prepared: 2026-12-06 (Asia/Bangkok)
- State: PENDING. This is an implementation specification, not a claim that any application changes have been made, deployed, or verified.
- Required delivery order: (1) substantially evolve the core Explorer product; (2) expand useful external integrations and agent access; (3) modernize the Homepage/LandingPage, Web App, and the existing native Chrome Extension experience.
- Product promise: a fast, accurate, first-party, multi-chain explorer that helps people understand what is happening on Bitcoin, Dogecoin, and Zcash, inspect transactions and protocol assets, understand evidence and coverage, and use the data safely through people-facing and agent-facing interfaces.
- Platforms: public Homepage/LandingPage, responsive Web App (including mobile Safari), and the existing Chrome Extension if a supported Explorer extension is confirmed. Do not create a native iOS app. The eight EXP-IOS records below describe mobile web/Safari issues, not authorization to build an iOS application.
- This task owns Explorer-specific product evolution and the three supplied Explorer QA trackers. Coordinate overlapping changes with existing owning tasks and repositories; do not duplicate their work.

## 1. Mandatory instructions and task lifecycle

Read and follow these current organization instructions before implementation:

- https://github.com/bitcoinuniverseio/prompts/blob/main/AGENTS.md
- https://github.com/bitcoinuniverseio/prompts/blob/main/CLAUDE.md (Claude harness only)
- https://github.com/bitcoinuniverseio/prompts/blob/main/GOOGLE.md (Google Antigravity/Gemini harness only)
- https://github.com/bitcoinuniverseio/mempool/blob/develop/AGENTS.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/README.md

Before changing code, refresh remote refs, branch protections, pending/active/completed tasks, PRs, handoffs, worktree ownership, local changes, CI state, deployment state, and all relevant Shared Drive trackers. Read the latest dated handoff for every overlapping task. Preserve concurrent work and avoid claiming files or services owned by another agent.

Use this task lifecycle without exception:

- Claim by moving this exact file from \`prompts/tasks/pending/\` to \`prompts/tasks/active/\` before implementation.
- Keep it active only while actively progressing.
- If blocked or pausing, append a dated, evidence-rich Execution Handoff and move it back to pending.
- Move to completed only after every acceptance criterion is implemented, tested, deployed where authorized, independently verified, and recorded.
- Commit and push all task state changes. Verify the resulting GitHub paths and status.
- Never mark incomplete work complete or clear an unverified QA item.

## 2. Preliminary review and evidence baseline

### 2.1 Correct repository and product identity

The live product identifies itself as Universe Explorer:

- https://explorer.bitcoinuniverse.io
- https://github.com/bitcoinuniverseio/mempool

The repository README describes a block and mempool explorer for Bitcoin, Dogecoin, and Zcash, including the asset protocols carried on those chains. It explicitly states that the product is not a wallet, marketplace, trading/valuation tool, or general-purpose Esplora host. It holds no keys or accounts. Preserve these boundaries unless an approved product decision explicitly changes them.

The README documents a three-process architecture behind one HTTPS origin:

1. Angular frontend in \`frontend/\`.
2. Explorer backend in \`backend/\`.
3. First-party protocol overlay in the separate \`bitcoinuniverseio/backend-apis\` repository.
4. \`scripts/universe/gateway.mjs\` is the public entry point and routes API prefixes to the correct backend.

The browser must never receive indexer origins, bearer credentials, node credentials, or direct private-service access. Preserve the gateway as the single public entry point.

### 2.2 Existing product strengths that must be preserved

- Exact asset flows with provenance and evidence.
- First-class outpoint pages.
- Explicit distinctions between proven, partly proven, outside coverage, pending, and unavailable.
- Freshness/status rails that identify chain tip, lag, observation time, and pending coverage.
- Exact decimal-string arithmetic; do not introduce floating-point amount conversions.
- Live protocol activity with an explicit denominator.
- Local-only search classification where possible; first-party backend for server-assisted search.
- Local browser storage for saved pages/history, without accounts or tracking.
- First-party blockchain data from Universe-owned nodes, indexes, databases, and protocol authorities.
- Bitcoin fee rate in sat/vB, Dogecoin fee per kilobyte, and Zcash ZIP-317 logical-action fees.
- Transparent-only Zcash display. Never infer shielded senders, recipients, or amounts.
- Explicit unsupported states rather than fabricated zeros or false readiness.

### 2.3 Architecture and repository references

Read these before implementation and update the relevant docs when architecture changes:

- https://github.com/bitcoinuniverseio/mempool/blob/develop/README.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/UPSTREAM.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/README.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/product/DESIGN-SYSTEM.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/data/ASSET-EVIDENCE.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/api/HTTP-API.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/INSTALL.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/CONFIGURATION.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/DEPLOYMENT.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/RELEASING.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/UPSTREAM-SYNC.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/security/THREAT-MODEL.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/legal/AGPL-COMPLIANCE.md

Inspect the current production source revision and live deployment identity independently. Do not assume a Git branch, tag, build, API response, or local test fixture represents production.

### 2.4 Prior task and transcript history

A domain-matched Google Antigravity conversation was found and its complete indexed visible-text transcript was reviewed:

- Title: \`explorer.bitcoinuniverse.io\`
- Conversation ID: \`e8d63167-3f20-4cad-8867-cd7007883aac\`
- Indexed steps: 0–140 (143-step conversation record).
- Last modified at the inspected snapshot: 2026-12-05 16:48:14 UTC.
- Its main outcome was a blocked attempt to execute a task whose specification URL did not exist: https://github.com/bitcoinuniverseio/mempool/blob/task/2026-12-05-explorer-product-evolution/prompts/tasks/pending/2026-12-05-explorer-bitcoinuniverse-io-product-evolution.md (HTTP 404; missing branch/ref).
- The prior agent checked the \`mempool\` branch/task directories, related GitHub locations, local workspaces, authorized Universe hosts, and the Shared Drive. It found the Explorer Shared Drive folder and its three surface trackers. It did not implement or deploy product changes.
- This file replaces the missing specification in the repository's actual \`develop\` pending folder. Do not recreate the missing task branch or repeat the failed URL checks as if they were unresolved prerequisites.
- No domain-matched Claude Desktop/code-mode transcript was positively identified in the available metadata during preparation. Search the approved Claude session/project records again at execution start; if no matching transcript exists, record the exact search locations and proceed using this task and the Antigravity record. Do not invent a Claude transcript or interrupt another active chat to obtain one.

### 2.5 Existing task and overlap control

At preparation, the \`mempool/develop\` task directories had README-only task state; this new task is the first Explorer product evolution spec in that repository's pending folder. Recheck before claiming.

The \`bitcoinuniverseio/core\` repository is a separate product/repository and must not be mistaken for Explorer's source repository. Its active/pending portfolio, Bitmap recovery, and social-card tasks do not transfer ownership of this app's code. Coordinate shared ecosystem dependencies through their actual owning repos and tasks.

Check current state and owners in:

- https://github.com/bitcoinuniverseio/mempool/tree/develop/prompts/tasks/pending
- https://github.com/bitcoinuniverseio/mempool/tree/develop/prompts/tasks/active
- https://github.com/bitcoinuniverseio/mempool/tree/develop/prompts/tasks/completed
- https://github.com/bitcoinuniverseio/backend-apis
- https://github.com/bitcoinuniverseio/core
- https://github.com/bitcoinuniverseio/wallet
- https://github.com/bitcoinuniverseio/index-opinscriptions
- https://github.com/bitcoinuniverseio/index-runes
- https://github.com/bitcoinuniverseio/index-zcash-metaprotocols
- https://github.com/bitcoinuniverseio/ord-dogecoin

Do not duplicate backend-apis protocol authorities, Core wallet/marketplace functionality, or wallet extension features. Any cross-repository work needs a scoped handoff/PR in the owning repo and verified contract compatibility.

## 3. Shared Drive QA: required source of truth

Application folder:

https://drive.google.com/drive/folders/1BUs3E2kE69kx9CWuqZNkZRih_NNf7jaN

Apps root:

https://drive.google.com/drive/folders/16cfZVhOCuSdzTX1ZfEYywCp_xotw_LRu

Read the complete current content of all three files at execution start and again before closing the task:

- Homepage/LandingPage: https://docs.google.com/document/d/1q97QsEDoEhqQ75HxpVPHaxfmilGpFnGT/edit
- Web App: https://docs.google.com/document/d/1CZLCv60yaYKuhYs7SOOhpk8bKM9WIlYA/edit
- Chrome Extension: https://docs.google.com/document/d/1r2heGmshHzIUAdK49TIeBUT2qHYyq2mw/edit

Preparation snapshot (2026-12-06):

- Homepage/LandingPage tracker contains 18 open records: EXP-HP-001 through EXP-HP-018.
- Web App tracker contains 50 open records: EXP-WEB-001 through EXP-WEB-050, plus 8 records labeled EXP-IOS-001 through EXP-IOS-008. Those eight records are mobile Safari/responsive-web defects and capability gaps, not a native iOS app backlog.
- Chrome Extension tracker contains only the empty \`## Open bugs\` template (147 bytes), with no issue records. This is missing QA evidence, not proof that the extension is bug-free.
- The trackers were modified on 2026-12-05. Re-read the latest versions and retain any new items.

Preserve every existing issue ID, original discovery date/time, last-observed date, priority, environment, reproduction steps, expected/actual behavior, evidence paths, occurrence count, and historical re-verification notes. Do not rewrite history or replace the original records with summaries.

For each issue, record current disposition with a dated append-only update: OPEN, IN PROGRESS, FIXED IN SOURCE, DEPLOYED, VERIFIED, or BLOCKED. Only move an item to the completed section after production verification for the affected surface. Retain its original discovery metadata and add completion date, deployed release/commit, exact verification steps, viewport/device, and evidence links. If a fix is partial, deployed only to staging, or cannot be reproduced, keep the original item open with the evidence and explanation.

## 4. Prioritized product mission

Work in verified batches. Reproduce current behavior before changing it. Prioritize user-impacting data correctness, dead/broken primary flows, service availability, and trust before visual polish. Use this order unless live evidence changes severity:

### P0: trust, correctness, and critical broken workflows

1. Restore reliable multi-chain reads and truthful readiness/coverage. A status indicator must never say Synced/Ready when history or key services are degraded, nor remain indefinitely unknown when authoritative data is available.
2. Fix address, block, transaction, outpoint, and protocol detail routes that return 5xx, blank pages, or infinite loading. Ensure the UI distinguishes unsupported coverage from transient outage and real empty data.
3. Resolve chain switching and universal search so valid Bitcoin, Dogecoin, and Zcash identifiers route correctly, invalid input gives useful feedback, and one chain's polling does not leak into another.
4. Fix broken primary transaction/asset evidence, confirmed-history, protocol, and mining data surfaces. Eliminate stale data presented as current, duplicate API requests, and unbounded spinners.
5. Stabilize live updates. WebSocket failure must degrade gracefully to bounded first-party HTTP polling or a clear recoverable offline state without collapsing the whole dashboard.
6. Ensure every action is honest. No button may simulate success, swallow errors, or imply unsupported chain/protocol capabilities.

### P1: core product utility and agent-native differentiation

1. Make the homepage immediately useful: clear live chain status, fee estimates, arriving transactions, meaningful protocol activity, blocks, and clear routes into deeper analysis. Hydrate summary panels from server-side rolling windows, not tiny client-only samples.
2. Add an AI-native universal search/Ask Explorer experience that interprets user intent locally/deterministically first, resolves entity types and chain, and can hand structured context to an external authorized assistant/agent. Do not add in-app LLM inference: current Universe policy has no in-app inference. Avoid Open Group inference pools, credentials, billing, or infrastructure.
3. Add plain-English transaction/address/asset explanations grounded in actual first-party evidence. Every statement must cite the exact source, height/checkpoint, timestamp, completeness, and limitations. Deterministic templates/rules are preferred; external agents may consume structured tools where useful.
4. Publish agent discovery: \`/AGENTS.md\`, \`/llms.txt\`, \`/agents\`, \`/openapi.json\`, working API docs, and read-only MCP tools where supported. Fix the \`/api/docs\` alias. Agent guides must expose only supported public read operations, rate limits, schema versions, freshness, pagination, errors, and chain/protocol capability boundaries.
5. Improve Data Studio into a usable visual and interactive read-only data workspace. Provide searchable datasets, parameter builders, readable results, copyable requests, and an MCP playground with Copy/Run where safe. Never expose write operations or privileged credentials.
6. Improve saved pages/bookmarks, protocol filters, pulse controls, historical backfill, chart timeframe controls, portfolio-like local collections, and export workflows only where they fit Explorer's non-custodial read-only product identity.
7. Expand meaningful integrations with first-party Universe APIs and documented read-only MCP clients, plus selected external metadata sources only where policy permits. Every integration needs provenance, bounded timeouts, caching, retries, rate limits, and graceful failure. Do not use third-party blockchain APIs/explorers/indexers as production data sources or fallbacks.

### P1: navigation, discoverability, and coherent product structure

- Reduce the crowded top-level navigation to a small set of clear pillars with accurate labels and reliable destinations.
- Hide or demote routes whose backing service is persistently unavailable; do not expose prominent dead 503 tabs.
- Rename navigation labels to match page content (for example, distinguish Pulse/protocol activity from mempool blocks).
- Add a coherent chain selector with explicit node sync state separated from Explorer/history/protocol health.
- Add ecosystem navigation only where it helps users and does not distract from the primary Explorer task.
- Make saved pages, docs, API tools, and agent integration surfaces discoverable.

### P2: finish and polish the full experience

- Make typography, spacing, color, cards, data tables, charts, loading states, empty states, error states, tooltips, dialogs, menus, and responsive controls coherent.
- Preserve the established Universe Explorer design system and exact visual semantics. Read \`docs/product/DESIGN-SYSTEM.md\` and \`frontend/src/styles/_universe-tokens.scss\`. Do not import the Bitcoin Universe Core palette or older Open Group themes without a product-approved reason.
- Maintain light, dark, and forced-contrast modes. Fix invisible text, low contrast, clipped controls, overflow, keyboard traps, missing headings/skip links, broken ARIA state, and inaccessible popovers.
- Use authentic logos and official assets only. Do not fabricate official protocol, mining-pool, or partner branding.
- Prefer meaningful visuals and concise labels over dense technical prose. Keep technical detail available in contextual disclosures and developer documentation.

## 5. Detailed QA backlog and acceptance scope

All records below are currently open in the Shared Drive snapshot. Reproduce them against the live build before implementation and retain all original records.

### 5.1 Homepage/LandingPage (EXP-HP-001 to EXP-HP-018)

- EXP-HP-001: live fiat/USD price feed unavailable; fee and Arriving now placeholders; Fiat amount mode silently fails.
- EXP-HP-002: transaction-fee priority labels misaligned on tablet/mobile.
- EXP-HP-003: chain selector status unknown or contradicts history/protocol health.
- EXP-HP-004: Universe protocol activity card shows no sample/zero and wastes space.
- EXP-HP-005: missing /AGENTS.md, /llms.txt, /agents and broken /api/docs alias.
- EXP-HP-006: overcrowded 11-tab navigation, dead Network/Labs tabs, misleading Mempool label for /pulse.
- EXP-HP-007: theme switching wipes live block ribbon and resets dashboard state.
- EXP-HP-008: OpenGraph/Twitter previews use relative image URLs and incorrect dimensions.
- EXP-HP-009: search placeholder clips on tablet/mobile, lacks shortcut hint, footer commit hash conflicts with /source.
- EXP-HP-010: missing Bitcoin Universe ecosystem switcher and onboarding context.
- EXP-HP-011: mining-pool logos appear as generic placeholders.
- EXP-HP-012: AI-native natural-language search and instant Ask Explorer missing.
- EXP-HP-013: intermittent WebSocket 502 collapses homepage with no HTTP fallback.
- EXP-HP-014: 33-language selector is non-functional.
- EXP-HP-015: Escape leaves chain-selector scrim trapping pointer events; / hotkey fails; missing h1 and skip link.
- EXP-HP-016: /saved bookmarks not discoverable; Save absent on block and transaction pages.
- EXP-HP-017: system-status error CTA routes to chromeless legacy /status page.
- EXP-HP-018: Dogecoin/Zcash footer/legal links inconsistent; legal pages omit supported chains and encrypted local portfolio context.

### 5.2 Web App (EXP-WEB-001 to EXP-WEB-050)

- EXP-WEB-001: Bitcoin address index 502/infinite skeleton for address types.
- EXP-WEB-002: 27/31 Bitcoin protocols unavailable; protocol detail activity/objects endpoints 404/502 despite readable claims.
- EXP-WEB-003: Network, Labs, and RBF Replacements return 503; RBF error banner contaminates transaction detail.
- EXP-WEB-004: transaction Assets panel reports zero for an inscription's own reveal transaction.
- EXP-WEB-005: Script Workbench fails on its own built-in sample.
- EXP-WEB-006: universal search swallows invalid/unsupported input, fails with All chains, misroutes BRC-20/Alkanes.
- EXP-WEB-007: inscription page has no artwork/content preview.
- EXP-WEB-008: mining dashboard pool ranking/hashrate spinner hangs and duplicates cards.
- EXP-WEB-009: chain switching blank for 3.5–5+ seconds and leaks Bitcoin polling.
- EXP-WEB-010: Dogecoin fee/unit/float/warning/search presentation defects.
- EXP-WEB-011: Rune detail has 1970 epoch date, invalid etching link, and unformatted u128 maximum.
- EXP-WEB-012: calculator displays contradictory BTC/sats units.
- EXP-WEB-013: Data Studio raw controls, text defects, unavailable mempool dataset.
- EXP-WEB-014: transaction detail contrast, block ribbon, and ord checkpoint defects.
- EXP-WEB-015: mempool chart timeframe tabs do not switch from 2H LIVE.
- EXP-WEB-016: protocol catalog noisy unverified badges and grammar defect.
- EXP-WEB-017: add evidence-grounded plain-English transaction/address/fee/UTXO/protocol explainer.
- EXP-WEB-018: hide/demote unavailable Network/Labs tabs.
- EXP-WEB-019: Zcash transaction detail blank/503, unsupported NU7 behavior, and false may-never-confirm message on confirmed transactions.
- EXP-WEB-020: Zcash dashboard treemap overflow, missing fee/shielded pool stats, duplicate requests.
- EXP-WEB-021: Dogecoin block detail 503.
- EXP-WEB-022: transaction broadcast/test expose raw JSON RPC and Angular error boilerplate.
- EXP-WEB-023: PSBT Inspector contradictory status and missing samples in four workbench tabs.
- EXP-WEB-024: portfolio UI links, wrapping navigation, unlabeled textarea, repeated vault friction, pending hang.
- EXP-WEB-025: standard outpoint colon URL redirects to homepage; inscription IDs not clickable.
- EXP-WEB-026: upgrade read-only MCP tools into interactive in-browser MCP playground; fix JSON overflow.
- EXP-WEB-027: portfolio UTXO invalid limit and watch-only xpub/zpub discovery failure.
- EXP-WEB-028: Zcash/Dogecoin time-series charts render blank despite API data.
- EXP-WEB-029: Dogecoin pending transaction/protocol detail 503 and duplicate requests.
- EXP-WEB-030: portfolio card links create malformed nested URLs.
- EXP-WEB-031: REST/FAQ docs omit core APIs and chain/protocol coverage, lack search, and retain upstream mempool.space reference.
- EXP-WEB-032: Zcash address detail 503 while header falsely says services ready.
- EXP-WEB-033: encrypted portfolio backup restore and locked settings/passphrase-change workflow defects.
- EXP-WEB-034: portfolio CSV/encrypted-link reports disabled for valid manual-only portfolios.
- EXP-WEB-035: Pin to filters has no effect; Pulse lacks filters, pause/resume, and history.
- EXP-WEB-036: projected next block loses Universe Lens filters/legend/searchable transaction list.
- EXP-WEB-037: saved bookmarks inconsistent names/save controls and lack search/notes.
- EXP-WEB-038: dark/high-contrast portfolio new page unreadable.
- EXP-WEB-039: Dogecoin address lookup 503 and duplicate requests.
- EXP-WEB-040: cross-chain search silently drops valid Dogecoin addresses/heights and Zcash shielded addresses.
- EXP-WEB-041: tablet Zcash/Dogecoin/Data Studio layout overflow and clipping.
- EXP-WEB-042: Zcash protocol/docs routes crash or redirect incorrectly; Zerdinals/ZRC-20 discoverability/pagination defects.
- EXP-WEB-043: duplicate requests on Dogecoin mempool and Zcash/Dogecoin pages; raw koinu values in cube.
- EXP-WEB-044: Bitcoin Genesis transaction unavailable and historical SegWit block skeleton hangs.
- EXP-WEB-045: Zcash confirmed transaction falsely shows pending expiry/NU7 fee errors; block detail omits key metrics.
- EXP-WEB-046: Zcash Zerdinals pagination missing; ZRC-20 page count mislabeled.
- EXP-WEB-047: portfolio links route incorrectly; manage route 404.
- EXP-WEB-048: dark/high-contrast Data Studio MCP JSON contrast failure; missing spaces; Script Workbench fails its own sample.
- EXP-WEB-049: manual-only portfolios show empty states across populated tabs.
- EXP-WEB-050: portfolio/Data keyboard and ARIA defects, missing headings/skip links, duplicate landmarks.

### 5.3 Mobile web/Safari records currently labeled EXP-IOS

Treat these as responsive mobile web issues only:

- EXP-IOS-001: transaction replacement-history error appears above header and removes search/navigation.
- EXP-IOS-002: mobile homepage clips transaction IDs and hides average block time.
- EXP-IOS-003: initial mobile block ribbon hides mined blocks off-screen.
- EXP-IOS-004: bottom More popover and timezone selector are cramped/truncated.
- EXP-IOS-005: enhanced mobile web/PWA capability gap; evaluate only if useful without creating native iOS.
- EXP-IOS-006: landscape mobile homepage blank and wastes vertical space in stacked sticky chrome.
- EXP-IOS-007: Zcash/Dogecoin mobile layout collisions and clipped recent-block data.
- EXP-IOS-008: mobile Portfolio toolbar and Data Studio controls overflow/clipping.

### 5.4 Chrome Extension

The Chrome Extension Shared Drive tracker currently contains no issue records, only an empty template. During execution:

1. Locate and identify the actual Explorer-related extension, its repository, store listing, release channel, owner, source version, permission model, and relationship to the Universe Wallet extension.
2. Do not assume that the wallet extension is an Explorer extension. Do not create a second extension or duplicate an existing wallet feature.
3. If an Explorer extension exists, inspect every route, popup, side panel, context menu, toolbar action, content script, background worker, permissions, storage, messaging contract, and update path. Create reproducible QA findings with stable IDs in the Shared Drive tracker before fixes.
4. Prioritize useful lightweight features: open current page identifier in Explorer, safe context-menu lookup for selected transaction/address/block identifiers, chain-aware deep links, recent local lookups, and optional read-only agent/API actions only when user value and permissions justify them.
5. Keep permissions minimal, avoid broad host access, do not collect browsing history, never read or transmit page contents without explicit user action, and never request wallet seed/private-key access.
6. If no existing Explorer extension can be identified, document evidence and recommend the smallest coherent route (for example, a minimal companion integration) rather than inventing a shipped product.

## 6. Product evolution and integration requirements

### 6.1 Make Explorer the best place to understand chain and asset evidence

Improve the core user journey:

1. Search or paste a transaction, address, block, outpoint, inscription, rune, or supported protocol identifier.
2. Resolve the chain and entity type accurately, with clear feedback when ambiguous or unsupported.
3. Present the important answer first: status, exact values, what happened, what is known, and how current the data is.
4. Allow progressive inspection of inputs/outputs, asset flow, fees, protocol details, evidence, and source coverage.
5. Offer a safe next action: copy a permalink, save locally, open the related protocol guide, copy an API request, or hand structured context to an external agent.
6. Keep the same identifier, chain, network, and relevant context while moving between views.

Prioritize deterministic, fast, read-only workflows over broad feature count. Avoid turning Explorer into a wallet, marketplace, portfolio custody service, or trading application.

### 6.2 Agent-native architecture without in-app inference

Current Universe organization policy says there is no in-app inference. Follow it. Do not add Open Group model pools, model API keys, inference billing, or an embedded LLM.

Instead:

- Make public read-only capabilities discoverable by agents through sanitized \`/AGENTS.md\`, \`/llms.txt\`, \`/agents\`, \`/openapi.json\`, API docs, and supported MCP endpoints.
- Publish a versioned capability manifest with chain, network, operation, authority, coverage, freshness, pagination, rate limits, and unsupported reasons.
- Offer deterministic query parsing and structured intent resolution. Ambiguous queries must ask for clarification or show likely entity types without silently choosing the wrong chain.
- Add evidence-grounded explainers from deterministic templates and exact source facts. External agents can use public APIs/MCP to reason; Explorer itself must not claim an AI-generated conclusion it cannot substantiate.
- MCP playground operations remain read-only. Show request, parameters, response, timestamp, source, pagination, and error state. Add Copy and Run only for safe read tools.
- Add API examples for independent agents and integrations, with no authentication bypass and no secret-bearing tool schemas.
- Do not expose raw internal node RPC or private indexer routes. Do not proxy arbitrary user-supplied URLs.

### 6.3 Integrations

Inspect the current supported contracts and add only integrations with clear user value:

- First-party \`backend-apis\` overlay and gateway contracts for chains, protocols, source health, and supported read APIs.
- First-party indexer endpoints and registries, with strict chain/network/protocol scoping.
- Universe documentation portal and protocol guides.
- Existing Universe Wallet only for safe deep-link handoff if the user chooses to leave Explorer; Explorer itself remains non-custodial and does not request signing.
- External collection artwork/metadata only where current policy allows it, fetched server-side, bounded, cached, attributed, and never treated as ownership/balance authority.
- Browser-native sharing, copy, bookmarks, and installed extension integration where supported.

For every integration: define ownership, public/private boundary, schema/version, timeout, retry/backoff, cache/staleness, rate limit, error semantics, monitoring, and fallback. No public blockchain APIs, external explorers, hosted indexers, Hiro, UniSat, or Mempool.space as production data source/fallback. Do not add trackers, analytics beacons, or third-party fonts.

### 6.4 Monetization and commercial potential

Keep the public Explorer read experience free and useful unless an explicit product decision approves a different policy. Evaluate monetization only around clearly optional developer/agent value such as higher-volume API plans, managed webhooks, premium query limits, or operational support, and only if a real cost/abuse model and owner approval exist. Do not add accounts, paywalls, subscription prompts, artificial limits, or paid data access as an unapproved side effect. Do not promise uptime/SLA or general-purpose Esplora compatibility without an explicit supported service contract.

## 7. UI/UX direction

- Keep the current Universe Explorer brand and token system. Follow \`docs/product/DESIGN-SYSTEM.md\` and \`frontend/src/styles/_universe-tokens.scss\`; the README describes pink as the brand color, with semantic status colors carrying words as well as color.
- Avoid unrelated rebranding, gradient/3D decoration, excessive text, or dense dashboards. Use data-first hierarchy and purposeful whitespace.
- Consolidate navigation into clear, accurate primary destinations. Secondary/experimental destinations should be grouped or hidden until their backing service is ready.
- Make chain identity, network identity, node sync, history coverage, protocol readiness, and freshness distinct concepts.
- Use compact reusable visual components for status rails, evidence cards, exact amounts, source attribution, protocol chips, charts, and empty/error states.
- Provide desktop, tablet, phone portrait, and landscape layouts. Use fluid grids and avoid fixed widths that cause overflow.
- Preserve light, dark, and forced-contrast modes with measured contrast tests. Never rely on color alone.
- Ensure keyboard access, visible focus, correct heading hierarchy, skip links, labels, accessible dialogs/popovers, and truthful ARIA states.
- Respect reduced motion and keep animations subtle and purposeful.
- Use real official protocol/mining-pool logos only after checking the source and rights. Bundle or self-host approved assets; no hotlinking.
- Every loading state must resolve to data, a meaningful empty state, or a recoverable error within a bounded timeout. Never leave infinite shimmer/spinner states.
- No control may be visually clickable while inert, no hidden state may trap pointer input, and no error banner may appear on unrelated routes.

## 8. Reliability, data correctness, performance, and security

- Preserve exact decimal-string arithmetic for BTC, satoshi, DOGE, ZEC, token quantities, and large integers. Never use JavaScript floating point for monetary/token truth.
- Keep unknown, unavailable, unsupported, partial, stale, zero, and complete states distinct.
- Bind each response to chain, network, entity, checkpoint, authority, and observation time. Reject stale responses from previous route/chain state.
- Use abortable requests, bounded timeouts, deduplicated in-flight requests, appropriate caching, pagination, retry/backoff with jitter, and concurrency limits.
- WebSocket outages must not cascade into total homepage failure. Use the supported HTTP snapshot/polling fallback with a visible degraded state and recovery.
- Preserve reorg handling and source provenance. Never promote unconfirmed data to confirmed.
- Do not make an indexer outage block unrelated chain reads or imply that a failed authority returned zero records.
- Keep the API gateway as the only public route to the backend and overlay. Preserve CORS, origin checks, rate limits, request validation, output size limits, and security headers.
- Do not expose secrets, private RPCs, credentials, internal hostnames, raw environment, or admin routes. Keep \`/admin\` private and separate from public agent discovery.
- Do not add tracking or analytics providers. Avoid external font/network calls; use approved self-hosted assets.
- Add actionable health/observability for latency, request duplication, WebSocket disconnects, stale caches, API failures, chain lag, indexer coverage, and frontend error boundaries.
- Performance work must be measured against real route/user flows and not trade away data correctness.

## 9. Testing and release plan

Follow the repository's own commands and the organization-wide incremental-only policy. Do not run full suites or full builds during deployment or retries. Run only focused tests for changed code and affected dependencies.

Relevant existing checks documented by the repository include:

- Frontend build: \`cd frontend && npm run build:universe\`
- Frontend unit tests: \`cd frontend && npm run test\` (use focused specs/filters where available)
- Frontend lint: \`cd frontend && npm run lint\`
- Backend targeted tests and lint under \`backend/\`
- Gateway route contract: \`node --test scripts/universe/gateway.test.mjs\`
- Protocol contract: \`node scripts/universe/protocol-contract.mjs --check\`
- Text policy: \`node scripts/universe/check-text.mjs\`
- Color/contrast/fill/branding/origin gates:
  - \`node scripts/universe/check-colors.mjs\`
  - \`node scripts/universe/check-palettes.mjs\`
  - \`node scripts/universe/check-fills.mjs\`
  - \`node scripts/universe/check-branding.mjs\`
  - \`node scripts/universe/check-origins.mjs\`
- Visual QA harness: \`scripts/universe/visual-qa\`, with only the affected route groups, states, themes, and viewports.
- API contract checks against the live deployment, only for safe public read endpoints.

Test at minimum:

- Desktop 1440px and 1280px.
- Tablet 768px.
- Mobile 390px and 430px.
- Mobile landscape 844x390.
- Light, dark, and forced-contrast themes.
- Keyboard-only and screen-reader-relevant interactions.
- Cold load, warm navigation, refresh/deep link, back/forward, chain switch, offline/reconnect, WebSocket unavailable, API 4xx/5xx, stale cache, and partial protocol coverage.
- Bitcoin, Dogecoin, and transparent Zcash supported routes and unsupported states.
- Exact numeric formatting, very large integers, zero, missing values, and partial results.
- All changed links, controls, forms, selectors, dialogs, tables, charts, API playground and agent discovery files.
- Chrome Extension only if a real existing Explorer extension is identified; test install/update, permissions, popup/context actions, messaging, storage, browser versions, and uninstall behavior.

For visual verification, use the built app and the repository's deterministic fixture harness. For live verification, use production URLs and actual release identities. Fixtures prove deterministic UI behavior, not live chain health. Never perform mainnet transactions. This product is read-only except for its existing raw transaction broadcast workflow; any such workflow must be tested only with an explicitly supported test network and approved safeguards.

Release sequence:

1. Implement in an isolated branch/worktree based on fresh \`develop\`.
2. Run focused tests and visual QA for the affected routes.
3. Open PR to \`develop\`, review diff, verify CI, merge using the repository's approved process.
4. Promote \`develop\` to \`main\` only after review and green required checks.
5. Deploy only through the documented Explorer release process and only where authorized.
6. Verify the deployed commit/build identity and the affected flows on live desktop and mobile.
7. If any check fails, roll back using the documented gateway flip/previous release procedure; do not make unreviewed infrastructure changes.

Read and follow:

- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/DEPLOYMENT.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/RELEASING.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/UPSTREAM-SYNC.md
- https://github.com/bitcoinuniverseio/mempool/blob/develop/scripts/universe/gateway.mjs
- https://github.com/bitcoinuniverseio/mempool/tree/develop/scripts/universe/visual-qa

## 10. Definition of done

This task is complete only when:

1. All P0 findings and every remaining accepted P1/P2 item in the three Shared Drive trackers have been implemented or explicitly dispositioned with evidence and owner-approved deferral. Nothing is silently dropped.
2. Homepage, Web App, and confirmed Chrome Extension experience are coherent, responsive, accessible, performant, and truthful across their supported states.
3. All advertised chains/protocols/capabilities match live API authority and the published registry.
4. Agent discovery, API docs, and MCP read-only playground work from an independent client without exposing internal services or secrets.
5. Targeted automated tests, visual tests, and live desktop/mobile verification pass for each changed surface.
6. Each completed Shared Drive issue preserves its original metadata and has dated completion evidence, commit/release identity, and reproduction verification.
7. Public docs, capability manifest, API examples, and operational docs match shipped behavior.
8. All commits/PRs and deployment evidence are linked in a Completion Summary appended to this task.
9. This file is moved from active to completed and the GitHub state is verified.

If any criterion remains incomplete, keep the task pending with a dated Execution Handoff. Record completed, partial, and outstanding work; every blocker and its evidence; commands/tests attempted and results; deployment and verification gaps; precise next steps; relevant repo/branch/file/commit/PR/service/endpoint links. Update Shared Drive trackers without clearing unresolved items. Never include secrets.

## 11. Completion Summary / Execution Handoff

Append one of the following before every lifecycle transition:

### Completion Summary
Record:
- Delivered product changes and user-visible outcomes.
- Architecture and integrations added/changed.
- Bugs fixed, with original Shared Drive issue IDs.
- Tests run and exact results.
- Desktop/mobile/extension verification evidence.
- Deployment release, deployed commit, rollback readiness, and live release identity.
- PRs and commits.
- Any explicitly deferred items and approval/evidence.

### Execution Handoff — Pending
Record:
- Date/time and current state.
- Complete, partial, and outstanding work.
- Every blocker, cause, investigation, attempted fix, and result.
- Errors/logs and missing access, credentials, dependencies, infrastructure, or decisions (never secrets).
- Failed/skipped tests and why.
- Deployment/verification gaps.
- Exact next steps and relevant links.
- Shared Drive tracker updates and issue IDs that remain open.

