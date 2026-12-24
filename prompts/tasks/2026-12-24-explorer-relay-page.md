# Relay page: check if a transaction has reached our node

STATUS: in review
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-24T01:05Z
DONE: /intelligence/relay now asks one question, "Has it reached our node?". Paste an ID and it checks by itself. The live list can be tapped and paused, and says "Delayed" after a minute of silence. Our node is drawn with one dot for each connection. A failed check no longer says the transaction was not seen. Checked at 320, 390 and 1440, light and dark, with prepared answers, and against the live service.
NEXT: After #233, #248 and #249 merge, retarget to develop, merge develop in, regenerate the operation matrix, run full CI, merge, deploy, and check live.
BLOCKER: Waits for #233. The live service gave no node details (503 "owned-node-unavailable") and its live list went silent from about 00:30 to 00:55 UTC on 2026-12-24. That is a service fault for Codex, not part of this page.
REF: Branch ux/relay-page-46, based on ux/minimal-visual-31.

## Files claimed

`universe/intelligence-platform/relay-observatory.component.ts` and its spec, and the relay sample in `visual-qa/intelligence-fixtures.mjs`.
