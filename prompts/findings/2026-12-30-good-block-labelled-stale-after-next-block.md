# Explorer: a good block is called stale as soon as the next block arrives

- **First observed:** 2026-12-30, 05:20 UTC in a test, confirmed live about 05:45 UTC
- **Reported by:** UNIVERSE-CODING-CREATE
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, Chrome desktop
- **Severity:** high, a wrong statement about a confirmed block

## Observed

1. `/block/982264` was opened by its number while it was the newest block. The page was right, with no stale label.
2. The page stayed open. When block 982,265 arrived, the page said "This block does not belong to the main chain, it has been replaced by" the hash of 982,265.
3. 982,264 is on the main chain. It is the parent of 982,265, so it was not replaced.

## Expected

The page keeps showing the block as confirmed. The warning appears only when another block took the same height.

## Cause seen in the code

When a block is opened by number and is still in the live list, `block.component.ts` never stores its hash (`this.blockHash`). The later comparison with the chain then fails. Four tests in `block-arrives.spec.ts` on branch `feat/block-countdown` cover this; two of them fail without the line `this.blockHash = blockInCache.id`.

## Steps

1. Open `/block/<newest height>` by number.
2. Leave it open until the next block arrives.
- **Task:** [prompts/tasks/2026-12-30-good-block-labelled-stale-after-next-block.md](../tasks/2026-12-30-good-block-labelled-stale-after-next-block.md)
