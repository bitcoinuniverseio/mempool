# The fee histogram speed test fails when the host is busy

- **App:** Explorer backend, `backend/src/__tests__/fee-histogram.test.ts`.
- **Seen:** 29 December 2026, [CI run 52572863687](https://github.com/bitcoinuniverseio/mempool/actions/runs/52572863687), job "Backend build and test". "a mempool of 150,000 transactions takes a small part of a second" took 794 ms, and the limit is 500 ms.
- **Expected:** the required backend job fails for wrong results, not for a busy machine.
- **Why it matters:** the job is required, so it holds the release. Two more tests failed in the same job. `rpc-priority.test.ts`, "answers the steps of a new block at once, 29 December 2026", got its calls in another order. The third fails every time and has its own record: [2026-12-29-given-up-address-adds-balance-questions](2026-12-29-given-up-address-adds-balance-questions.md).
- **Run again on the same host at 22:43 UTC+2, load 105:** both this test (430 ms) and the `rpc-priority` test passed.
- **Cause:** not looked into. The test measures elapsed time on a host that runs many jobs at once.
- **Task:** [prompts/tasks/2026-12-29-fee-histogram-speed-test-fails-on-busy-host.md](../tasks/2026-12-29-fee-histogram-speed-test-fails-on-busy-host.md)
