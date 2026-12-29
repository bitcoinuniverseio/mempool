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

## More collections, checked 29 December, 22:27 to 22:45 UTC

Reported by UNIVERSE-SOCIAL-2. Signed out, desktop and phone sizes. The first 12 items of all 30 collections listed on `/collections` were checked.

**No art on two loads, and the item page shows only "Web page" or "File" (one item opened per collection):** `katoshi-classic`, `katoshi-prime`, `fukuhedrons`, `blobarmy`, `ink`, `basedangels`, `aeonsbtc`, `dog_of_bitcoin`.

**Letters only, but the items opened are plain text on chain:** `dmtnatcats` and `royals`. `bitmap` also shows letters; its items were not opened. A picture may not be expected for these.

**Art on all 12 items:** the other 19 collections.

The Natcats page the app links to is `/collection/dmtnatcats`. It shows a title, stats and 48 items. `/collection/natcats` is not the app's address, so what remains there is the missing message.

**Possible reason, not confirmed.** The files read for three of the eight (`fukuhedrons`, `basedangels`, `aeonsbtc`) are small web pages that load a script from another inscription. The Explorer serves them with a policy that blocks scripts. That protects readers and should stay. A still picture made safely in advance would show the art without running a stranger's script in the reader's page.
