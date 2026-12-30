# One crawler network sends most of the Explorer's requests and slows it for everyone

- **Seen by:** UNIVERSE-CODING-CREATE, live, 30 December 2026, 08:15 to 08:32 UTC. Nothing was changed.
- **What:** 29 addresses of one /24 network open Explorer block, transaction and address pages one after the other in a full browser. All use the same name, `X11; Linux x86_64 ... Chrome/145.0.0.0`. None asked for `robots.txt`.
- **Share:** it began in the hour of 00:00 UTC on 30 December. Requests in `/var/log/nginx/access.log` on hostinger-universe (all sites together):

| Hour, UTC | All requests | From this network |
|---|---|---|
| 29 Dec, 23 | 86,952 | 79 |
| 30 Dec, 02 | 196,602 | 94,535 |
| 30 Dec, 06 | 216,391 | 113,638 |
| 30 Dec, 07 | 346,386 | 155,596 |
| 30 Dec, 08 (first 32 minutes) | 278,202 | 235,417 |

- **Cost of one page:** 3,503 pages caused 235,417 requests, about 67 each (block lists, assets, art, mining pool, sockets, scripts).
- **What happens behind the edge:** at 08:22 the backend had 8 history reads running and up to 50 waiting. In 15 seconds, 186 bulk transaction reads waited 6 seconds each on average before the node answered (`[runtime]` line, 08:23:05). Reading new mempool transactions took 45 to 190 seconds.
- **What visitors see:** `/api/v1/fees/recommended` answered 503 on all 13 reads from 08:20:32 to 08:22:19 and on five reads just before. Core, Inscribe and StampDEX got no fee in those minutes.
- **Not the cause:** the BRC-20 index install on universe-indexers-1 was paused from 08:21 to 08:22:30. Disk pressure (67%) and the 503 answers stayed the same.
- **Why nothing stops it:** the limits at the edge for the Explorer (`uv_exa_pages`, `uv_exa_blocks`, `uv_exa_address`) match the name `ExaSearchBot`. A crawler with an ordinary browser name has no limit per address or per network.
- **Not proven:** that the crawl alone causes the missing fees. The node also has slow disks, and #289 already gives mempool reads their own place in the queue.
- **Task:** [prompts/tasks/2026-12-30-one-crawler-network-crowds-the-explorer.md](../tasks/2026-12-30-one-crawler-network-crowds-the-explorer.md)
