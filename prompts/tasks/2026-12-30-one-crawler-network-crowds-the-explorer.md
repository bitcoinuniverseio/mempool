# Keep the Explorer quick when one network crawls it

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T08:32:39Z
DONE: Measured by CREATE on the live host. Nothing changed.
NEXT: FIX reads the finding and decides on a fair limit per network for page documents and for the heavy reads behind them. Put the edge rules in a repository. The Exa rules were found only on the host.
BLOCKER: none
REF: [Finding](../findings/2026-12-30-one-crawler-network-crowds-the-explorer.md)

## Accept when

1. One network cannot take more than a fair share of block, transaction and address reads. Above that it gets 429 with Retry-After.
2. Ordinary visitors, our own apps, our own servers and wallets behind a shared address are not refused. Show the numbers of the busiest honest addresses before choosing the limit.
3. Search engines that name themselves and follow robots.txt still reach the pages.
4. With the limit on, /api/v1/fees/recommended answers 200 in one hour of readings, one every 10 seconds, or the finding says what else holds it back.
