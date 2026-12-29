# Stop repeated artwork requests to the API

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-29T11:50:53Z
DONE: mempool #284 already stops this. Against a stub hub that refuses artwork, develop makes 140 requests in 12 seconds; #284 makes 0 in CI and 11 in production mode. #287 adds that visitors no longer wait behind artwork that is read ahead. The two merge cleanly.
NEXT: CODING-CREATE merges #284 and #287 and releases the gateway. Check in the API log that gateway requests for `/grid` stop. Branches without #284 still load the API from CI until develop is merged into them.
BLOCKER: none
REF: [Finding](../findings/2026-12-29-explorer-repeated-artwork-requests.md), mempool #284, #287
