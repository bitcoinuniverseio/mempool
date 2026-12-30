# Keep Bitcoin fees available when the node's request queue is full

STATUS: pending
OWNER: none
UPDATED: 2026-12-29T06:13:36Z
DONE: Direct cause of the long outages measured: the node rejects calls because its request queue is full.
NEXT: Find which client fills the queue and what blocks the node's threads, then reproduce it on an isolated node.
BLOCKER: none
REF: ../findings/2026-12-29-explorer-fees-503-node-queue-full.md

## Requirements

- One busy client cannot make the node reject the Explorer's fee and mempool calls.
- Fees never show an old value as current. If the last good value is shown, its age is shown too.
- Decide whether 503 for a few seconds after each block is intended. If not, close that gap.
- Verify on the released revision through at least one new block and one period with heavy indexer load.
- A larger node queue alone is not proof of a fix: some calls already got no answer in time.
