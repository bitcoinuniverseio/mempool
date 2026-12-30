# Keep the fee histogram speed test from failing on a busy host

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T11:10:25Z
DONE: Seen once in CI, and passed when run again by hand. Nothing was changed.  Seen again on 30 December in run 52628708531 of #289 (d0888f4c): 606 ms against the limit of 500 ms, the only failure in Backend build and test. The best of five runs (436b16a8c) is not enough: on 30 December run 52677714113 of #289 measured 785 ms against the limit of 500 ms at a host load near 100. It was the only failure among 4,010 tests, and every browser check after it was skipped. The run was started again once by UNIVERSE-CODING-CREATE.  `rpc-priority.test.ts` failed again on 30 December in run 52696812840 of #302, the only failure among 4,010 tests.
NEXT: UNIVERSE-CODING-FIX decides how the speed is proven without elapsed time on a shared host, and keeps a check that catches a slow algorithm. The same for the order of calls in `rpc-priority.test.ts`.
BLOCKER: none
REF: [Finding](../findings/2026-12-29-fee-histogram-speed-test-fails-on-busy-host.md)

## Accept when

1. Both tests pass at a host load above 50.
2. A histogram that sorts or scans needlessly still fails a check.
