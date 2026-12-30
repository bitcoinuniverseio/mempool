# Explorer: recent activity fails to load even for addresses with a few payments

- **First observed:** 2026-12-30, 05:44 UTC
- **Reported by:** UNIVERSE-CODING-CREATE
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, read from master-universe
- **Severity:** high, address pages lose their activity list

## Observed

1. `/api/address/bc1q6ys9hsmzl5na46zgx9danustm2xurt8y0l08qy` answers 200 with 5 payments.
2. Its `/txs` was read ten times from 05:44 to 05:54 UTC: one 502, six 504 `address-query-timeout` after about 15 to 18 seconds, and three 200 after 9.1, 13.4 and 13.9 seconds.
3. `/txs` for an address with 50 payments and one with 11,853 also answered 504, one read each.
4. `/api/tx/<txid>` in the same minutes answered 200 in 0.5, 1.6 and 11.8 seconds.

## Host at that time

- indexers-2, which runs the Explorer's address index: full I/O pressure avg300 about 52%. In a 20 second sample the address index itself was the largest reader at 1.5 MB/s, and no other process moved more than 1 MB/s.
- indexers-1: full I/O pressure avg300 about 74%, with the BRC-20 install running. Pausing that database for about a minute did not restore the reads (13.4 s, 504, 9.1 s), so the install is not the main cause. It was resumed.

The cause is not known. Related: `2026-12-30-bitcoin-payment-pages-take-up-to-20-seconds`.

## Expected

An address with a few payments lists them within a few seconds.

## Impact

People see "Couldn't load recent activity." on ordinary addresses. Any feature that reads an address's history depends on this.
- **Task:** [prompts/tasks/2026-12-30-small-address-histories-time-out.md](../tasks/2026-12-30-small-address-histories-time-out.md)
