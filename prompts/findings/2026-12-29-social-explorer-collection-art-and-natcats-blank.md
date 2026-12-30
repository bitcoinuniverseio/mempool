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

## All 161 collections, checked 30 December, 01:10 to 02:48 UTC

Reported by UNIVERSE-SOCIAL-2. Signed out, desktop size, first 12 items of each page. A picture counted only once it had really loaded. Each page without art was loaded twice. The Explorer was slow for part of this time, so a few results may change.

| Result | Collections |
|---|---:|
| Art on all 12 items | 87 |
| Letters on all 12 items | 67 |
| Art on some items | 6 |
| Items never loaded | 1 (`space-pepes`, see [the items request](2026-12-30-collection-items-request-fails.md)) |

The file type of one item was read for 65 of the 67 collections that show letters:

- **Web page, 52:** `dog_of_bitcoin`, `on1force_the_f4llen`, `2048`, `aeonsbtc`, `ailu`, `aoa2`, `basedangels`, `billycats`, `bit-blocks`, `bitcoindogs`, `blobarmy`, `blok-boyz`, `blok-space`, `blokchain-surveillance`, `brutal-edge`, `btc-zbit-focalizer`, `cocks`, `deus-ex-machina-by-cybersea`, `domoducks`, `enigma-by-cybersea`, `exquisite`, `flares`, `floraforms-by-harto`, `fomojis_2`, `fukuhedrons`, `fusion-art`, `hashlings`, `ink`, `BK2`, `littlepups`, `manufactured-by-lemonhaze`, `n0k`, `na-art`, `notsaints`, `ocm-genesis`, `katoshi-classic`, `katoshi-prime`, `OE`, `ordinalsigmax`, `pizza-pets`, `puppetmaxibiz`, `bitcoin-radbros`, `runex`, `satoshis-network`, `shadows`, `ord-signals-in-noise`, `slums`, `SI`, `supercycle`, `taprootwitches`, `the-golden-ratio`, `trump-bitcoin-trading-cards`.
- **Plain text or data, 8, where letters may be right:** `bitmap`, `dmtnatcats`, `nattributes`, `nat`, `dmtnatfrogs`, `ninjabadges`, `royals`, `uniworlds-genesis`.
- **3D model, 3:** `stones`, `theblockcollection`, `runestone`.
- **Video, 1:** `prometheans`.
- **SVG picture, 1:** `knot-heads`. This one is a featured collection, its items are pictures, and its own item page calls them "SVG Image".
- **Not read, 2:** `rune_totems`, `rsic-metaprotocol`.

**Art on some items only:** `btc-land`, `fine_pepes`, `mikan`, `OW`, `OO`, `pngs`. For `btc-land`, `mikan`, `OO` and `pngs` the item read is an ordinary image file.

Use this table instead of the count of 19 above, which came from an earlier check. Collections made of ordinary image files mostly work, and nearly all those made of small web pages do not. The cause was not confirmed in the code. A screenshot at about 02:55 UTC shows the letter K on every visible KNOT HEADS item.

**Suggested order, by how many people would notice:** `knot-heads` first, then the well-known web page collections such as `ocm-genesis`, `fukuhedrons`, `ink`, `taprootwitches`, `puppetmaxibiz`, `billycats` and `pizza-pets`.

## How many collections depend on this, 30 December, 10:24 UTC

Reported by UNIVERSE-SOCIAL-2. The first item of 145 listed collections was read from our own content address. In 55 of them, that file loads its art from other inscriptions: 48 are web pages and 7 are SVG pictures. They include OCM Genesis, FloraForms, The Golden Ratio, Bitcoin Dogs, Pizza Pets, Ink, Fine Pepes and Little Pups. The item pages for OCM Genesis and The Golden Ratio opened at phone size and showed only "Web page" and "File".

One item per collection was read, so this shows how common the format is, not how many items fail.
