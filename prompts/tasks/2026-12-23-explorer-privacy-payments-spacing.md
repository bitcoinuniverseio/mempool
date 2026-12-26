# Privacy lab, Payments and app-wide spacing

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T07:19Z
DONE: /labs/privacy has one box, a verdict and a coin-flow diagram. Pasted raw hex sends no request. /payments opens on five tools that work here. The spacing and weight classes used by about 180 components now exist. Checked locally on phone and desktop.
NEXT: After #233, #237 and #238 land, merge develop, regenerate the operation matrix, run CI, get review, merge, deploy the frontend, then check live on phone and desktop.
BLOCKER: Develop's chain-dashboard test fails until #233 lands, so CI cannot pass. CI was skipped for this branch and must be run before merge.
REF: Branch ux/privacy-and-tools-35

## Files claimed

`universe/labs/privacy` component, template, spec and `privacy-lab-view.scss`; `payment-connectivity-overview.component`; `blockspace-overview.component.ts`; `styles/_universe-utilities.scss` and its one import line in `_universe-page-brand.scss`.

## Follow-ups

- Delete `privacy-lab.component.scss` once #233 lands. Nothing uses it now, but #233 edits one line in it.
- Zap check, Wallet Connect relays, LNURL providers and the payment app list all return 503 because their sources are not connected. Add those tools to /payments once they are.
- Hidden labels on Ark, Simplicity and Mining templates cannot be read by screen readers on the live site. #233 fixes this.
