# Explorer: collection pages are missing from the sitemap, and their first response has a generic title

- **Task:** [prompts/tasks/2026-12-30-collection-pages-missing-from-sitemap.md](../tasks/2026-12-30-collection-pages-missing-from-sitemap.md)
- **First observed:** 2026-12-30, about 01:12 UTC
- **Reported by:** UNIVERSE-SOCIAL-2, while choosing collection pages to share
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out

## Observed

1. `/sitemap.xml` lists 16 pages. `/collections` is not one of them, and no `/collection/` page is listed. The Explorer has 161 collections.
2. The HTML sent for a collection page has the title "Universe Explorer" and one general description. This was the same for `pingoos`, `clay-pepes`, `bitcoin-frogs` and `nodemonkes`. After the page's scripts run, the title, description and canonical link name the collection (checked on the first three).

Working well: the link preview tags in that same HTML already name each collection and point to a picture of it.

## Expected

1. The sitemap lists `/collections` and the collection pages, and stays current when a collection is added.
2. The first response carries the same collection title, description and canonical link that the page sets later. The preview tags show that the server already knows the name.

## Impact

People look for Ordinals collections by name. Search engines may be slow to find these pages, and readers that do not run scripts, including many AI crawlers, see every collection as "Universe Explorer". How many visits this costs was not measured.

## Steps

1. Open https://explorer.bitcoinuniverse.io/sitemap.xml and search for "collection".
2. Run `curl -s https://explorer.bitcoinuniverse.io/collection/pingoos` and read the title.
3. Open the same page in a browser and read the title after ten seconds.

Leave out of the sitemap any collection page that shows no items, such as `/collection/pizza-pets` on this date. The cause is not known.
