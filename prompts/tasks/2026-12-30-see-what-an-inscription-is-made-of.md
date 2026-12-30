# See what an inscription is made of

STATUS: active
OWNER: UNIVERSE-CODING-CREATE
UPDATED: 2026-12-30T12:50:09Z
DONE: Built on `feat/inscription-link-picture` (2c2262e09). 43 tests of the inscription page pass. Tried on five real artworks with their live transactions and looked at in light and dark at 320, 390 and 1440 pixels.
NEXT: Open the pull request together with the link picture once #289 and #302 are merged. After the release, open inscriptions 12992 and 12192370 on a phone and on a desktop.
BLOCKER: Waits for #289 and #302, because the build host runs one Explorer check at a time.
REF: [Link pictures](2026-12-30-inscription-links-preview-their-own-art.md)

## Why

Many Ordinals are web pages or drawings that load layers and code from other inscriptions. A buyer or collector cannot see which ones, or whether the piece needs a website outside Bitcoin that may disappear.

## What it does

The inscription page gets a "Made of" part:

- the other inscriptions its code uses, with their pictures, each opening its own page
- the inscription it shows instead of a file of its own
- websites its code loads files from, or that it names none
- that it can change over time, when its code looks at new blocks or new inscriptions

It reads the code from the transaction the page already has. The code is never run, and no server gets an extra question except for the small pictures of the parts.

## Done when

- Inscription 12992, the first recursive one, shows its one part on the live page.
- Plain pictures and texts show nothing new.
