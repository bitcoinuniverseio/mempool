# Package tester cannot check anything on the live site

STATUS: pending
OWNER: unassigned (backend)
UPDATED: 2026-12-23T08:17Z
DONE: Reproduced on the live site. No code changed.
NEXT: Find out why the node's decoderawtransaction call fails in production and restore it. Then redesign /tools/package around one answer: would this be accepted?
BLOCKER: Backend or node access, which is outside the design task.
REF: backend/src/api/mempool-intelligence/package-service.ts, $simulate

## Evidence

On 2026-12-23 between 08:16 and 08:20 UTC, POST /api/v1/mempool/simulate answered 503 for five requests, each holding the raw hex of one payment from the live recent list: "The node decoder is unavailable; transaction validity is unknown."

That message covers every decode error except code -22, so it does not show the underlying cause.
