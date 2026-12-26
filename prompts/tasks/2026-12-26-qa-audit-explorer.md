# Explorer QA Audit and Core Product Discovery (2026-12-26)

STATUS: pending
OWNER: none
UPDATED: 2026-12-26T06:12:13Z
DONE: Completed three consecutive timed Playwright QA passes on https://dev.explorer.bitcoinuniverse.io (06:01:36Z to 06:09:58Z, 86s, 99s, and 176s) across desktop 1440x900 and mobile 390x844, plus competitive research on Mempool.space, Blockstream Esplora, Ordiscan, Blockchair, OKLink, and self-hosted bitcoin-cli plus ord. Exercised fresh journeys across Bitcoin tip blocks, confirmed and unconfirmed transaction math, /mempool-block/0, /tx/:txid/bump, /rbf, /tools/calculator, /tools/workbench, /protocols/stamps, /protocols/brc-20, Dogecoin and Zcash block/tx/address drilldowns, cross-chain search, /agents, /llms.txt, and documented REST routes. Logged 8 new defects, re-verified 4 prior open defects, and proposed 2 evidence-backed product experiments.
NEXT: Fix /rbf UI failure while /api/v1/replacements serves 200 JSON, repair /tx/:txid/bump fee presets and missing pricing output, restore live /api/v1/prices oracle and WebSocket upgrades (/api/v1/ws and /api/v1/universe/ws), deploy the 2026-12-24 Electrum and partial relay routes to dev, fix intermittent 502 lazy chunks and TLS cert errors, update Zcash NU8 branch 42e13092 fee rules, format Dogecoin fee rates in DOGE/kB, and localize /agents and /llms.txt dev host URLs. Then run 14-day validation experiments for congestion-gated TRUC/RBF/CPFP rescue math and cross-chain settlement receipts.
BLOCKER: none
REF: https://dev.explorer.bitcoinuniverse.io | https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/qa-explorer-product-discovery-20261226-r3.md | https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/2026-12-24-explorer-outage-relay-and-routes.md | /home/ubuntu/qa-op-20261226/evidence/explorer.bitcoinuniverse.io/

## Scope and Session Evidence

- Target environment: https://dev.explorer.bitcoinuniverse.io (build v3.3.1 a31ab6c, Last-Modified Sat, 19 Dec 2026 19:21:53 GMT). Production was never touched.
- Execution host: master-universe (51.161.86.121) using isolated temporary Playwright profiles cleaned up after every pass.
- Timed passes:
  - Pass 1 (06:01:36Z - 06:03:02Z, 86s): Desktop homepage, /mempool-block/0, unconfirmed tx math, invalid search, /tools/calculator, /rbf.
  - Pass 2 (06:04:11Z - 06:05:51Z, 99s): /blocks/1, live tip block 981649, /api/v1/replacements root cause, confirmed tx fetch failure capture.
  - Pass 3 (06:07:02Z - 06:09:58Z, 176s): Documented REST/relay route checks, confirmed tx math, unconfirmed Speed up (/bump), Dogecoin and Zcash deep drilldowns (block -> tx -> address -> reload), cross-chain search auto-detect, /protocols/stamps, /protocols/brc-20, /tools/workbench, /agents, /llms.txt, /docs/api/rest, and Mobile 390x844 across 4 routes.
- Evidence saved on master-universe: /home/ubuntu/qa-op-20261226/evidence/explorer.bitcoinuniverse.io/ (pass1_trace.json, pass2_trace.json, pass3_trace.json, and 18 PNG screenshots).

## Actionable Functional Defects

### New Defects Discovered in This Audit

1. [EXP-WEB-20261226-01] (P1) /rbf UI shows "Replacement history is unavailable" despite /api/v1/replacements returning HTTP 200 JSON
   - Location: https://dev.explorer.bitcoinuniverse.io/rbf and unconfirmed /tx/:txid banner ("Loading replacement history...")
   - Expected vs Actual: Expected live replaced-payment rows rendered from backend JSON. Actual: Both GET /api/v1/replacements and GET /api/v1/replacements/ return HTTP 200 application/json with live replacement entries (e.g. txid ff6c4bbd... and d3e4380e...), yet /rbf renders "Replacement history is unavailable. Retry to load it." and unconfirmed tx pages stay stuck on "Loading replacement history...".
   - Repro: Open /rbf on dev, wait 6s, inspect Network tab for GET /api/v1/replacements/ (200 JSON) vs rendered UI error state.
   - Evidence: pass1_trace.json (steps.rbf, p1_08_rbf.png), pass2_trace.json (steps.btc_blocks_and_rbf_rootcause.slashInfo).
   - Proposed fix: Trace the Angular RBF list component response handler and decouple initial table rendering from failed WebSocket state so valid REST JSON always renders.

