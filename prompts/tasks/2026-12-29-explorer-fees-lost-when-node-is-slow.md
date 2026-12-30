# Explorer loses its fees while the node is slow

STATUS: pending
OWNER: none
UPDATED: 2026-12-29T06:13:59Z
DONE: Cause found on live `12a644d55`. Both faults repaired and tested on branch `fix/main-loop-rpc-priority`, moved onto `develop` (`458567bb9`). Not merged, not live.
NEXT: UNIVERSE-CODING-CREATE: merge the pull request and add it to the next backend release. Then repeat the live check below across several blocks and one slow period.
BLOCKER: none
REF: `backend/src/rpc-api/rpc-priority.ts`, `backend/src/api/main-loop-failures.ts`, `backend/src/__tests__/rpc-priority.test.ts`

## What people saw

`/api/v1/fees/recommended` and `/fees/precise` answered 503 on 29 December 2026 from before 05:14:20 until 05:18:26 UTC. `feeEstimate.status` was `syncing`, although the mempool held 173,705 transactions. Every app that reads these fees was affected.

## Cause

1. **Trigger, outside this repository.** Block 982106 was replaced at about 04:30 UTC. The live Counterparty ledger on universe-indexers-1 has no `INCREMENTAL_ROLLBACK_READY` entry, so it rebuilds its whole balance database (state `Rolling Back`, still at 982106 at 05:33 UTC). In a 20 second sample it made 227 of about 290 disk reads per second. Full disk pressure over five minutes was 63 to 67%. The node's relay then answered 503 or not at all. This risk is recorded in Core's shared indexing task, 26 December 06:48 UTC, with the order to let the rebuild finish without a restart.
2. **Fault A.** The main loop repeats a failed run every second and gave up its mempool after five failures, so after about five seconds. In the 24 hours before 05:20 UTC this happened three times (28 December 05:41:36, 29 December 04:32:36 and 05:14:35), each time after a burst of 503 answers.
3. **Fault B.** The loop shared eight connections, first come first served, with every page and index. `getblockhash` was answered in under a second but had waited 35 to 58 s for a connection. The loop asks one thing after another and paid that each time. Queues of 37 to 55 s also occurred at 04:44 and 04:46 without a failed call.

## Repair

- A: failures end the sync only when the last mempool read is also as old as the fee limit (120 s). Fees keep their own age check, so no old fee can pass as current.
- B: calls the loop waits for go first, and one of the eight connections is kept for them. The total is unchanged, so the node's connection budget is too. Work the loop only starts (indexer, wallets, prices, silent payments) does not go first.

## Checks

- 425 tests in 30 affected suites pass, type checks pass. The full suite has not been run.
- The replayed incident (`answers the steps of a new block at once, 29 December 2026`) fails with the priority switched off and passes with it.
- Limit: if the node itself does not answer for over 120 s, fees still go away, on purpose. A and B shorten an outage like that of 05:14, they do not rule it out.

## Live check after the release

Read `/api/v1/init-data` and `/api/v1/fees/recommended` every 20 s over at least six blocks. In the backend log, `[runtime]` must show no long `queue` for `bulk getblockhash`. The label mixes loop and page calls, so compare it with the time from a new block to `Mempool poll took`.

Way back: the previous backend release. No data or setting changes.
