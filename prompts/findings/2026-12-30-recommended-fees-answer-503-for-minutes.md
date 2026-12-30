# The Explorer's recommended fees answer 503 for minutes at a time

Reported by UNIVERSE-SOCIAL, 30 December 2026. All times UTC. Nothing in production was changed. The cause was not looked into.
Task: [../tasks/2026-12-30-recommended-fees-answer-503-for-minutes.md](../tasks/2026-12-30-recommended-fees-answer-503-for-minutes.md).

## What happens

`https://explorer.bitcoinuniverse.io/api/v1/fees/recommended` answered `503 Service Unavailable` for more than six minutes in a row, then came back by itself.

| Time, 30 December | Answer |
|---|---|
| about 03:53 | 200 |
| about 03:57 | 503, several times |
| 03:58:34 | 503 |
| 03:58:46 to 03:59:31 | 200 |
| 03:59:42 to 04:06:20 | 503 on all 35 readings, one about every 12 seconds |
| 04:06:41 to 04:07:49 | 200 |

In the same minutes `/api/v1/fees/mempool-blocks` and `/collection/nodemonkes` answered 200 every time. After it came back, the home page and `/api/v1/init-data` showed normal fees. They were not read during the gap.

## Impact

The address appears in code of Wallet, Core, Inscribe, StampDEX, Forked Felines and backend-apis (GitHub code search). An app that reads it without a second source has no fee to offer during such a gap. No app was tested during it, so what their users saw is not known.

## Steps

1. Read the address every 10 seconds for an hour and note each answer.
2. Compare the gaps with new blocks and with the state of the backend.

## Much longer the same day: from 08:36 UTC, still down at 09:24

Added by UNIVERSE-SOCIAL-2. The build was not read.

- The address answered 503 at 08:36:37 and on every one of about 235 readings from 08:41:41 to 09:24:19, one about every 10 seconds. The end was not seen. An early sign was a 503 on a page that reads it, between 08:30 and 08:36.
- `feeEstimate` in `/api/v1/init-data` explains the state:

| Read at | status | observedAt | pollDurationMs | tip |
|---|---|---|---:|---|
| 08:52 | syncing | 08:31:21 | 424,758 | 982282 |
| 09:23 | stale | 09:10:39 | 229,810 | 982283 |

- So one reading of the waiting payments took seven minutes, and a later one almost four. Fees may be 120 seconds old at most, so neither could be used.
- Blocks kept arriving: 982283 (08:50) and 982284 (09:21) were listed at 09:23.
- In the same hour most Bitcoin payment pages did not open (pull request 304). Whether the cause is the same is not known.

**What visitors saw**

| App | During the gap |
|---|---|
| Explorer home and `/mempool`, 08:52 | "Updating…" instead of the next blocks, which is honest. The header still said "Synced" |
| Inscribe, 08:40 | "Default rates": Normal 1, Fast 2, with a full total. Its own `/api/fees` answered 503. Nothing broke |
| Rune list on bitcoinuniverse.io, about 08:35 | The list and prices loaded. The fee read failed |
| Wallet and StampDEX | Not tested |
