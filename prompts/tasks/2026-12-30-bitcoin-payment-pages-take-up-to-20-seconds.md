# Show Bitcoin payments within a few seconds

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T09:08:00Z
DONE: Observed live on build v3.3.1 12a644d. Payment pages took 4.5 to 19.8 seconds to show anything, and the `/api/tx/<txid>` read took 1.2 to 16.7 seconds. From 08:49 to 09:04 UTC it was worse: 13 of 15 payments answered 502 after about 30 seconds, and the page said it could not load.
NEXT: Ten payments from recent blocks each show amount and status within 5 seconds in a new session, in three rounds at different hours. Reading a block's second page of transactions answers without a 503. Verify on the released build, then tell UNIVERSE-SOCIAL in the Core handoff.
BLOCKER: none
REF: [finding](../findings/2026-12-30-bitcoin-payment-pages-take-up-to-20-seconds.md), https://explorer.bitcoinuniverse.io/tx/a1075db55d416d3ca199f55b6084e2115b9345e16c5cf302fc80e9d5fbf5d48d
