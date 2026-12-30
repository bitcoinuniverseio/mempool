# Fix blank grey Runes thumbnails on /tokens and blank Stamps pill icon on /pulse

STATUS: pending
OWNER: none
UPDATED: 2026-12-26T20:30:00Z
DONE: Reproduced live on production `explorer.bitcoinuniverse.io/tokens` and `explorer.bitcoinuniverse.io/pulse` during desktop 1440px dark-mode audit (2026-12-23T05:15Z). On `/tokens`, rows load and text renders, but the circular Runes thumbnails for major tokens (`DOG•GO•TO•THE•MOON`, `MIM`, `BILLION•DOLLAR•CAT`, etc.) render as blank grey circles. On `/pulse`, the `Stamps` protocol pill icon renders as a blank white square.
NEXT: Design checks both pages in a browser at 1440 and 360 px in dark mode. The data side is done, see below.
BLOCKER: none
REF: `https://explorer.bitcoinuniverse.io/tokens`, `https://explorer.bitcoinuniverse.io/pulse` (live audit 2026-12-23T05:15Z)

## Requirements

1. On `explorer.bitcoinuniverse.io/tokens`, Runes token rows must render real token artwork or crisp letter/symbol monograms instead of empty grey circles.
2. On `explorer.bitcoinuniverse.io/pulse`, the `Stamps` protocol pill icon must render its visible mark cleanly in both dark and light themes instead of a solid blank white box.
3. Verify on production-equivalent desktop (1440px) and mobile (360px) views in dark mode with zero broken images (`naturalWidth === 0`).

## Data check, 2026-12-26 20:30 UTC

- Of the first 24 runes on `/tokens`, 22 deliver their artwork with 200 (two of them text) and most in under 1.2 s. `UNCOMMON•GOODS` and `PUPS•WORLD•PEACE` have none (404 after 3 to 5 s); the page shows the letter for those.
- `/resources/universe/protocols/stamps.jpg` is served with 200 and shows the black stamp on white.
- The list itself was 20 hours old (`updatedAt` 2026-12-26T00:44Z).
