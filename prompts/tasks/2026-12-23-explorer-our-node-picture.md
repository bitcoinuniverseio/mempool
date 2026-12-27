# Show our Bitcoin node as a picture and answer plain questions

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T11:08Z
DONE: /node opens on the node with its connections, newest block and four facts; the rest is folded. /node/rpc asks plain questions, shows the public answers on the cards, links to pages here that answer without a key, and asks at once when a key is held. Checked locally on phone and desktop, light and dark, with live public data. Asking with a key was checked with made-up answers only.
NEXT: Merge develop in after #233 lands, run CI, get review, merge, deploy the frontend, and check live. Then delete node-console.component.scss, which nothing uses now but #233 edits.
BLOCKER: Develop's chain-dashboard test fails until #233 lands, so CI cannot pass. CI was skipped for this branch and must be run before merge.
REF: Branch ux/our-node-39, based on develop and independent of #237 to #242

## Files claimed

`universe/node-console`: `node-overview.component.html`, `node-overview.component.ts`, `node-rpc.component.html`, `node-rpc.component.ts`, `node-picture.ts`, `node-picture.scss` and its spec.
