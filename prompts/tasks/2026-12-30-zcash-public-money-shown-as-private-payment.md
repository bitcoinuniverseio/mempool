# Show the public side of Zcash payments that use the new addresses

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T06:41:55Z
DONE: Observed live on build v3.3.1 12a644d. A payment that moves 3 ZEC into the private pool from a public source is labelled "Private payment", with no senders and no fee.
NEXT: The payment in the finding shows its public senders, their amounts and its fee, or says that part of it could not be read. It is not called private. Verify on the released build with that payment, a fully private payment, a partly private one, and one that pays a quantum-safe address.
BLOCKER: none
REF: [finding](../findings/2026-12-30-zcash-public-money-shown-as-private-payment.md), https://explorer.bitcoinuniverse.io/zcash/tx/617c53c61d35aba81afd928a2ca8a082d2f600284a707fc044a1ecb1153e17cb
