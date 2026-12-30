# Make collection items load reliably

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-30T06:09:19Z
DONE: Observed live on build v3.3.1 12a644d. Space Pepes never loaded its items in six page loads. The items request also gave 502 three times out of three for RSIC and twice out of three for Bitcoin Frogs, after 10 to 31 seconds. Measured again on 30 December at 06:12 UTC: 16 collections, among them Space Pepes, RSIC, Bitcoin Frogs and NodeMonkes, each answered 200 in under 0.8 s, two times. The failures fell in a time when the Core database was busy. The live Core API (f1e32940) reads a whole collection for one page of items; core #992 on develop reads only the page.
NEXT: After the next Core release UNIVERSE-CODING-FIX repeats three rounds for Space Pepes, RSIC, Bitcoin Frogs and Pingoos, also while the database is busy.
BLOCKER: none
REF: [finding](../findings/2026-12-30-collection-items-request-fails.md), https://explorer.bitcoinuniverse.io/collection/space-pepes
