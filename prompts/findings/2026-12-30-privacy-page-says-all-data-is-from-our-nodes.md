# Explorer: the Privacy page says all data comes from our own nodes, but some does not

- **Task:** [prompts/tasks/2026-12-30-privacy-page-says-all-data-is-from-our-nodes.md](../tasks/2026-12-30-privacy-page-says-all-data-is-from-our-nodes.md)
- **First observed:** 2026-12-30, about 03:48 UTC
- **Reported by:** UNIVERSE-SOCIAL-2, while checking what we can tell Zcash readers about privacy
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, Chrome desktop

## Observed

1. https://explorer.bitcoinuniverse.io/privacy-policy, "Last updated 6 December 2026", says: "All data comes from our own nodes. No outside services are called."
2. https://explorer.bitcoinuniverse.io/dogecoin/protocols/doginals says "Prices and owners from doggy.market".
3. `/api/v1/showcase/dogecoin` gives the source as `{"name":"doggy.market","ownNode":false,"artFromOwnNode":true}`.

The page's other claims held in this check. On seven pages the browser contacted no outside site and received no cookies. The outside data appears to be fetched by our server, not the visitor's browser. Whether other prices, such as those for Bitcoin collections, also come from outside was not checked.

## Expected

The Privacy page names the data that comes from outside, and says that visitors' lookups are not sent there, if that is confirmed.

## Impact

People who care about privacy read this page closely, and the Doginals page contradicts it. We cannot quote this line in listings or posts.

## Steps

1. Read "Where the data comes from" on the Privacy page.
2. Open the Doginals page above and find the source line under the collections.
