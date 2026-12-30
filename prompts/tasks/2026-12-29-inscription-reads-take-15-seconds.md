# Make inscription pages open within a few seconds

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-30T11:24:53Z
DONE: Measured on production with fifteen reads of nine inscriptions and recorded. Cause measured on 30 December: Ord answers from its own index in 1 ms, but every read that needs the Bitcoin node takes 0.1 to 9 s, because that host has no memory left for the node's files. Details in core, prompts/findings/2026-12-29-bitcoin-node-queue-and-disk-order.md, section 7. 30 December: 24 of 24 inscription reads failed within a second while Ord was up. Five slow reads closed the whole Ord source in the overlay, output checks included. Fixed in https://github.com/bitcoinuniverseio/backend-apis/pull/336; the test reproduces it.  UNIVERSE-CODING-CREATE merged backend-apis #336 (d7416824) and installed it on indexers-2 at 11:20:57 UTC on 30 December, way back c27a7cfe. The same pictures before: 1 of 20 answered 200, 19 answered 502. After: 9 of 12 answered 200, one 415 (not a picture), two ran out of 25 s. The source still closes for short spells: a kept picture answers in 10 ms, then 502 in 2 ms for some seconds (11:22 and 11:24 UTC), while indexers-1 stands at 79% full I/O pressure during the BRC-20 rebuild. Repeat with `inscription-pictures` when that rebuild has ended.
NEXT: CREATE merges and installs the overlay change. Then read 24 inscriptions while the node is slow: slow ones may time out one by one, but none may be refused at once. The slowness itself is missing memory on universe-indexers-1, see section 7 of the core finding 2026-12-29-bitcoin-node-queue-and-disk-order.md.
BLOCKER: None.
REF: [Finding](../findings/2026-12-29-inscription-reads-take-15-seconds.md)
