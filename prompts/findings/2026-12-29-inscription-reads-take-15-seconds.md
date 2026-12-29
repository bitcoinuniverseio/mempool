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
