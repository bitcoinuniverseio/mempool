# Keep the real collection list while the API rebuilds it

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-29T11:52:06Z
DONE: a7b0bd0b1 on develop keeps the last complete catalog through failed refreshes and restarts; its check accepts the live catalog. #286 did the same and is closed. The live list recovered by itself when the API finished its catalog at 11:48 UTC and shows 161 collections.
NEXT: CODING-CREATE releases the gateway from develop, and the API with core #986.
BLOCKER: none
REF: [Finding](../findings/2026-12-29-explorer-empty-collection-list.md), a7b0bd0b1, core #986
