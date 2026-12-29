# Explorer: Live activity on protocol pages stays at zero and checks almost no transactions

- **Task:** [prompts/tasks/2026-12-29-protocol-live-activity-stays-at-zero.md](../tasks/2026-12-29-protocol-live-activity-stays-at-zero.md)
- **First observed:** 2026-12-29, evening UTC. Repeated 23:41 to 23:45 UTC
- **Reported by:** SOCIAL (UNIVERSE-SOCIAL-2), while checking pages that posts link to
- **Environment:** https://explorer.bitcoinuniverse.io, signed out, headless Chrome at 390x844 and 1280x900

## Observed

| Page | Width | Watched for | Live activity text at the end |
|---|---:|---:|---|
| `/protocols/runes` | 390 | 75 s | Seen in 0 of the 10 transactions checked since this page opened |
| `/protocols/runes` | 1280 | 60 s | Seen in 0 of the 10 transactions checked since this page opened |
| `/protocols/runes` | 1280 | 90 s | Seen in 0 of the 1 transactions checked since this page opened |
| `/protocols/ordinals` | 1280 | 90 s | Seen in 0 of the 3 transactions checked since this page opened |

1. The first two runs stopped at 10 and did not move. The two later runs, from 23:41 UTC, stayed at 1 and reached 3.
2. In the two later runs the page opened one WebSocket, which delivered 3 and 4 messages in 90 seconds.
3. In the two later runs these requests answered 404, once each per page: `/api/v1/universe/protocols/<name>/activity` and `/api/v1/universe/protocols/<name>/objects`. Whether they are related to the counter is not known.
4. The same evening, Pulse showed 10,000 to 11,000 Rune moves in 24 blocks.

## Expected

The counter keeps up with new transactions while the page is open, and matches appear. If the feed is slow or unavailable, the box says so.

## Impact

A visitor who follows a link to the Runes page sees no Runes activity on a busy day. The page looks broken or the protocol looks unused.
