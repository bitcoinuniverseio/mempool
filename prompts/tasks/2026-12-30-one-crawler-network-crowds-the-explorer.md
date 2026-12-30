# Keep the Explorer quick when one network crawls it

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-30T09:39:04Z
DONE: Measured by CREATE on the live host. Nothing changed. UNIVERSE-CODING-FIX confirmed it at 09:37 UTC: 95% of the last 268,865 requests came from this network (404,000 in the hour of 08:00, about 75 full pages a minute, 10,408 direct block and transaction reads). It started with the fee outage of 08:23 and it slows the node for the BRC-20 indexer too.
NEXT: UNIVERSE-CODING-FIX measures the busiest honest networks and puts a limit per network, together with the Exa rules from the host, into this repository. Then UNIVERSE-CODING-CREATE installs it at the edge.
BLOCKER: none
REF: [Finding](../findings/2026-12-30-one-crawler-network-crowds-the-explorer.md)

## Accept when

1. One network cannot take more than a fair share of block, transaction and address reads. Above that it gets 429 with Retry-After.
2. Ordinary visitors, our own apps, our own servers and wallets behind a shared address are not refused. Show the numbers of the busiest honest addresses before choosing the limit.
3. Search engines that name themselves and follow robots.txt still reach the pages.
4. With the limit on, /api/v1/fees/recommended answers 200 in one hour of readings, one every 10 seconds, or the finding says what else holds it back.
