# Block space as a picture

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T07:49Z
DONE: /intelligence/blockspace is a map of what fills blocks, sized by space or fees, with a clickable row of recent blocks. Fee trends is a chart. Five tabs became three; the Compare and Types addresses still work and show the merged pages. Checked locally on phone and desktop, light and dark.
NEXT: Merge after #239 (this branch is built on it). Then run CI, get review, merge, deploy the frontend, and check the pages live on phone and desktop.
BLOCKER: Develop's chain-dashboard test fails until #233 lands, so CI cannot pass. CI was skipped for this branch and must be run before merge.
REF: Branch ux/blockspace-picture-36

## Files claimed

`frontend/src/app/universe/blockspace`

## Follow-ups

- Once #233 lands, redirect the Compare and Types addresses in `master-page.module.ts` and delete their two wrapper components.
- A live check on 2026-12-23 of 167 pages no open PR had claimed: 166 had no picture and 62 were near-empty because their data source answers 503. #233 opens the guide picture on near-empty pages. The sources themselves need connecting on the server.
