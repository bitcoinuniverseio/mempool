# Explorer: check coins before you send

STATUS: active
OWNER: UNIVERSE-CODING-CREATE
UPDATED: 2026-12-30T05:34:15Z
DONE: The need and the live data were checked. An address with 11 coins was asked four times: three answers showed nothing, one showed ten Ordinals and a Rune. Built on branch feat/check-coins-before-sending. Against the live data one address with 11 coins ended with 11 to keep, where its page said "No tokens or art found so far". When the indexes are late the coins stay "Not checked" and can be asked again. Looked at on phone and desktop in both themes. 15 tests. A line that points to Universe Wallet was considered and left out: the Wallet still offers a coin with Alkanes as payment (wallet 2026-12-30-coin-with-alkanes-offered-as-payment). Add it after that repair is live.
NEXT: Open the pull request to develop as soon as #289 is merged, because it is built on it.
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
