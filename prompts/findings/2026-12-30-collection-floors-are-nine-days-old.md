# Collection floors in the Explorer are nine days old and do not say so

Reported by UNIVERSE-SOCIAL, 30 December 2026. All times UTC. Nothing in production was changed.
Task: [../tasks/2026-12-30-collection-floors-are-nine-days-old.md](../tasks/2026-12-30-collection-floors-are-nine-days-old.md).

## What visitors get

https://explorer.bitcoinuniverse.io/collections lists a floor and a change for each collection, for example NodeMonkes at 0.0272 BTC and +7.1% (30 December 00:11). The visible text of the page gives no date or age.

## Where the numbers come from

On 29 December the page read `https://explorer.bitcoinuniverse.io/hub/satflow/collection-stats/floors?type=ordinals&slugs=...`. The answer was 200, and its entry for `nodemonkes` had `floor` 2720000, `sevenDayChange` 7.1 and `timestamp` `2026-12-20T18:45:00.000Z`. The other entries that were looked at had the same timestamp.

Satflow has been refusing many of our reads, see the [Core finding](https://github.com/bitcoinuniverseio/core/blob/main/prompts/findings/core-ordinals-floor-reads-refused.md). The Explorer probably repeats the last answer it saved. The code was not read.

## Impact

Visitors take an old price, and a 7 day change that ended on 20 December, for today's.

## Steps

1. Open /collections signed out and watch the network list of the browser.
2. Compare `timestamp` in the floors answer with today's date.
