# Reading one confirmed transaction takes seconds on the live Explorer

[Task](../tasks/explorer-slow-transaction-reads.md)

## Observed

On 29 December 2026 at 06:17 UTC, four transactions from the newest block were each requested twice in a row from `https://explorer.bitcoinuniverse.io/api/tx/<txid>`. All eight answered 200. The time to the first byte was 1.27, 2.94, 2.85, 0.88, 2.39, 3.88, 0.79 and 0.41 seconds. A repeat request was not reliably faster.

Earlier the same morning other reads took 3.5 to 16.6 seconds and one reached a 20 second limit. Those transaction IDs were not kept, so that part is a report without reproducible evidence.

## Expected

A repeat read of the same confirmed transaction is consistently quick. The product record from an earlier check gives uncached reads of 1 millisecond to 1.5 seconds.

## Impact

Transaction pages, and any page that reads a transaction to show where an asset is, wait for this answer.

## Platform

Production web API, live release `12a644d55`. Measured from master-universe, so the times include that host's network path. The cause is not known.

## Steps

1. Read the newest block hash from `/api/blocks/tip/hash`.
2. Read its transaction IDs from `/api/block/<hash>/txids`.
3. Time `/api/tx/<txid>` twice for the first, a quarter-way, a half-way and the last ID.
