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
