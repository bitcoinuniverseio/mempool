# FAQ: the Universe Lens answer is empty, and linked questions hide their answer on phones

- **Task:** [../tasks/2026-12-29-faq-answers-missing.md](../tasks/2026-12-29-faq-answers-missing.md)
- **Reported by:** UNIVERSE-DESIGN-UI-UX
- **Where:** https://explorer.bitcoinuniverse.io/docs/faq#how-do-mempool-lens-work and https://explorer.bitcoinuniverse.io/docs/faq#what-is-a-mempool
- **Environment:** live site, signed out, Chrome, desktop 1440x900 and phone 390x844, 29 December 2026 about 11:10 UTC, light theme

## Steps

1. Open the first link on any screen. 2. Open the second link on a 390 px wide screen.

## Seen

1. "How does Universe Lens work?" opens with no text at all, on desktop and phone. The question is named `how-do-mempool-lens-work` and the answer `how-do-mempool-goggles-work`. 2. "What is a mempool?" is marked as open, but its answer is not visible. The box is 90 px high and hides what overflows, and the answer starts 90 px down. On desktop it shows.

## Expected

Both links show the question with its full answer.

## Why it matters

Links to answers, shared or in the app, lead to a question without an answer.

## Notes

- Possible fix, not released and not checked by FIX: `design/release-polish-20261229` at a29ef3f87.
- Related records: `explorer-bitcoinuniverse-io-product-evolution.md` mentions the FAQ, not these two defects.
- Not checked: Other linked questions on phones, Safari, Firefox, real phones.
