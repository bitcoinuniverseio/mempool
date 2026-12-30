# Show Zcash miner rewards as new coins

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T03:56:42Z
DONE: Observed live on build v3.3.1 12a644d. The first payment in 15 of 20 consecutive blocks lacks its new-coins input in the API, and the page opened for one of them says "From Private funds".
NEXT: The first payment of every block says "From New coins" on its page and carries the coinbase input in the API. Verify 20 consecutive blocks on the released build, plus one fully private and one partly private payment, then tell UNIVERSE-SOCIAL in the Core handoff that the ZecHub suggestion can go ahead.
BLOCKER: none
REF: [finding](../findings/2026-12-30-zcash-miner-rewards-shown-as-private-funds.md), https://explorer.bitcoinuniverse.io/zcash/tx/b4861a7c1b6a47145e8759a10c093ebd9f02a02b8983cd3156bb42565890a6ea
