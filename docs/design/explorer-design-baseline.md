# Explorer design baseline (2026-12-19)

The rules every screen of explorer.bitcoinuniverse.io is checked against. Colours come from `--u-*` tokens only.

## Principles

1. **Picture first.** Show a logo, chart, tile or diagram first, with a number beside it. Use words only where a picture cannot carry the meaning.
2. **One idea per line.** Labels are one or two words. No sentence repeats what a heading, icon or chip already says.
3. **One obvious next step.** Each screen has one primary action. A secondary action appears at most once per screen.
4. **Real data or labelled sample.** Sample content carries a visible "Sample" badge. Degraded sources show an honest, quiet state and never a failure banner.
5. **Phone first.** Every screen is read at 390px before 1440px.

## Phone rules (390px)

- **List rows:** about 46px tall. The link carries the 44px target, so the cell adds no padding of its own.
- **Facts:** shown as a two-column tile grid (label above value), never a screen-long list of label/value rows.
- **One pager per list,** placed at the foot of the list.
- **Block strip:** shown only where it is the page's subject (home, block). It is hidden where the page already names its block (transaction, mining).
- **No sideways scroll** except the block strip, which is a named region.

## Patterns

- **Hero:** title, then a status chip, then up to three stat tiles. Example: the transaction hero shows From, To and Fee in sat/vB.
- **Chips:** short facts in one row (for example "On this device" and "Free, no account"). They replace bulleted feature lists.
- **Cards:** one title, one line of copy at most, one link.
- **States:** loading uses skeletons sized to the final content, so nothing jumps or leaves a gap. Empty states show what will appear, in a picture. Error states are calm and offer one retry.

## Checks before shipping

- Take a full-page capture at 390 dark, 390 light and 1440 dark of every changed route.
- Measure row heights and word count.
- Look for invisible text, clipping, overflow and empty reserved space.
- Deploy behind a probe of 90 requests to `/api/v1/fees/recommended`.
