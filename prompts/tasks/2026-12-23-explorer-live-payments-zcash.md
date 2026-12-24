# Make Live, Payment links and Zcash privacy visual

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T06:26Z
DONE: /live shows three chains with a heartbeat and a plain feed. /tools/payment has one box and shows a payment card. /zcash/privacy draws the pools. /fractal/cat20 has a working retry on failure. Checked locally on phone and desktop, light and dark.
NEXT: After #233 and #237 land, merge develop, regenerate the operation matrix, run CI, get review, merge, deploy the frontend, then check the four pages live on phone and desktop.
BLOCKER: Develop's chain-dashboard test fails until #233 lands, so CI cannot pass. CI was skipped for this branch and must be run before merge.
REF: Branch ux/live-and-payments-34

## Files claimed

`universe/live`, `universe/payment-studio`, `universe/zcash-privacy` (zcash-privacy and zcash-history components only), `universe/fractal/cat20-center.component.html`.

## Data problems seen, for the backend owner

- The live stream marks Bitcoin mempool, block candidates and protocol activity unavailable (reason: malformed), so Bitcoin has no waiting count on /live.
- /api/v1/zcash/privacy/summary and /api/v1/intelligence/payment-connectivity/overview return 503.
