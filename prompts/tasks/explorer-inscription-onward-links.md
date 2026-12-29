# Open the same inscription in the other Universe apps

STATUS: active
OWNER: claude-universe-coding-create-abaa7e7f
UPDATED: 2026-12-29T07:35:00Z
DONE: The inscription page links the exact asset to the Core market, a Bitmap to its block in Bitmap World and a BRC-20 operation to its token market. 36 focused tests, type check, lint and text gate pass. Checked in a browser with live data at 1440 and 360 px.
NEXT: Push `feat/inscription-onward-links`, open its PR after `release/final-1227` lands, release dev then production, and repeat the browser check on both.
BLOCKER: The Universe Only credential is not provisioned on `master-universe`, so nothing can be pushed, merged or deployed from this session.
REF: branch `feat/inscription-onward-links`, based on `release/final-1227` at 7a9ef70d4

## Obstacle

Explorer had no link to Bitmap World or StampDEX, and an inscription page linked only back into Explorer. A collector who checked a piece had to copy a 66 character id to see its market.

## Rules

- Mainnet only. The other apps open mainnet assets, so a test inscription shows no link.
- A Bitmap link needs exact text and a block mined no later than the reveal. It does not claim that this inscription is the first claim.
- A BRC-20 link names a ticker. It does not claim that the operation was valid.
- The words promise only what the destination shows. Block 0 has no world yet and the pieces checked are not for sale.

## Evidence, 2026-12-29

| Inscription | Links shown | Destination read live |
| --- | --- | --- |
| `86539aff...b7a732i0`, `0.bitmap` | Bitmap World block 0, Core market | `/bitmap/0` shows 0.bitmap, Core shows the same id, not for sale |
| `b61b0172...635735i0`, ordi deploy | ordi market, Core market | ordi order book, Core shows the same id |
| The same id on Signet | none | not applicable |

Ids to copy by hand from this page to the market: 1 before, 0 after.

## Open

- Stamps and SRC-20 on transaction pages have no link to StampDEX.
- The Bitmap and BRC-20 links wait for the transaction read. Production took 3.5 to 16.6 seconds for three reads on 29 December. Hand to UNIVERSE-PERF.
- The core market page showed no owner or artwork for both pieces. Its `ordinals/preview` and `collection-cache/inscriptions` reads were aborted without an answer. Hand to UNIVERSE-CODING-FIX.

Rollback: revert the single commit. No data, API or configuration changes.
