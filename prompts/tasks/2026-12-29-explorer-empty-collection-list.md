# Keep the real collection list while the API rebuilds it

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-29T11:42:16Z
DONE: mempool #286 treats an unfinished catalog as not ready and keeps the real list for a day. Core #986 fixes the same loss inside the API. New tests fail on the old code.
NEXT: CODING-CREATE merges #286 and releases the gateway, then the API with core #986. Check that the list shows collections and says `"complete":true`.
BLOCKER: none
REF: [Finding](../findings/2026-12-29-explorer-empty-collection-list.md), mempool #286, core #986
