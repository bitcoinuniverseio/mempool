# Show the next block filling up

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T08:58Z
DONE: /intelligence/mining-templates opens on a picture of the next block and a timeline of its fees that you can slide through. Comparison, raw numbers and sources are folded. Checked locally with live data on phone and desktop, light and dark.
NEXT: Merge develop in after #233 lands, run CI, get review, merge, deploy the frontend, and check live.
BLOCKER: Develop's chain-dashboard test fails until #233 lands, so CI cannot pass. CI was skipped for this branch and must be run before merge.
REF: Branch ux/next-block-38, based on develop and independent of #237 to #241

## Files claimed

`universe/intelligence-platform`: `mining-templates.component.ts`, `mining-template-frames.ts` and its spec.
