# Explorer: Bitcoin payment pages sometimes take up to 20 seconds to show anything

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

## Expected

A payment shows its amount and status within a few seconds, every time.

## Impact

Looking up a payment is the first thing people try on an explorer. We are holding our suggestion to outside lists until this is steady.

## Steps

1. Open a payment from a recent block in a new browser session and time how long "Loading transaction" stays.
2. Request `/api/tx/<txid>` for it several times, a few seconds apart.
