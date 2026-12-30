# Make inscription pages open within a few seconds

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-30T06:18:02Z
DONE: Measured on production with fifteen reads of nine inscriptions and recorded. Cause measured on 30 December: Ord answers from its own index in 1 ms, but every read that needs the Bitcoin node takes 0.1 to 9 s, because that host has no memory left for the node's files. Details in core, prompts/findings/2026-12-29-bitcoin-node-queue-and-disk-order.md, section 7.
NEXT: Measure again after the BRC-20 index build ends (about 07:15 UTC). If reads stay slow, the Explorer keeps inscription answers and avoids node reads for them.
BLOCKER: None.
REF: [Finding](../findings/2026-12-29-inscription-reads-take-15-seconds.md)
