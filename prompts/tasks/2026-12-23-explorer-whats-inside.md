# Read what is written inside a transaction, in plain words

STATUS: on hold until #233 lands
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T14:40Z
DONE: /explore/protocols is one box. Paste a transaction ID and see its pictures, tokens and messages, or paste raw hex for the decoder. The two examples are real transactions and the raw data is labelled as a sample. The table of protocols is gone because /protocols already lists them with logos. Checked locally on phone and desktop, light and dark, with prepared answers. The first picture and the rune were confirmed against the live art service.
NEXT: Do not merge as it is. #233 owns protocol-explorer.component.ts and redesigned it first. After #233 lands, merge develop in, keep its design, and add only what is new here: opening a transaction ID, and plain-word answers. Then check all examples in the browser against live data once production reads old transactions again. Add a real message example (candidate 8bae12b5f4c088d940733dcd1455efc6a3a69cf9340e17a981286d3778615684, not confirmed). Merge develop in after #233 lands, run CI, get review, merge, deploy the frontend, and check live.
BLOCKER: Overlaps #233 in protocol-explorer.component.ts, found after the work was done because the first claim check listed only 100 files per pull request. Production answers 502 after 30 seconds for old transactions (seen 14:30Z). Develop's chain-dashboard test fails until #233 lands, so CI cannot pass. CI was skipped for this branch and must be run before merge.
REF: Branch ux/protocol-wall-41, based on develop and combines with #246, conflicts with #233

## Files claimed

`universe/intelligence-platform`: `written-inside.ts` and its spec. `protocol-explorer.component.ts` belongs to #233 until it lands.
