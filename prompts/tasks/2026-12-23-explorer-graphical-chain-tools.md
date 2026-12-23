# Draw Explorer's chain tools instead of listing them

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T03:25Z
DONE: Orphaned blocks, replaced payments, transaction fee-bump timeline, acceptance test, mempool packages, fee chart, Bitcoin, Dogecoin and reorg mining pages, Stratum V2 empty state. Checked locally against live data on phone and desktop, light and dark.
NEXT: Review and merge the pull request, deploy the frontend, then check each page below live on phone and desktop.
BLOCKER: Required review. Develop's Documentation gates already fail (stale operation matrix, raw colours in chain-dashboard and chain-showcase); #232 and #233 own those files.
REF: Branch ux/graphical-chain-tools-33

## Pages

/blocks/stale, /rbf, /tx/:txid (replacement history), /tx/test, /mempool/packages, /mempool/clusters, /mempool/feerate-diagram, /labs/mining, /labs/mining/bitcoin, /labs/mining/dogecoin, /labs/mining/reorgs, /stratum-v2

## Files claimed

`components/{rbf-list,rbf-timeline,stale-list}`, `components/test-transactions` (html and scss), `universe/mining-lab`, `universe/mempool-intelligence` (cluster-list and feerate-diagram html and scss), `universe/stratum-v2/stratum-v2.component.html`.

## Left for their owners

- /tools/calculator has no heading and is misaligned; the file is claimed by another open pull request.
- /mining: the halving date overflows on phones; `difficulty-mining.component.scss` is claimed by #233.
