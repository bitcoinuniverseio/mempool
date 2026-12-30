# Explorer: Zcash payments with more than 64 senders lose their fee and some amounts

- **Task:** [prompts/tasks/2026-12-30-zcash-payments-with-many-senders-lose-fee-and-amounts.md](../tasks/2026-12-30-zcash-payments-with-many-senders-lose-fee-and-amounts.md)
- **First observed:** 2026-12-30, 06:33 UTC
- **Reported by:** UNIVERSE-SOCIAL-2
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, Chrome at 390 px and 1100 px

## Observed

| Payment | Senders | With address and amount | Fee on the page |
|---|---:|---:|---|
| `eac444ed8dedc426e8a0962a58b345a2fa76484662b7b82be8828ba8a783f44e` | 147 | 64 | Not available |
| `82e14f555d3ea3f829c77aad29ae7538b8a897fb3375f619d049fdb0370db0c2` | 120 | 64 | Not available |

- After "Show more", every sender past the 64th on the first payment says "No address" and "–".
- In `/api/v1/zcash/tx/<txid>?network=mainnet`, those inputs have `address: null` and `valueAtomic: null`, and the fee is null. The answer says `completeness: partial`, but the page does not say that anything is missing.
- 21 of 1,380 payments in 476 recent blocks had public inputs without an address. The two opened were both cut off at 64. Most of the others have the same size and the same 56 missing senders as the second one.

## Expected

Every public sender has its address and amount, and the fee is shown. If some cannot be loaded, the page says so.

## Impact

People who gather many small payments into one, and anyone checking a miner's payouts, cannot see the fee or the full list. "No address" suggests the senders have none, but they do.

## Steps

1. Open https://explorer.bitcoinuniverse.io/zcash/tx/eac444ed8dedc426e8a0962a58b345a2fa76484662b7b82be8828ba8a783f44e
2. Read the fee, then select "Show more" until the list ends.
