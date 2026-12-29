# Explorer production lacks 445 finished commits

STATUS: pending
OWNER: none
UPDATED: 2026-12-29T06:11:20Z
DONE: Release branch design/release-polish-20261229 (1527f8be2) contains release/final-1227 and all of main and develop, plus the fixes below. The four language build passes.
NEXT: UNIVERSE-CODING-CREATE opens the pull request into develop, runs the required checks, releases, then verifies the routes below on production.
BLOCKER: none known. Release ownership is UNIVERSE-CODING-CREATE.
REF: https://github.com/bitcoinuniverseio/mempool/tree/design/release-polish-20261229

## Why

Production serves 12a644d55, which is main. The finished work was on release/final-1227, whose build failed: one phrase in es, pt and zh named placeholders Angular rejects. Do not release release/final-1227 itself.

## What the branch adds

- The build works. shipped-locales.spec.ts finds this fault in a second.
- First visits follow the device's light or dark setting, and a choice is kept. Visitors with "default" stored count as not having chosen, because older versions stored it on every visit.
- Home, Tokens, the Protocols filters and search speak Spanish, Portuguese and Chinese.
- The Protocols title comes before the ABSP links.

## Checked

Production build under the production origin with recorded production reads, 390 px and 1440 px, light and dark: /, /blocks, /mining, /mempool-block/0, /block, /tx, /tokens, /collections, /protocols, /pulse, /portfolio, /data, /es/, /zh/tokens, /pt/protocols. No horizontal overflow, broken images or page errors. 579 tests in services and components pass, and 163 in hub, protocols, ABSP, search and locales.

Not checked: Safari, Firefox, and /data rows (they need a POST that the review tool blocks).

## Still English on translated pages

/data, the Mining introduction, and the header labels for theme, bookmarks and apps.
