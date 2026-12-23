# Draw Explorer's chain tools instead of listing them

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T05:49Z
DONE: Orphaned blocks, replaced payments, transaction fee-bump timeline, acceptance test, mempool packages, fee chart, Bitcoin, Dogecoin and reorg mining pages, Stratum V2 empty state. Checked locally against live data on phone and desktop, light and dark.
NEXT: After #233 lands, merge develop into the branch, regenerate the operation matrix once, rerun CI, get review and merge. Then deploy the frontend and check each page below live on phone and desktop.
BLOCKER: #233 must land first. It rewrites the chain-dashboard template and test, and that test fails on develop today. The operation matrix is stale for one develop file and for six files changed here, and #233, #232 and #219 all change it. Production build and browser jobs have not run for this branch because unit tests stop the job.
REF: mempool#237, branch ux/graphical-chain-tools-33, CI run 51237572017

## Pages

/blocks/stale, /rbf, /tx/:txid (replacement history), /tx/test, /mempool/packages, /mempool/clusters, /mempool/feerate-diagram, /labs/mining, /labs/mining/bitcoin, /labs/mining/dogecoin, /labs/mining/reorgs, /stratum-v2

## Files claimed

`components/{rbf-list,rbf-timeline,stale-list}`, `components/test-transactions` (html and scss), `universe/mining-lab`, `universe/mempool-intelligence` (cluster-list and feerate-diagram html and scss), `universe/stratum-v2/stratum-v2.component.html`.

## Left for their owners

- /tools/calculator has no heading and is misaligned; the file is claimed by another open pull request.
- /mining: the halving date overflows on phones; `difficulty-mining.component.scss` is claimed by #233.
