# Explorer outage of 2026-12-24, relay data and missing routes

STATUS: in review
OWNER: Explorer feature session (mempool-feature)
UPDATED: 2026-12-24T01:30Z
DONE: Causes found and fixes tested for the fee and address outage. Relay data now works without the node's private peer list. Four documented routes that answered 404 now exist.
NEXT: After #233 merges: fee fix, #255, #256 and this branch into develop with full CI. Codex deploys. Then prove fees stay up, check relay data live, and run the address load test once #256 is live.
BLOCKER: Waits for #233.
REF: Part of `explorer-bitcoinuniverse-io-product-evolution.md`. Branches `fix/slow-mempool-reads`, `fix/fulcrum-hang-recovery` (#256), `fix/confirmed-transaction-reads` (#255), `fix/relay-partial-and-block-routes`.

## Outage, 2026-12-24 UTC

| Time | Observed |
|---|---|
| 00:31:56 | Fees answer 503. The mempool count is frozen at 81,921. |
| about 01:01 | The whole Explorer stops answering. |
| 01:02:45 | The backend restarts. |
| 01:18 | The Explorer answers again; fees still 503. |
| 01:20:47 | Fees answer 200. Tip 981369 matches the node. |

- **Fees:** each mempool update waited for the history of replaced transactions to be saved, one disk sync per transaction. With the disk nearly stopped, updates stopped too. #233 saves beside the update; `fix/slow-mempool-reads` syncs once per save and ends a stuck backend by signal.
- **Addresses:** an abandoned address read keeps running in electrs and every retry starts another. The indexers owner found 176 abandoned connections at 01:16:41. #256 shares one read per address, at most four at once.
- **Disk:** the indexers owner limited electrs reads and raised the disk journal's priority at 01:16:47. That is their change and stays theirs.

- **Restart after a stuck disk:** production's backend service has `Restart=always`, 10 s delay (confirmed by Codex, 01:31:33). Four throwaway services with that policy ran the real history, lock and exit code. With all file workers stuck, the signal exit restarted by itself with the whole history. The old exit after an uncaught error stayed until the disk was released, so it now uses the signal too. Limit: the stand-in used a blocked pipe. A real disk sync cannot be interrupted, so Linux may still finish the one in progress before the process ends.

## Relay data

`/api/v1/intelligence/relay/*` answers 503 because the node's RPC relay refuses `getpeerinfo` (403, shown by `/api/v1/node/overview`). Decision by Codex: the call stays private.
The backend now returns what it can verify without the list: software version, lowest relay fee, connection count and the transactions seen arriving and leaving. Counts that need the list are null and `peer_list` says why. No peer address is returned.

## Routes

Compared the documented Bitcoin routes with those the Electrum backend registers. These were documented but answered 404:

| Route | Now |
|---|---|
| `/block/:hash/txid/:index` | Added |
| `/block/:hash/status` | Added |
| `/tx/:txid/raw` | Added |
| `/tx/:txid/outspend/:vout` | Added |
| `/tx/:txid/merkleblock-proof` | Still missing |
| `/address/:address/txs/chain`, `/address/:address/txs/mempool` | Still missing; wait for #256, which changes address reads |
