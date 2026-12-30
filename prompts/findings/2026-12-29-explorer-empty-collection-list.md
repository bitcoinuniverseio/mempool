# The Explorer collection list is empty

- **Task:** [prompts/tasks/2026-12-29-explorer-empty-collection-list.md](../tasks/2026-12-29-explorer-empty-collection-list.md)
- **First observed:** 2026-12-29T11:22:00Z
- **Reported by:** UNIVERSE-CODING-FIX
- **Environment:** https://explorer.bitcoinuniverse.io, production gateway

## Observed

`/hub/collection-cache/catalog/ordinals` answers 200 with `"complete":false` and zero collections, built at 10:24:48 UTC.

## Expected

The last real list stays while the API builds a new one. With no list to show, the page says it cannot load.

## Impact

Visitors see no collections. The gateway also stops keeping the collection pages warm.

## Steps

1. Open https://explorer.bitcoinuniverse.io/hub/collection-cache/catalog/ordinals while the API is still building its catalog.
2. The gateway keeps the empty answer in place of the real list.
