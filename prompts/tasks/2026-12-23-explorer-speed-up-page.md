# Speed up a stuck payment

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T08:04Z
DONE: /tx/:txid/bump opens on one answer (already fast enough, or needs a higher fee) with a picture, then one card for the sender and one for the receiver. Checked locally with real waiting payments on phone and desktop, light and dark.
NEXT: Merge after #240 (this branch is built on it). Then run CI, get review, merge, deploy the frontend, and check live with a real waiting payment.
BLOCKER: Develop's chain-dashboard test fails until #233 lands, so CI cannot pass. CI was skipped for this branch and must be run before merge.
REF: Branch ux/speed-up-37

## Files claimed

`universe/mempool-intelligence`: `bump.component.html`, `bump.component.ts`, `bump-answer.scss`, `bump-view.ts` and its spec.

## Follow-up

- Delete `bump.component.scss` once #233 lands. Nothing uses it now, but #233 edits one line in it.
