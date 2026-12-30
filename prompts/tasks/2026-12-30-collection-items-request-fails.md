# Make collection items load reliably

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T02:48:19Z
DONE: Observed live on build v3.3.1 12a644d. Space Pepes never loaded its items in six page loads. The items request also gave 502 three times out of three for RSIC and twice out of three for Bitcoin Frogs, after 10 to 31 seconds.
NEXT: The items request answers within a few seconds for large collections, and Space Pepes and RSIC list their items. Verify three rounds on the released build, with Pingoos as a control.
BLOCKER: none
REF: [finding](../findings/2026-12-30-collection-items-request-fails.md), https://explorer.bitcoinuniverse.io/collection/space-pepes
