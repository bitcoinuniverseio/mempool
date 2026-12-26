# Fix Address "Coins held" Quick Scan Contract Error and Blank /tokens Route on Explorer

STATUS: active
OWNER: universe-feature-task
UPDATED: 2026-12-26T22:21Z
DONE: /tokens is fixed on production. The confirmed list decided on 23 December is built on branch integrate/release-1227: a fifth method reads confirmed history at a pinned block, checks every coin against our node and the index by itself, and never asks for the whole mempool. It is the default of Coins held, because the other methods cannot finish on mainnet. Waiting spends and receipts are shown apart, always as not proven complete. A new or replaced block withdraws the list and replays only the part after the anchor.
NEXT: Release it with integrate/release-1227 after PR #277. Then finish one list on production for a small address, compare it with the unspent list of our own node at the same block, and record block, revision and result here. Recheck the address and token images on that revision. The electrs limit of 500 stays as it is: the list no longer depends on it.
BLOCKER: None for the code. The live proof waits for the release.
REF: Live audit 2026-12-20T18:52Z (`https://explorer.bitcoinuniverse.io/address/bc1py0vatapyef6u26zcl9rptj2hjczk6jq4dp86e9adhasge5c6an0sgn0dey`, `https://explorer.bitcoinuniverse.io/tokens`)

## Requirements

1. **Address `Coins held` scanner (`Method: Quick -> Start`):** Clicking `Start` under `Coins held` on a valid Taproot address (`bc1py0vatapyef6u26zcl9rptj2hjczk6jq4dp86e9adhasge5c6an0sgn0dey`, `105` transactions, `0.04867503 BTC`) renders a yellow error banner: `"Exact mempool identity exceeds capacity or has an invalid contract"` instead of listing the address's unspent outputs. Fix the backend/frontend UTXO scan contract or capacity guard so unspent outputs load cleanly page by page.
2. **`/tokens` route:** Renders an empty body (`len: 142` header-only text) with `4/4` broken images (`naturalWidth === 0`). Restore populated Bitcoin token index rendering.
3. **Acceptance:** Verify `Coins held -> Start` returns populated unspent outputs with zero error banners and `/tokens` renders cleanly with `0` broken images at desktop `1440px` dark mode.

## Execution Handoff - Pending (2026-12-21)

- Complete: `/tokens` renders its list with 0 broken images on production (release `a5d101b91`). The Coins held fold shows plain states instead of the raw contract error (mempool#229, live since `226ecf98b`).
- Outstanding: a Coins held scan still cannot finish on mainnet. Every method pins an exact mempool identity, and `txids()` in `backend/src/api/bitcoin/utxo-reconstruction.source.ts` refuses more than 50,000 ids, while the mainnet mempool holds about 85,000. Raising the cap does not help: three reads one second apart gave three different identities (84,821, 84,825 and 84,835 ids), so the Core and index lists never match.
- Options: (1) let a scan complete against confirmed history and label pending coins as unverified; (2) take a snapshot from one source only. Both weaken the proof the fold promises, so this needs a product decision before code.
- Related: electrs `--utxos-limit` is 500 on universe-indexers-2, so addresses with more coins fall back to the scan. Raise it in a planned window with the matching frontend constant.
- Evidence and detail: handoff 28 and 29 in `explorer-bitcoinuniverse-io-product-evolution.md`.

## Owner decision 2026-12-23T01:45:18Z

Complete the confirmed-history scan at a pinned canonical Bitcoin block height and hash. Show its scope and time. If the block changes in a reorg, invalidate affected results and replay from the last common block. Never describe an incomplete scan as complete.

Track pending receipts and spends separately. When the mempool exceeds 50,000 IDs or changes between reads, return confirmed history with pending changes explicitly unverified. Reconcile relevant outpoints and retry pending evidence independently. Do not count an unverified output as spendable or present it as proof of current ownership. Keep trading available through independent current order, wallet and outpoint evidence. A changing global mempool must never disable unrelated actions.

Prove recovery against stable and changing mempools, unconfirmed double spends, partial pages, stale checkpoints, reorgs and indexer outages. Compare the confirmed set against an independent same-block reference. Demonstrate eventual convergence without duplicates. Retest the reported address and token images on the deployed revision. Record block, revision and evidence here before closure. Preserve the prior handoff as history.

## Confirmed list, 2026-12-26T22:21Z

- Tests: 17 for the reader, among them a mempool that can never be pinned, a waiting double spend, a dropped spend, pages cut by an outage, a tip that moves, a new block, a replaced block, and 499, 500 and 501 coins. Each finished list equals a reference worked out apart from the reader. 14 for the checks of a single coin, 25 for the page, which runs on recorded answers of the reader.
- Known limit: if the anchor block itself is replaced, the list is withdrawn and has to be started again. It never shows coins of the lost block.
- Not shown yet: a run on production.
