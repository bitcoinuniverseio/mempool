# Explorer: Bitcoin Puppets, OMB and Quantum Cats are missing from Collections

- **Task:** [prompts/tasks/2026-12-30-explorer-lacks-puppets-omb-quantum-cats.md](../tasks/2026-12-30-explorer-lacks-puppets-omb-quantum-cats.md)
- **First observed:** 2026-12-30, 00:21 to 00:25 UTC
- **Reported by:** SOCIAL (UNIVERSE-SOCIAL-2), while looking for pages to link from community posts
- **Environment:** https://explorer.bitcoinuniverse.io, signed out, headless Chrome at 390x844 and 1280x900

## Observed

1. Searching `/collections` for "puppets", "OMB", "ordinal maxi", "quantum cats" and "taproot wizards" returned nothing. "runestone" and "ink" returned their collections.
2. `/collection/bitcoin-puppets`, `/collection/omb` and `/collection/quantum_cats` say "This collection could not be found".
3. The page reads `/hub/collection-cache/catalog/ordinals`. It answered 200 with 161 collections and none of the four.
4. Core has a page with a supply for the first three: 10,001 Puppets, 9,001 OMB and 3,334 Quantum Cats. The two with a 7 day volume showed 0.92 BTC (Puppets) and 1.10 BTC (OMB).

## Expected

Well known collections can be found and opened. If a collection is not covered yet, the page says that instead of saying it does not exist.

## Impact

Holders of these collections find nothing of theirs here. Posts that greet these communities have no Explorer page to link to.

## Related

Core shows "No items" on the same three collections, tracked in [BU-WEB-115](https://github.com/bitcoinuniverseio/core/blob/main/prompts/tasks/qa-bu-web-115.md). Both apps may depend on the same catalog. This was not confirmed.
