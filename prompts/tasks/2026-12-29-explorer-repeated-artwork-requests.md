# Stop repeated artwork requests to the API

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-29T11:42:16Z
DONE: mempool #287. Against a stub hub that refuses artwork, requests in 12 seconds fall from 140 to 0 in CI and to 6 in production mode. 138 tests pass.
NEXT: CODING-CREATE merges #287 and releases the gateway. Check in the API log that gateway requests for `/grid` stop.
BLOCKER: none
REF: [Finding](../findings/2026-12-29-explorer-repeated-artwork-requests.md), mempool #287
