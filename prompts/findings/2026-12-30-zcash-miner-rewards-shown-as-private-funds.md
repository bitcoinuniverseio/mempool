# Explorer: most Zcash miner rewards are shown as coming from private funds

- **Task:** [prompts/tasks/2026-12-30-zcash-miner-rewards-shown-as-private-funds.md](../tasks/2026-12-30-zcash-miner-rewards-shown-as-private-funds.md)
- **First observed:** 2026-12-30, 03:54 UTC
- **Reported by:** UNIVERSE-SOCIAL-2, while checking our Zcash pages before suggesting them to a Zcash wiki
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, Chrome desktop 1280x900

## Observed

1. The payment page for `b4861a7c1b6a47145e8759a10c093ebd9f02a02b8983cd3156bb42565890a6ea`, the first payment in block 3,729,985, says "From Private funds" and "Fee Not available".
2. `/api/v1/zcash/tx/<txid>?network=mainnet` returns no transparent inputs for it. Every shielded count is 0, and the fee is unavailable because of `negative-value-pool`.
3. The first payment in block 3,729,987, `585b5137d0de72f9f166dbdac20926a8678e1cd64846c7d0c9eeed756dd285de`, is right. The page says "From New coins", and the API has an input with `"coinbase":true`.
4. In the API, the first payment of 15 of the 20 blocks from 3,729,966 to 3,729,985 had no such input and no shielded parts. Only the page in item 1 was opened for these 15.

Ordinary payments looked right in the same check: public ones listed both sides, a partly private one said "Part of this payment is private", and a fully private one said "Private payment".

A similar label on Zordinals Scan is recorded in zerdinals-and-zrunes PR 628. Whether the two share a cause is not known.

## Expected

Every miner reward says "From New coins".

## Impact

The page states something untrue about where coins came from, to an audience that cares about exactly that. We are holding our suggestion to the ZecHub explorer list until this is fixed.

## Steps

1. Open https://explorer.bitcoinuniverse.io/zcash/tx/b4861a7c1b6a47145e8759a10c093ebd9f02a02b8983cd3156bb42565890a6ea
2. Compare it with the payment in item 3, on the page and in the API.
