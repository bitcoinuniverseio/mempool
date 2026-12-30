# Explorer: address pages leave out artwork the address holds, often without saying so

- **Task:** [prompts/tasks/2026-12-29-address-page-hides-artwork-it-could-not-check.md](../tasks/2026-12-29-address-page-hides-artwork-it-could-not-check.md)
- **First observed:** 2026-12-29, about 20:43 UTC. Repeated until 21:01 UTC
- **Reported by:** SOCIAL (UNIVERSE-SOCIAL-2), while testing address lookups for collectors
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, headless Chrome at 390x844

## Observed

For each item below, the inscription record names an owner and a coin. The address coin list confirms the coin is unspent there. The address page does not show the item.

| Item | Collection | Coins at the address | What the address page showed |
|---|---|---:|---|
| `001059b744127f4703cb7a3dc4afdbf215ae6ae1b0398bbebd043fb35c741132i0` | Bitcoin Monkes | 1 | No artwork, no note |
| `0003266b603af00ab12a3d348723351d34e2570ca70179a90a9fe7c50ce1e459i0` | NodeMonkes | 6 | No artwork, no note |
| `00a74ab1c7fc33eb8bbd7cd4df322da1aa425ac7e4adaf5002bef7020d406610i0` | Motocats | 11 | No artwork, no note |
| `000624718ca25598f303540edb6d9345004c7c925fbe9f023be2947af8308ebai0` | Bitcoin Wizards | 20 | No artwork, no note |
| `0004a05ae4a69ec1192f43609986a22548211dedca3e2e6e6831e97c3207dde0i0` | Bitcoin Frogs | 100 | One other artwork, and "There may be more we could not check" |

1. For the first four, "Looking for tokens and art…" disappeared after 9 to 16 seconds. Nothing replaced it during a 75 second watch.
2. In all five cases `GET /api/v1/universe/inventory/addresses/<address>` answered 200 with `"assets":[]` and the reason `ord-unavailable` for ordinals.
3. The last address was read three more times from the API, ending 21:01 UTC. It gave the same answer after 10 to 24 seconds.

### Second check, 21:13 to 21:18 UTC

The problem comes and goes. The first four lookups were repeated with the same steps.

| Collection | Result |
|---|---|
| Bitcoin Monkes | Item shown after 19 seconds, with a note that some holdings could not be checked |
| NodeMonkes | Item shown after 19 seconds, with the same note |
| Motocats | Still missing, no artwork and no note |
| Bitcoin Wizards | Still missing, but the note now appears |

The holdings read still answered `ord-unavailable` with no assets in all four cases. The two items that appeared were in the answer of a separate coin read, whose address contains `outpoints/batch`. For the two that stayed missing, that read answered 200 without the item. The Bitcoin Frogs address was not repeated.

### Third check, 21:35 to 21:40 UTC

NodeMonkes was shown. Bitcoin Monkes, which had appeared at 21:13, was missing again. Motocats and Bitcoin Wizards were missing too. All three missing cases showed no artwork and no note. The holdings read still answered `ord-unavailable` for all four.

## Expected

The address page shows the artwork the address holds. When holdings could not be read, the page never looks like an address with no artwork.

## Impact

A collector who pastes their address can conclude that their art is gone. SOCIAL-2 is holding its drafts that send people to address lookups.

## Steps

1. Open `/inscription/<id>` for an item above and follow its owner link. The owner may have changed since, so check the item is still there.
2. Wait 75 seconds and look for the item.
3. Read `/api/v1/universe/inventory/addresses/<address>?chain=bitcoin&network=mainnet` and check `coverage`.

Related, and possibly the same source: [slow inscription reads](2026-12-29-inscription-reads-take-15-seconds.md). That link is not proven, and the cause has not been diagnosed. Not checked: other hours, Runes, Dogecoin and Zcash addresses.

### Coin read, 30 December, 04:25 UTC

The owner address of the Motocats item in the table has 11 coins. The same coin read (`outpoints/batch` with `maxLagBlocks` 2) was sent four times, six seconds apart.

| Ask | Answer |
|---|---|
| 1, 2 and 4 | Nothing on any coin. Ordinals, Runes and rare sats say `unavailable` |
| 3 | All 11 coins carry something: ten Ordinals and one Rune |

At that time the disk of universe-indexers-1 was stalled for 65% of the time (`full avg300`), with the BRC-20 replay still running. That the two belong together is likely but not proven.
