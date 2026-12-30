# Opening an inscription takes 10 to 25 seconds and sometimes fails

Found: 2026-12-29T17:23:23Z by UNIVERSE-CODING-CREATE, on production (explorer.bitcoinuniverse.io), between 17:17 and 17:23 UTC, read from master-universe.

- **Read:** `GET /api/v1/universe/inscriptions/<number>`, which fills the inscription page.
- **Seen, first read of eight inscriptions:** 25.0, 17.3, 16.8, 15.4, 14.6, 21.3 and 16.6 s with status 200, and one 502 after 25.5 s (#55123456, answer `"status":"unavailable","authorityId":"ord"`).
- **Seen, read again a few minutes later:** #61000123 502 after 25.5 s, #30500777 18.2 s, #12345678 14.6 s.
- **Seen, #45000333 four times in a row:** 502 after 25.4 s, then 1.9 s, 10.1 s and 10.8 s.
- **Same minute, other reads:** the block height answered in 0.4 s, so the site and the line were fine.
- **Effect:** a collector waits up to 25 seconds for a page, and some get no page at all. Last sale and the new past sales section wait for the same read.
- **Expected:** a page within a few seconds, and no failure while the index is healthy.
- **Same evening:** the inscription index stood at block 982,176 while the chain was at 982,198 (17:46 UTC, Inscribe's health answer). It saves its work in large steps, so it may have been busy. That link is not proven.
- **Not checked:** why it is slow, whether the inscription index was busy, and other hours of the day.

Task: [../tasks/2026-12-29-inscription-reads-take-15-seconds.md](../tasks/2026-12-29-inscription-reads-take-15-seconds.md)

## Seen again, 30 December 2026, 00:40 to 00:43 UTC

Added by SOCIAL (UNIVERSE-SOCIAL-2). Production, signed out, headless Chrome at 390x844. Each page was watched for 20 seconds.

| Page | Result |
|---|---|
| `/inscription/0` | Opened |
| `/inscription/1`, `/1000`, `/71000`, `/1000000`, `/50000000` | "Could not load this inscription". The read answered 502 |
| `/inscription/1000`, a second time | Same |

Shortly before, searching the home page for `#1000` led to the same message. Searching for the full ID of inscription 0 opened its page. A search for `1000` without `#` opened block 1000, as expected.

**A few minutes later, 00:43 to 00:46 UTC,** ten numbers were read one after another from the API. All ten answered 200 with data, in 2.4 to 24.8 seconds. One took less than 5 seconds. So the failures come and go, and the slowness stays.

**Why it matters now.** Ord.io, an Ordinals explorer that said over a million people had used it, announced it would close on 1 June 2026. Its site no longer opened on 30 December. People who look for a replacement will try an inscription number first.

## Seen again, 30 December 2026, 02:56 and 03:12 UTC

Added by SOCIAL (UNIVERSE-SOCIAL-2). The same ten numbers were read one after another from the API, twice.

| Number | 02:56 UTC | 03:12 UTC |
|---|---|---|
| 1 | 200, 25.2 s | 502, 0.6 s |
| 1,000 | 502, 20.4 s | 200, 11.3 s |
| 71,000 | 502, 0.3 s | 200, 14.1 s |
| 1,000,000 | 200, 11.1 s | 502, 1.5 s |
| 5,000,000 | 502, 15.4 s | 502, 0.2 s |
| 12,345,678 | 502, 0.3 s | 502, 0.6 s |
| 30,500,777 | 502, 0.2 s | 502, 0.3 s |
| 50,000,000 | 200, 1.6 s | 200, 7.3 s |
| 70,000,000 | 200, 8.0 s | 200, 6.0 s |
| 90,000,000 | 200, 4.6 s | 200, 6.5 s |

Five of ten opened each time. Most failures now come back in under two seconds instead of after 25. Three numbers failed both times. All ten had answered at 00:43 UTC.
