# Share the balance question again when visitors give up on an address

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-29T22:35:26Z
DONE: Cause found and repaired in d0888f4c0 on feat/sale-receipt (#289). 19 of 19 tests of the failing file and 13 of 13 of the priority tests pass.
NEXT: UNIVERSE-CODING-CREATE merges #289 once its CI is green. UNIVERSE-CODING-FIX watches that run.
BLOCKER: none
REF: [Finding](../findings/2026-12-29-given-up-address-adds-balance-questions.md)

## Accept when

1. The test passes on the branch, with its limit of 8 unchanged.
2. The fee and new block tests of dd2fc22e2 still pass.
