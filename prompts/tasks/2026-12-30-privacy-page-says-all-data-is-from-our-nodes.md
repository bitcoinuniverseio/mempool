# Correct the data source line on the Explorer's Privacy page

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T03:50:25Z
DONE: Observed live on build v3.3.1 12a644d. The Privacy page says all data comes from our own nodes and no outside services are called. The Doginals page credits doggy.market for prices and owners, and the API marks that source as not our own node.
NEXT: List every outside data source the server uses, then make the Privacy page say so plainly. Verify on the released build that the page agrees with the source lines on the Doginals, DRC-20 and collection pages.
BLOCKER: none
REF: [finding](../findings/2026-12-30-privacy-page-says-all-data-is-from-our-nodes.md), https://explorer.bitcoinuniverse.io/privacy-policy
