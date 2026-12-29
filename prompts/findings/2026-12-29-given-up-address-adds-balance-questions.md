# Visitors who give up on an address add questions to the index again

- **App:** Explorer backend, branch `feat/sale-receipt` (pull request #289), at c0e2a0a8b and 156e62e51. Not in develop and not live.
- **Seen:** 29 December 2026, [CI run 52572863687](https://github.com/bitcoinuniverseio/mempool/actions/runs/52572863687), and every time by hand (3 of 3): `backend/src/__tests__/outage-routes.integration.test.ts:206`, "visitors who give up on an address and ask again do not add a balance question each time". The index gets 10 questions, and at most 8 are allowed.
- **Works on:** bd6caaa75 (pull request #279), 2 of 2 on the same host. So it came with the pull requests that were merged into the batch after it. The only server code that differs between the two is from dd2fc22e2 (#281, #284, keep fees while the node is slow): `jsonrpc.ts`, `rpc-priority.ts`, `main-loop-failures.ts`, `index.ts` and `blocks.ts`.
- **Expected:** a visitor who reloads a slow address page shares the question that is already running.
- **Why it matters:** the index is slowest when many people reload. Extra questions make that worse.
- **Cause:** #281 keeps one connection to the node free for new blocks. It did so in every pool, also in the small one of the address pages, which the update loop never uses. With one connection less, visitors reached the index in more waves, and each wave asked for the balance again.
- **Repair:** d0888f4c0 on `feat/sale-receipt`. Only the pool of the update loop keeps a connection free.
- **Task:** [prompts/tasks/2026-12-29-given-up-address-adds-balance-questions.md](../tasks/2026-12-29-given-up-address-adds-balance-questions.md)
