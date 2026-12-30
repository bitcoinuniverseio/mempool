# Explorer: a Zcash payment with a public source is called private

- **Task:** [prompts/tasks/2026-12-30-zcash-public-money-shown-as-private-payment.md](../tasks/2026-12-30-zcash-public-money-shown-as-private-payment.md)
- **First observed:** 2026-12-30, 06:34 UTC
- **Reported by:** UNIVERSE-SOCIAL-2, while checking whether our pages show the new Zcash addresses
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, Chrome

## Observed

1. The page for `617c53c61d35aba81afd928a2ca8a082d2f600284a707fc044a1ecb1153e17cb`, in block 3,730,320, says "Private payment", "Fee Not available" and "Who paid, who received and how much stay private."
2. `/api/v1/zcash/tx/<txid>?network=mainnet` says `ironwoodValueBalanceAtomic` is `-300000000`. So 3 ZEC went into the private pool from outside it.
3. The same answer lists no public inputs, no public outputs, and no movement in any other pool, yet says `completeness: complete`. The fee is missing because of `negative-value-pool`.
4. A payment has to balance, so its public source is missing from our data.

**Likely source, not proven.** The December upgrade added public addresses with quantum-safe signatures of 7,812 bytes each ([ZIP 273](https://zips.z.cash/zip-0273), [ZIP 274](https://zips.z.cash/zip-0274)). This payment is 25,062 bytes, which fits three of them. ZIP 273 says these outputs are public. The raw bytes were not decoded.

It was the only payment of its kind found in about 480 blocks, so it is rare today. Wallets such as Zodl and Zkool now support these addresses, so expect more.

Mining rewards with a missing source are recorded separately in [this finding](2026-12-30-zcash-miner-rewards-shown-as-private-funds.md). Whether the cause is shared is not known. Zordinals Scan says the same about this payment, filed in zerdinals-and-zrunes.

## Expected

The page shows the public senders and amounts. If our data cannot read a part of a payment, the page says so and does not call it private.

## Impact

People use this page to learn what others can see. Someone who moves money from a public address is told that nobody can see who paid or how much. That is not true.

## Steps

1. Open https://explorer.bitcoinuniverse.io/zcash/tx/617c53c61d35aba81afd928a2ca8a082d2f600284a707fc044a1ecb1153e17cb
2. Read the payment label, then `ironwoodValueBalanceAtomic` under Raw data.
