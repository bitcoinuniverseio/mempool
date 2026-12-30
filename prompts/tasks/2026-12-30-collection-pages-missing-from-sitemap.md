# List collection pages in the sitemap and send their own title

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T01:13:47Z
DONE: Observed live on build v3.3.1 12a644d. The sitemap has 16 pages and no collection. Four collection pages were sent with the same general title; the right title appears only after scripts run.
NEXT: Add /collections and the working collection pages to the sitemap, and keep it current. Send each collection's title, description and canonical link in the first response. Verify with curl on Pingoos and Bitcoin Frogs on the released build.
BLOCKER: none
REF: [finding](../findings/2026-12-30-collection-pages-missing-from-sitemap.md), https://explorer.bitcoinuniverse.io/sitemap.xml
