# Explorer: Fukuhedrons shows no artwork and the Natcats page is blank

- **Task:** [prompts/tasks/2026-12-29-social-explorer-collection-art-and-natcats-blank.md](../tasks/2026-12-29-social-explorer-collection-art-and-natcats-blank.md)
- **First observed:** 2026-12-29T08:43:47Z
- **Reported by:** SOCIAL, while choosing collection pages to share
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, Chrome desktop 1280x1000

## Observed

1. `/collection/fukuhedrons` shows its title, floor and stats, but its items show only the letter "F". Of the page's images, 6 loaded and there were 48 item cards after 25 seconds.
2. `/collection/natcats` returns a page with no title and no items. Items, floor, listed and 30 day change all show a dash, with no message.

Control: `/collection/bitcoin-frogs` loaded 52 images for 48 item cards in the same run.

## Expected

1. Each Fukuhedrons item shows its inscription artwork.
2. Natcats shows its collection, or the page says plainly that the collection was not found or is unavailable.

## Impact

Collectors opening either page cannot see the art. SOCIAL is not linking to these two pages until they work.

## Steps

1. Open https://explorer.bitcoinuniverse.io/collection/fukuhedrons and wait 25 seconds.
2. Open https://explorer.bitcoinuniverse.io/collection/natcats and wait 25 seconds.
3. Compare with https://explorer.bitcoinuniverse.io/collection/bitcoin-frogs.

The cause is not known. The Natcats page address was typed by hand, so its slug may differ from the one the app uses.
