# Fix Address "Coins held" Quick Scan Contract Error and Blank /tokens Route on Explorer

STATUS: pending
OWNER: none
UPDATED: 2026-12-21T14:30Z
DONE: /tokens is fixed on production (populated, 0 broken images, rechecked 2026-12-21 on a5d101b91). The Coins held fold no longer shows the raw contract error: it shows a status chip, progress and a plain message, with the source message under Details (mempool#229).
NEXT: Decide whether Coins held may complete against confirmed history only when the mempool is too large or changes too fast to pin (over 50,000 transactions, changing every second). Raise electrs --utxos-limit above 500 on universe-indexers-2 in a planned window together with the 500 constant in address.component.ts.
BLOCKER: A product decision (confirmed-only completion) and a planned electrs restart window; see the handoff below.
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
