# Make inscription pages open within a few seconds

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-30T07:11:57Z
DONE: Measured on production with fifteen reads of nine inscriptions and recorded. Cause measured on 30 December: Ord answers from its own index in 1 ms, but every read that needs the Bitcoin node takes 0.1 to 9 s, because that host has no memory left for the node's files. Details in core, prompts/findings/2026-12-29-bitcoin-node-queue-and-disk-order.md, section 7. 30 December: 24 of 24 inscription reads failed within a second while Ord was up. Five slow reads closed the whole Ord source in the overlay, output checks included. Fixed in https://github.com/bitcoinuniverseio/backend-apis/pull/336; the test reproduces it.
NEXT: CREATE merges and installs the overlay change. Then read 24 inscriptions while the node is slow: slow ones may time out one by one, but none may be refused at once. The slowness itself is missing memory on universe-indexers-1, see section 7 of the core finding 2026-12-29-bitcoin-node-queue-and-disk-order.md.
BLOCKER: None.
REF: [Finding](../findings/2026-12-29-inscription-reads-take-15-seconds.md)
