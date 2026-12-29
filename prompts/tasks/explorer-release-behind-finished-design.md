# Explorer production lacks 445 finished commits

STATUS: pending
OWNER: none
UPDATED: 2026-12-29T09:20:15Z
DONE: Release branch design/release-polish-20261229 (its latest commit) contains release/final-1227 and all of main and develop, plus the fixes below. The four language build passes.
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
- All page guides, the Data page and the header labels speak Spanish, Portuguese and Chinese (287 phrases), and so do the code tool (/tools) and AI agents (/agents), 141 more. A native speaker has not reviewed them.
- Block lists add every block that arrives at once. Before, only the newest was added and the others were skipped, for example after a phone woke up.
- System status says Unknown, not Down, when a reading is missing or outdated. A device clock that runs a few seconds slow also made every healthy chain look down. chain-health.spec.ts still rejects readings from the future on purpose, so such a visitor now sees Unknown.
- The FAQ answers are about a quarter of their former length (3,754 to 1,004 words) and, like System status, speak Spanish, Portuguese and Chinese. The Universe Lens answer was empty. On phones a linked question opened without its answer, and links inside answers did not open their question. All three are fixed.
- Collection items that are web pages or text say No preview and are asked for once, not three times. Before, Fukuhedrons and Natcats showed 48 identical letters.
- Mining labels and the Data retry button fit longer languages. Miner text shows only when it is readable. Footer legal links are at least 24 px tall.

## Checked

Production build under the production origin with recorded production reads, 390 px and 1440 px, light and dark: /, /blocks, /mining, /mempool-block/0, /block, /tx, /tokens, /collections, /protocols, /pulse, /portfolio, /data, /es/, /zh/tokens, /pt/protocols. No horizontal overflow, broken images or page errors. 579 tests in services and components pass, and 163 in hub, protocols, ABSP, search and locales.

After the later changes: /data, /mining, /blocks and /payments/zaps again at both widths, and 33 tests for the block list, guides, Data page, header and pool page.

The FAQ and System status in all four languages, plus 7 tests; FAQ links followed at both widths, including Back. The two block audit questions stay hidden while audits are off, so they were not seen in a browser.

Not checked: Safari, Firefox, and /data rows (they need a POST that the review tool blocks).

Typed addresses that used to say "Nothing here" now open the right page: /runes, /ordinals, /inscriptions, /brc20, /brc-20, /stamps, /alkanes, /fees, /charts, /status and /faq. Seen at 390 px, and the protocol ones have a route test. A failed address read no longer blames the reader's connection. Protocol pages stop repeating their badge in a sentence.

## Still English on translated pages

The chain state beside the chain name, the API reference, the descriptions of the two MCP tools on /data, and explanations the server sends inside Details on /tools. Answers on /tools were checked by tests, not in a translated browser session.
