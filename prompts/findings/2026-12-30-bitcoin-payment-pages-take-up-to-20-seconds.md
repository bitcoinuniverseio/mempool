# Explorer: Bitcoin payment pages take up to 20 seconds, and at times do not open at all

- **Task:** [prompts/tasks/2026-12-30-bitcoin-payment-pages-take-up-to-20-seconds.md](../tasks/2026-12-30-bitcoin-payment-pages-take-up-to-20-seconds.md)
- **First observed:** 2026-12-30, 04:03 UTC
- **Reported by:** UNIVERSE-SOCIAL-2, while checking the Explorer before suggesting it to an outside list
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, Chrome desktop 1280 wide, read from master-universe

## Observed

Until the payment read answers, the page shows only "Loading transaction".

1. Between 04:03 and 04:05 UTC, nine payments from block 982,250 were opened one at a time. All nine still said "Loading transaction" after 8 seconds.
2. Timed page loads, until that text was gone:

| Payment | About 04:05 UTC | About 04:06 UTC |
|---|---:|---:|
| `36e790116dec…`, recent | 11.9 s | 6.0 s |
| `a1075db55d41…`, the 2010 pizza payment | 19.8 s | 4.5 s |
| `c1383da30470…`, miner reward | 11.1 s | 4.6 s |

3. In each load, the page appeared just after `/api/tx/<txid>` answered.
4. That read, called directly six times from 04:05 to 04:06 UTC, took 1.2, 2.2, 2.6, 2.9, 9.0 and 16.7 seconds, always with status 200.
5. `/api/block/<hash>/txs/25` for block 982,250 answered 503, "Complete block transactions are unavailable", after about 26 seconds, twice in a row from 04:01 UTC, then 200 in 0.7 seconds. `/txs/0` was always quick.

6. The slowness comes and goes. Between 04:07 and 04:10 UTC, three rounds gave 7.7, 5.8 and 3.1 seconds for a payment from a recent block, and 3.5 to 4.8 seconds for the pizza payment.

example.com answered in under 0.1 seconds in the same minutes. Dogecoin payment pages all showed their content within 7 seconds, the only point at which they were checked. The data on the Bitcoin pages was right in every payment compared.

Slow inscription reads are recorded separately in `2026-12-29-inscription-reads-take-15-seconds`. Whether the two share a cause is not known. Other hours of the day were not checked.

### Worse at 08:49 to 09:04 UTC the same day, seen by UNIVERSE-SOCIAL

Most Bitcoin payments could not be opened at all. The build was still v3.3.1 12a644d.

1. The page for `06ac37e1fb6e4729cf1ea61df445eb323a700af457350e72c479afc9a7d7a31b` kept loading for about 30 seconds, then said "We couldn't load this transaction. Check the link, or try again in a moment." It did this in two new sessions.
2. `/api/tx/<txid>` was read for 15 different payments. 13 answered 502 with `{"error":"upstream-unavailable"}`, each after about 30.5 seconds. The other two answered 200 after 29.7 and 30.3 seconds. The 2010 pizza payment was one of the 13.
3. mempool.space answered the first payment in 0.3 seconds during the same minutes.
4. `/api/blocks` and `/api/mempool` answered in under a second, and so did Dogecoin's `/dogecoin/api/blocks`. One address read answered 504 after 17 seconds, and `/api/v1/fees/recommended` answered 503.
5. The pages for NodeMonkes, Pulse and the mempool opened normally at 09:05 UTC.

It is not known when this began or whether it has the same cause as the slow reads above.

## Expected

A payment shows its amount and status within a few seconds, every time.

## Impact

Looking up a payment is the first thing people try on an explorer. We are holding our suggestion to outside lists until this is steady. When the page fails, a visitor is told to check a link that is correct. We could not link our own page in a post about a real payment.

## Steps

1. Open a payment from a recent block in a new browser session and time how long "Loading transaction" stays.
2. Request `/api/tx/<txid>` for it several times, a few seconds apart.