2. [EXP-WEB-20261226-02] (P1) Documented Bitcoin REST routes return HTML 404 and relay overview returns 503 on dev
   - Location: https://dev.explorer.bitcoinuniverse.io/docs/api/rest vs /api/block/:hash/txid/0, /api/block/:hash/status, /api/tx/:txid/raw, /api/tx/:txid/outspend/0, /api/tx/:txid/merkleblock-proof, /api/address/:addr/txs/chain, and /api/v1/intelligence/relay/overview
   - Expected vs Actual: Expected documented REST routes to return JSON (and 4 routes plus partial relay data from task 2026-12-24-explorer-outage-relay-and-routes.md to work once deployed). Actual: All 6 Electrum/Esplora routes return HTTP 404 text/html ("Cannot GET /api/v1/..."), and /api/v1/intelligence/relay/overview returns HTTP 503 ("owned-node-unavailable").
   - Repro: Open /docs/api/rest to verify routes are documented, then fetch each path against https://dev.explorer.bitcoinuniverse.io.
   - Evidence: pass3_trace.json (steps.btc_routes_and_tx_math.routeChecks, steps.agents_llms_and_docs.docsApi).
   - Proposed fix: Deploy the merged/reviewed route and partial-relay branches from 2026-12-24-explorer-outage-relay-and-routes.md to dev, return JSON 404 errors on /api/* paths, and add merkleblock-proof and address txs/chain/mempool endpoints or remove undocumented/unimplemented items from /docs/api/rest.

3. [EXP-WEB-20261226-03] (P1) Unconfirmed tx Speed up (/tx/:txid/bump) proposes fee presets below current tx fee rate, stalls without pricing output, and tx ETA is blank
   - Location: https://dev.explorer.bitcoinuniverse.io/tx/dde5b2b7fed31d08c1417f58dc7896f33162cfd0a054888cb4882b45e7d7f118/bump?targetFeerate=3
   - Expected vs Actual: Expected ETA to populate on unconfirmed txs, and clicking Speed up on a 6.03 sat/vB tx (when next-block median is 1.21-1.39 sat/vB) to state that no bump is needed or show valid higher targets with calculated RBF/CPFP costs. Actual: ETA cell is empty on unconfirmed tx pages; /bump defaults to targetFeerate=3 with presets 3, 2, and 1 sat/vB (all lower than the tx current 6.03 sat/vB), and displays zero pricing cards while GET /api/v1/mempool/bump/... and /api/txs/outspends remain pending.
   - Repro: Open any recent unconfirmed tx from /api/mempool/recent paying > 3 sat/vB, observe blank ETA, click Speed up, and inspect presets and body content.
   - Evidence: pass3_trace.json (steps.btc_unconfirmed_speedup_probe, p3_01_btc_speedup.png), pass1_trace.json (steps.invalid_search showing blank ETA).
   - Proposed fix: Gate preset targets above max(current_effective_feerate + 1, target_block_feerate), show an explicit "Projected for next block - no bump needed" notice when already clearing block 0, fix /api/v1/mempool/bump latency/errors, and populate ETA via REST fallback when WS is offline.

4. [EXP-WEB-20261226-04] (P1) Live fiat price oracle (/api/v1/prices) returns -1 for all currencies (time: 0)
   - Location: GET /api/v1/prices, /tools/calculator, footer Amount units dropdown
   - Expected vs Actual: Expected live spot exchange rates in USD/EUR/etc. Actual: GET /api/v1/prices returns HTTP 200 with {"time":0,"USD":-1,"EUR":-1,"GBP":-1,...}. Frontend now gracefully labels "Fiat (unavailable)" and "Fiat prices are not available right now." (partial improvement over EXP-HP-001), but fiat conversion remains broken site-wide.
   - Evidence: pass3_trace.json (steps.btc_routes_and_tx_math.routeChecks.prices), pass1_trace.json (steps.calculator, p1_07_calculator.png).
   - Proposed fix: Restore the backend spot price oracle with multi-provider fallback and cached last-known timestamped rates.
   - Status 2026-12-26, decided by Codex: "leave fiat unavailable until a verified Universe-owned source exists. No external provider, invented zero, stale value presented as current, or implied fiat conversion. Keep BTC and sats fully functional." The proposed fix above (several providers, last known rates) is therefore not followed.
   - Missing: a verified Universe-owned price source. Open, no owner named yet.
   - Checked: live prices are switched off (`FIAT_PRICE` disabled), no provider is asked. `/api/v1/prices` answers -1 with state `disabled`. The stored history ends on 2026-08-28 10:00 UTC, and `/api/v1/historical-price` gave that price for every later date, and 0 for dates before 2010. Fixed on branch `fix/fiat-only-near-its-date`: a stored price answers for at most 8 days, otherwise there is none.

5. [EXP-WEB-20261226-05] (P1) Intermittent TLS cert mismatch (net::ERR_CERT_COMMON_NAME_INVALID) on dev API/tx fetch
   - Location: https://dev.explorer.bitcoinuniverse.io/tx/777e0a57175df9c1b41406d1b33ac6abe28023959a8f2f91e5318e938c2b4343
   - Expected vs Actual: Expected valid TLS certificate for dev.explorer.bitcoinuniverse.io on all requests. Actual: During Pass 2, Chrome logged "Failed to load resource: net::ERR_CERT_COMMON_NAME_INVALID" and fetch("/api/tx/777e0a57...") threw TypeError: Failed to fetch.
   - Evidence: pass2_trace.json (console_errors[7], fatal_error).
   - Proposed fix: Audit edge reverse proxy, CDN origin pool, and redirect targets serving dev.explorer.bitcoinuniverse.io so every upstream/edge node presents a valid SAN certificate matching dev.explorer.bitcoinuniverse.io.

6. [EXP-WEB-20261226-06] (P2) Zcash active network upgrade NU8 (block 3,685,000, branch 42e13092) is unrecognized, causing "fee-rule-unsupported" and missing UTXO block heights
   - Location: https://dev.explorer.bitcoinuniverse.io/zcash/tx/127d51328dba03d572bb8723879d0e92321565914bca72af963e6b29a76f0486 and /zcash/address/t1MKn34KBa8Xh4g8qU8psibBXvURafphVn7
   - Expected vs Actual: Expected Explorer to recognize active Zcash mainnet consensus rules and report UTXO confirmation heights. Actual: Tx page displays "Fee rule: fee-rule-unsupported - NU8, active from block 3,685,000 - this release does not recognise the network upgrade in force here - branch 42e13092", /zcash header pill initially displays "Status unknown" while showing live block 3,716,502, and every UTXO row on /zcash/address/... shows BLOCK "not reported".
   - Evidence: pass3_trace.json (steps.zcash_deep_journey, p3_05_zcash_dash.png, p3_06_zcash_tx.png).
   - Proposed fix: Add Zcash NU8 branch 42e13092 parameters and ZIP-317 fee rules to the Zcash parser, include block height in UTXO responses, and sync header badge state with the live tip reader.

7. [EXP-WEB-20261226-07] (P2) Dogecoin tx fee rate displays raw floating-point "atomic-units/kB", and slow hydration leaves blank shells on Zcash search, BTC block tx lists, and DOGE/ZEC address reloads
   - Location: /dogecoin/tx/5f2ced33..., /dogecoin/address/D5gt5r..., /zcash/address/t1MKn34..., /block/000000000000000000013774012e45bdade99d5f7c096c30ad97521d689753a3
   - Expected vs Actual: Expected Dogecoin tx fee rates to use DOGE/kB (matching /dogecoin dashboard "0.0504 DOGE/kB"), and address/block routes to show clear loading states and hydrate quickly on reload/cross-chain search. Actual: /dogecoin/tx/5f2ced33... shows "51164391.11111111 atomic-units/kB" alongside a large 6-service degraded banner pushing tx data down; searching Zcash t1MKn34... from BTC redirected cleanly to /zcash/address/... but left a blank body shell; reloading DOGE and ZEC addresses failed to rehydrate within 3.5s; BTC tip block 981649 showed pagination "1 2 3 4 5" with zero tx rows after 5s.
   - Evidence: pass3_trace.json (steps.dogecoin_deep_journey, steps.zcash_deep_journey, steps.cross_chain_search, p3_03_doge_tx.png, p3_04_doge_addr.png, p3_07_crosschain_search.png), pass2_trace.json (steps.btc_tip_block_page).
   - Proposed fix: Convert Dogecoin tx fee rate formatting from atomic-units/kB to DOGE/kB (or koinu/byte with 2 decimals), collapse non-blocking protocol warnings behind a compact pill on transparent payment views, add explicit loading skeletons on address/block bodies, and optimize DOGE/ZEC address and BTC block-tx list queries.

8. [EXP-WEB-20261226-08] (P2) /agents and /llms.txt on dev hardcode production URLs and /.well-known/agent.json returns raw Apache 404
   - Location: https://dev.explorer.bitcoinuniverse.io/agents, /llms.txt, /.well-known/agent.json
   - Expected vs Actual: Expected dev agent discovery pages to reference the active host (or clearly label staging vs production) and return structured JSON/404 where appropriate. Actual: /agents copyable MCP URL points to https://explorer.bitcoinuniverse.io/api/v1/data/mcp/rpc, /llms.txt links to https://explorer.bitcoinuniverse.io/AGENTS.md, and /.well-known/agent.json returns an unstyled Apache 404 HTML page.
   - Evidence: pass3_trace.json (steps.agents_llms_and_docs, p3_10_agents.png).
   - Proposed fix: Derive the MCP/llms base URL dynamically from request origin (or environment config) and serve a valid /.well-known/agent.json manifest or clean JSON 404.

### Prior Defects Re-Verified as Still Open on Dev (v3.3.1 a31ab6c)

- Prior D01 (P1, STILL OPEN): wss://dev.explorer.bitcoinuniverse.io/api/v1/ws and /api/v1/universe/ws return 404 across BTC, DOGE, and ZEC routes; homepage / stays stuck on "Updating... Loading live chain data" and "Updating fee estimates. Retry" even though GET /api/v1/fees/recommended and /api/v1/fees/mempool-blocks return HTTP 200.
- Prior D02 (P1, STILL OPEN, EXTENDED): POST /api/v1/universe/transactions/batch?chain=bitcoin&network=mainnet still returns HTTP 403, now additionally observed on /protocols/stamps (twice).
- Prior D06 (P1, STILL OPEN, EXTENDED): Intermittent HTTP 502 on lazy Angular JS chunks reproduced on a new chunk (GET /4234.b5c680b6879ad948.js -> 502 -> ChunkLoadError on /blocks/1).
- Prior D08 (P2, STILL OPEN): Missing HTTP security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy) on https://dev.explorer.bitcoinuniverse.io/ and 15.0s cold hydration.

## Evidence-Backed Core Product Experiments (Distinct from Defect Fixes)

### Experiment 1 (Rank 1, Score 8.9/10): Congestion-Gated Package-Aware Fee-Bump Rescue Engine (RBF + CPFP + TRUC v3 / P2A)
- Trigger and person: A self-custody sender, Lightning node operator, or merchant ops lead inspects an unconfirmed Bitcoin payment and opens /tx/:txid/bump to decide whether to wait, RBF, or CPFP.
- Remaining burden even after bugs are fixed: Explorer already has /tx/:txid/bump with "This transaction" and "Its package" tabs, yet users still lack (1) a clear "do not overpay - already projected for next block" gate during low-fee regimes, (2) exact BIP-125 Rule 4 satoshi floor vs CPFP child fee math that accounts for TRUC v3 (BIP 431) 1P1C size caps (1,000 vB) and P2A ephemeral anchors (BIP 433), and (3) a warning before spending a change output that holds a tracked metaprotocol asset.
- Counterexample (false alarm): On live tx dde5b2b7... paying 6.03 sat/vB while projected next-block median is 1.21-1.39 sat/vB, highlighting "Speed up" risks nudging users to waste fees; the UI must collapse Speed up into a calm "Projected for next block" badge whenever effective feerate clears projected block 0.
- Target to beat: Validated Wait vs RBF vs CPFP satoshi recipe in under 10s with 0% false-alarm bump prompts for block-0 transactions.
- Validation and reject criterion: Run a 14-day experiment once /bump backend and WS ETA are fixed; measure parameter-copy / interaction rate on delayed txs (projected block >= 2). Reject if < 4% of delayed-tx viewers use the recipe or if calculated BIP-125 minimums diverge from node relay acceptance by > 5%.

### Experiment 2 (Rank 2, Score 8.3/10): Cross-Chain Verifiable Settlement Receipt (BTC + DOGE + ZEC) with Local Zcash Viewing-Key Option and MCP Tool
- Trigger and person: An OTC desk operator, finance analyst, or AI agent (via /agents MCP) verifies settlement across Bitcoin, Dogecoin, or Zcash and needs an auditable proof artifact for an invoice, dispute, or automated release.
- Remaining burden even after bugs are fixed: Explorer already exposes multi-chain provenance (node tip, confirmations, Dogecoin/Zcash evidence status, shielded pool visibility limits, and /agents MCP), yet users still stitch screenshots across inconsistent layouts and separately inspect /system-status to confirm whether protocol indexers were synced at check time.
- Counterexample (false alarm): Routine transparent lookups must stay uncluttered (no 6-service warning banner wall above basic balances, and never asking for viewing keys by default); surface full authority vectors inside a one-click "Export Settlement Proof" JSON/printable receipt and a matching get_settlement_proof MCP tool, with strictly opt-in client-side WebAssembly Zcash viewing-key decryption ("keys never leave this browser").
- Target to beat: Complete human + machine-readable multi-chain settlement proof in under 3s with zero account or API key, replacing 3 separate explorers.
- Validation and reject criterion: Ship on BTC/DOGE/ZEC tx pages and /agents MCP for 14 days; reject if < 1.5% of tx detail visitors export/copy a receipt AND < 5% of MCP tx queries call get_settlement_proof.
