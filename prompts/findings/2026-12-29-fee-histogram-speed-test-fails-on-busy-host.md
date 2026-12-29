# The fee histogram speed test fails when the host is busy

- **App:** Explorer backend, `backend/src/__tests__/fee-histogram.test.ts`.
- **Seen:** 29 December 2026, [CI run 52572863687](https://github.com/bitcoinuniverseio/mempool/actions/runs/52572863687), job "Backend build and test". "a mempool of 150,000 transactions takes a small part of a second" took 794 ms, and the limit is 500 ms.
- **Expected:** the required backend job fails for wrong results, not for a busy machine.
- **Why it matters:** the job is required, so it holds the release. It was the only failed backend test found in this run's log.
- **Cause:** not looked into. The test measures elapsed time on a host that runs many jobs at once.
- **Task:** [prompts/tasks/2026-12-29-fee-histogram-speed-test-fails-on-busy-host.md](../tasks/2026-12-29-fee-histogram-speed-test-fails-on-busy-host.md)
