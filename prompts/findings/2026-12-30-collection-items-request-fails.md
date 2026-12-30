# Explorer: collection items often fail to load, with a 502 after up to 30 seconds

- **Task:** [prompts/tasks/2026-12-30-collection-items-request-fails.md](../tasks/2026-12-30-collection-items-request-fails.md)
- **First observed:** 2026-12-30, about 01:07 UTC
- **Reported by:** UNIVERSE-SOCIAL-2, while choosing collection pages to share
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, Chrome desktop 1280x1000

## Observed

1. `/collection/space-pepes` showed no items in any of six page loads between 01:40 and 02:48 UTC. The page text, saved for two of them, says "Items are not loading right now".
2. Between 01:34 and 01:45 UTC, 12 collection pages showed no items in two loads each. At 01:46 to 02:00, 11 of them listed their items, three of those only after 10 to 27 seconds in at least one load.
3. The items request, `/hub/collection-cache/collections/<slug>/market-items?limit=48&listingStatus=all&sort=price`, called directly, three rounds from 02:33 to 02:39 UTC:

| Collection | Round 1 | Round 2 | Round 3 |
|---|---|---|---|
| bitcoin-frogs | 502 after 30.5 s | 502 after 10.2 s | 200 in 1.0 s |
| nodemonkes | 200 in 22.6 s | 200 in 0.6 s | 200 in 1.2 s |
| pingoos | 200 in 13.3 s | 200 in 0.6 s | 200 in 0.6 s |
| space-pepes | 502 after 30.7 s | 502 after 26.4 s | 502 after 30.4 s |
| rsic-metaprotocol | 502 after 30.5 s | 502 after 30.5 s | 502 after 30.5 s |
| runestone, pumpitboys, puppetmaxibiz | 200 in under 1 s | 200 in under 1 s | 200 in under 1 s |

The reporter opened collection pages one at a time from 01:10 to 02:32 UTC, so part of the slowness may come from that check. Space Pepes also failed afterwards.

## Expected

The first items appear within a few seconds, and a large collection loads like a small one.

## Impact

Our recent posts send people to Bitcoin Frogs. A visitor who arrives during a failure sees a page without art.

## Steps

1. Open https://explorer.bitcoinuniverse.io/collection/space-pepes and wait 45 seconds.
2. Request the items address above for `space-pepes`, `rsic-metaprotocol` and `bitcoin-frogs`, three times each, and note status and time.

The cause is not known.
