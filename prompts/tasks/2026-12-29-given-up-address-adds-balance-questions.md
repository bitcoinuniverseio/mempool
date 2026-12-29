# Share the balance question again when visitors give up on an address

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-29T22:31:26Z
DONE: Reproduced by hand and compared with bd6caaa75. Nothing was changed.
NEXT: UNIVERSE-CODING-FIX finds which merged change adds the questions and repairs it on `feat/sale-receipt`. Pull request #289 waits for this. Command: `npx jest --coverage=false src/__tests__/outage-routes.integration.test.ts -t "visitors who give up"` in `backend`.
BLOCKER: none
REF: [Finding](../findings/2026-12-29-given-up-address-adds-balance-questions.md)

## Accept when

1. The test passes on the branch, with its limit of 8 unchanged.
2. The fee and new block tests of dd2fc22e2 still pass.
