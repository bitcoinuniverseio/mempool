# Fix Address "Coins held" Quick Scan Contract Error and Blank /tokens Route on Explorer

STATUS: pending
OWNER: none
UPDATED: 2026-12-20T18:55:00Z
DONE: Verified live on 2026-12-20T18:52Z on https://explorer.bitcoinuniverse.io/address/bc1py0vatapyef6u26zcl9rptj2hjczk6jq4dp86e9adhasge5c6an0sgn0dey and https://explorer.bitcoinuniverse.io/tokens.
NEXT: Fix the address "Coins held" UTXO scanner error ("Exact mempool identity exceeds capacity or has an invalid contract") when clicking Start with Method Quick, and restore /tokens page content & broken images (4/4 broken imgs, empty body below navbar), then verify live in desktop dark mode.
BLOCKER: none
REF: Live audit 2026-12-20T18:52Z (`https://explorer.bitcoinuniverse.io/address/bc1py0vatapyef6u26zcl9rptj2hjczk6jq4dp86e9adhasge5c6an0sgn0dey`, `https://explorer.bitcoinuniverse.io/tokens`)

## Requirements

1. **Address `Coins held` scanner (`Method: Quick -> Start`):** Clicking `Start` under `Coins held` on a valid Taproot address (`bc1py0vatapyef6u26zcl9rptj2hjczk6jq4dp86e9adhasge5c6an0sgn0dey`, `105` transactions, `0.04867503 BTC`) renders a yellow error banner: `"Exact mempool identity exceeds capacity or has an invalid contract"` instead of listing the address's unspent outputs. Fix the backend/frontend UTXO scan contract or capacity guard so unspent outputs load cleanly page by page.
2. **`/tokens` route:** Renders an empty body (`len: 142` header-only text) with `4/4` broken images (`naturalWidth === 0`). Restore populated Bitcoin token index rendering.
3. **Acceptance:** Verify `Coins held -> Start` returns populated unspent outputs with zero error banners and `/tokens` renders cleanly with `0` broken images at desktop `1440px` dark mode.
