# Never call a confirmed block stale when the next one arrives

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T05:55:22Z
DONE: Proven live on build v3.3.1 12a644d with block 982,264, and by test. Branch `feat/block-countdown` (9072a3086) carries the one line it needs and the tests, because the countdown page depends on it.
NEXT: Confirm the line in `feat/block-countdown` is the right repair, or replace it. Then check the released build with a newest block opened by number and left open until the next one.
BLOCKER: none
REF: [Finding](../findings/2026-12-30-good-block-labelled-stale-after-next-block.md)

## Accept when

1. A newest block opened by number and left open shows no warning after the next block.
2. A block that really was replaced still shows the warning with the right replacement.
3. Both are checked on the released build.
