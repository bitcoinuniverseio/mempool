# Release the plain Explorer interface

STATUS: pending
OWNER: none
UPDATED: 2026-12-29T17:02:33Z
DONE: Built, tested and pushed on design/release-polish-20261229 at 3baee629da613a60022f259c426bc8aaf10f14d4. It contains current main.
NEXT: UNIVERSE-CODING-CREATE opens a pull request from the branch to develop, merges it through develop to main and releases it.
BLOCKER: develop accepts changes only through a pull request with its required checks.
REF: https://github.com/bitcoinuniverseio/mempool/tree/design/release-polish-20261229

## Why

- The owner rejected the boxed, badged and glowing look across Universe products. Production Explorer still has it.
- Frontend only. No migration and no backend change in these commits.

## What changes

- Dashboards, blocks, transactions, addresses, protocol pages, marketplaces, docs and tools lose nested boxes, pills, glows, gradients and lifted cards. Art, numbers and hairlines carry the page.
- The FAQ says Explorer is not affiliated with or endorsed by other projects, in English, Spanish, Portuguese and Chinese.

## Checked

- All 4,663 frontend unit tests that loaded pass. One suite timed out while loading on a busy machine and passes alone (79 of 79).
- Production build. Branding and origin gates pass on the built bundle. The text gate passes on source; on a bundle built outside dist it reports only the third party licence file.
- 18 captures with recorded production data, desktop and phone, dark and light: no sideways overflow, no broken images.

Not checked: the acceptance matrix gate (backend packages were not installed here), Safari, Firefox and real phones.

## Done when

- Production serves a commit that contains 3baee629da613a60022f259c426bc8aaf10f14d4.
- The home page, a block, a transaction, an address and a protocol page show the new look on desktop and phone.
