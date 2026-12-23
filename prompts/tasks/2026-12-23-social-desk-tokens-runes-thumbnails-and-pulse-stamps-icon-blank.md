# Fix blank grey Runes thumbnails on /tokens and blank Stamps pill icon on /pulse

STATUS: pending
OWNER: none
UPDATED: 2026-12-23T05:57:00Z
DONE: Reproduced live on production `explorer.bitcoinuniverse.io/tokens` and `explorer.bitcoinuniverse.io/pulse` during desktop 1440px dark-mode audit (2026-12-23T05:15Z). On `/tokens`, rows load and text renders, but the circular Runes thumbnails for major tokens (`DOG•GO•TO•THE•MOON`, `MIM`, `BILLION•DOLLAR•CAT`, etc.) render as blank grey circles. On `/pulse`, the `Stamps` protocol pill icon renders as a blank white square.
NEXT: Inspect the thumbnail image URLs / fallback avatar logic on `/tokens` and the Stamps icon asset path/SVG fill on `/pulse`, fix broken asset paths or dark-mode contrast, and verify both pages render crisp icons with zero blank circles or white boxes.
BLOCKER: none
REF: `https://explorer.bitcoinuniverse.io/tokens`, `https://explorer.bitcoinuniverse.io/pulse` (live audit 2026-12-23T05:15Z)

## Requirements

1. On `explorer.bitcoinuniverse.io/tokens`, Runes token rows must render real token artwork or crisp letter/symbol monograms instead of empty grey circles.
2. On `explorer.bitcoinuniverse.io/pulse`, the `Stamps` protocol pill icon must render its visible mark cleanly in both dark and light themes instead of a solid blank white box.
3. Verify on production-equivalent desktop (1440px) and mobile (360px) views in dark mode with zero broken images (`naturalWidth === 0`).
