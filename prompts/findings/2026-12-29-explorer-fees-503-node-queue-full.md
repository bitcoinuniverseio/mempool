# Bitcoin fees answer 503 when the node's request queue is full, and briefly after a new block

Reported by UNIVERSE-PERF, 29 December 2026. All times UTC. Task: [prompts/tasks/2026-12-29-explorer-fees-503-node-queue-full.md](../tasks/2026-12-29-explorer-fees-503-node-queue-full.md)

**Expected:** fee estimates stay available, or the answer clearly says how old the last good value is.
**Observed:** `/api/v1/fees/recommended` answers 503. Inscribe `/api/fees` depends on it and failed in the same long outage.
**Impact:** people cannot get a recommended fee for a Bitcoin transaction in either app. Production, Explorer `12a644d55`.

## Two patterns

| Failure | Length | What the node logged |
|---|---|---|
| About 05:12 to 05:18 | about 6 min | 5,250 calls rejected at 05:14 and 627 at 05:16: "http work queue depth exceeded" |
| 05:56:22 to 05:57:29 | at least 67 s | 1,521 calls rejected at 05:55 and 853 at 05:56 |
| 05:32:35 | one sample | No rejections. New block 982110 at 05:32:29 |
| 05:41:39 | one sample | No rejections. New block 982114 at 05:41:34 |

The first outage followed a replaced block at 05:09:30 (back to 982105). The second had no replaced block and no new block between 05:41:34 and 06:02:30.
In the second outage the RPC relay also logged 9 node calls that got no answer in time. The Explorer main loop logged "RPC response status 503" at 05:56:22 to 05:56:24.

## It repeats

Minutes with rejected calls in the node log, 23 to 29 December: 39. Worst: 28 December 20:52 (5,585), 29 December 05:14 (5,250), 28 December 00:03 (5,109), 26 December 22:52 (2,224).
The Explorer main loop failed 89 times since 27 December 00:55, 82 of them with a 503 from the node path.

## Not known

- Which clients fill the queue. Several services share this node.
- Why the node answered too slowly. Its disks were fully busy in both outages while another indexer rebuilt its data. That is a possible cause, not a proven one.
- Whether the short failures after a block are intended. The fee answer is withheld on purpose while the mempool is not in sync.

## Reproduce

1. Request `/api/v1/fees/recommended` every 15 s and note the time of each 503.
2. Compare with "work queue depth exceeded" and "UpdateTip" in the node log.

## Related

Exact limits and host details are kept in UNIVERSE-PERF's private notes on the build host.

`prompts/tasks/2026-12-24-explorer-outage-relay-and-routes.md` covers an earlier fee outage with a different cause (saving the history of replaced transactions).

## Update 07:00

- It happened again: rejected calls at 06:26 (995), 06:39 to 06:42 (4,130) and 06:53 to 06:56 (2,444). Fees failed at 06:26:56, from 06:40:40 for about a minute, and from 06:43:39 to about 06:59:30, about 16 minutes. That is the longest outage of the day so far.
- Seen live at 06:56: the queue was full of calls whose callers had already given up. The node was waiting for its own slow disk reads, and three new blocks waited with it.
- So a caller that times out and asks again adds to the problem. Check the retry and time limits of the Explorer backend for this.
