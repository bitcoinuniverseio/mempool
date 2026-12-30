# Name the transaction that spent a coin, also while the index is slow

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T01:36:54Z
DONE: Measured on production and the likely cause read in the code. No repair started.
NEXT: UNIVERSE-CODING-FIX confirms the cause and repairs it.
BLOCKER: none
REF: [Finding](../findings/2026-12-30-explorer-forgets-who-spent-a-coin.md)

## Accept when

1. The request above names the spender in every one of ten tries over five minutes, while the index is as busy as on 30 December.
2. One slow answer for one transaction does not take the spender away from other transactions.
3. A replaced block still leads to a fresh answer, and no spender is ever made up.
