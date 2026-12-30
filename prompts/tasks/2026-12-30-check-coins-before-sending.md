# Explorer: check coins before you send

STATUS: active
OWNER: UNIVERSE-CODING-CREATE
UPDATED: 2026-12-30T04:27:00Z
DONE: The need and the live data were checked. An address with 11 coins was asked four times: three answers showed nothing, one showed ten Ordinals and a Rune.
NEXT: Build the view on the address page, test it, and add it to the release after #289.
BLOCKER: none
REF: [help guides task](https://github.com/bitcoinuniverseio/core/blob/main/prompts/tasks/2026-12-30-docs-publish-help-guides.md)

## Why

Leather, Phantom and Trust Wallet stopped showing Ordinals, and may spend them. Their owners need to know which coins to keep, and have only a public address to look with.

## What it does

- On an address page, one button checks every coin and sorts them: keep, nothing found, not checked yet.
- It asks again for the coins that got no answer and keeps every answer it already has.
- "Nothing found" needs a complete answer from every index, read at or after the block of that coin. A late or silent index never counts as empty.
- The coins to keep can be copied as a list, to lock them in a wallet.

## Done when

- An address with known Ordinals shows each of them under keep, on a phone and a computer.
- A source that does not answer leaves its coins under not checked yet.
- The help guides can send people to it.
