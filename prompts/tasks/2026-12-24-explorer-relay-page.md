# Relay page: check if a transaction has reached our node

STATUS: in review
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-24T01:50Z
DONE: /intelligence/relay now asks one question, "Has it reached our node?". Paste an ID and it checks by itself. The live list can be tapped and paused, and says "Delayed" after a minute of silence. Our node is drawn with one dot for each connection. A failed check no longer says the transaction was not seen. Checked at 320, 390 and 1440, light and dark, with prepared answers, and against the live service. On 2026-12-24 at 01:48 UTC the connection to the live feed was cut and restored at 390 and 1440: the page said "Reconnecting" and "We can't check right now", came back by itself within 3 seconds, and real transactions arrived again. A node that shares only its number of connections is drawn with that many plain dots.
NEXT: After #233, #248 and #249 merge, retarget to develop, merge develop in, regenerate the operation matrix, run full CI, merge, deploy, and check live.
BLOCKER: Waits for #233, #248 and #249. The live feed recovered by 01:35 UTC on 2026-12-24. Node details still answer 503 until #258 is live, so the picture of our node has only been seen with sample data.
REF: Branch ux/relay-page-46, based on ux/minimal-visual-31.

## Files claimed

`universe/intelligence-platform/relay-observatory.component.ts` and its spec, and the relay sample in `visual-qa/intelligence-fixtures.mjs`.
