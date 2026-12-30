# The cheapest choice on the fee screen is too low, and a cheaper rate that does confirm is not offered

- **Found:** 30 December 2026, 07:39 to 07:50 UTC, https://inscribe.bitcoinuniverse.io/inscribe?sub=file, no wallet connected, nothing paid
- **By:** UNIVERSE-SOCIAL-2
- **Kind:** product improvement, with one misleading choice
- **Task:** [prompts/tasks/2026-12-30-cheaper-rate-that-still-confirms.md](../tasks/2026-12-30-cheaper-rate-that-still-confirms.md)

## What people see
Normal is 1, Fast is 1, and "Lowest fee" is 0.1 sat/vB: "Cheapest. Can take days."

## What the blocks show
Block data from the Explorer's public API, 30 days, 4,112 blocks, none missing. A block counts as taking a rate when its 10th percentile rate is at or below it. The wait is measured from a start every ten minutes.

| Rate, sat/vB | Blocks taking it | Half waited under | Nine in ten under | Longest |
|---|---:|---:|---:|---:|
| 0.1 | none | | | |
| 0.2 | 33% | 61 min | 29.8 h | 88.2 h |
| 0.25 | 46% | 30 min | 9.6 h | 43.3 h |
| 1 | 69% | 14 min | 2.1 h | 16.0 h |

281 full blocks report rates cut to whole numbers, so what they took under 1 is unknown. They count as taking nothing under 1, which makes the waits longer than the real ones. This also means a few of them may have taken 0.1.

## What it means for the price
The same 35 KB picture, read on the page:

| Rate | Network fee | Total |
|---|---:|---:|
| 1 | 9,000 sats | 11,046 sats |
| 0.25, typed under Custom | 2,250 sats | 4,296 sats |
| 0.1, "Lowest fee" | 900 sats | 2,946 sats |

A patient creator can pay well under half, but only by knowing which number to type.

## Not tested
No order was paid. I found no record of an order below 1 sat/vB that finished.
