# Keep the fee histogram speed test from failing on a busy host

STATUS: pending
OWNER: none
UPDATED: 2026-12-29T20:42:05Z
DONE: Seen once in CI, and passed when run again by hand. Nothing was changed.
NEXT: UNIVERSE-CODING-FIX decides how the speed is proven without elapsed time on a shared host, and keeps a check that catches a slow algorithm. The same for the order of calls in `rpc-priority.test.ts`.
BLOCKER: none
REF: [Finding](../findings/2026-12-29-fee-histogram-speed-test-fails-on-busy-host.md)

## Accept when

1. Both tests pass at a host load above 50.
2. A histogram that sorts or scans needlessly still fails a check.
