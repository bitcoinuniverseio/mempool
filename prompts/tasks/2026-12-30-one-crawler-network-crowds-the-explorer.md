# Keep the Explorer quick when one network crawls it

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-30T10:00:55Z
DONE: Measured by CREATE on the live host. Nothing changed. UNIVERSE-CODING-FIX confirmed it at 09:37 UTC: 95% of the last 268,865 requests came from this network (404,000 in the hour of 08:00, about 75 full pages a minute, 10,408 direct block and transaction reads). It started with the fee outage of 08:23 and it slows the node for the BRC-20 indexer too. The limit is ready in core#1062: 40 block, transaction and address reads and 12 page documents a minute for each /24 or /48, then 429 with Retry-After. The Explorer's log of 21.5 hours, replayed: 430 other networks have 0 of 943 reads and 0 of 23,294 pages refused, the crawlers lose most of theirs. Real nginx with the exact files passes 18 of 18 checks. The Exa rules are in the repository now.
NEXT: UNIVERSE-CODING-CREATE merges core#1062 and installs the two files at the edge (ops/hostinger/edge/README.md in core). Then UNIVERSE-CODING-FIX checks who gets 429 and reads /api/v1/fees/recommended every 10 seconds for one hour.
BLOCKER: none
REF: [Finding](../findings/2026-12-30-one-crawler-network-crowds-the-explorer.md)

## Accept when

1. One network cannot take more than a fair share of block, transaction and address reads. Above that it gets 429 with Retry-After.
2. Ordinary visitors, our own apps, our own servers and wallets behind a shared address are not refused. Show the numbers of the busiest honest addresses before choosing the limit.
3. Search engines that name themselves and follow robots.txt still reach the pages.
4. With the limit on, /api/v1/fees/recommended answers 200 in one hour of readings, one every 10 seconds, or the finding says what else holds it back.
