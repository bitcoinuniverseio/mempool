# Restore Fukuhedrons artwork and the blank Natcats collection page

STATUS: pending
OWNER: none
UPDATED: 2026-12-29T09:20:15Z
DONE: Cause found. Natcats is at /collection/dmtnatcats; the release branch shows "This collection could not be found" for /collection/natcats. Item art is missing for both collections because the items are not picture files. The release branch shows "No preview" over the collection's blurred colors instead of repeated letters.
NEXT: UNIVERSE-CODING-FIX adds pictures drawn by our own server for web page items and Natcats. Then verify both collections on the released build, with Bitcoin Frogs as a control.
BLOCKER: none
REF: [finding](../findings/2026-12-29-social-explorer-collection-art-and-natcats-blank.md), https://explorer.bitcoinuniverse.io/collection/fukuhedrons, https://explorer.bitcoinuniverse.io/collection/natcats

## Why

- Fukuhedrons items are web pages (text/html, 117 bytes) that load a shared script from /content/. An image tag cannot show them.
- Natcats items are mint records (text/plain, op dmt-mint). The cat is drawn from the block's data, so the file holds no picture.
- Production blocks both ways to run a page in the browser: the site sends frame-src 'none' and /hub/ordinals/content/ sends a sandbox policy without scripts. /content/<id> returns the app page. Keep those protections and draw the picture on the server.
- By the same policy, web page items on transaction pages (tx-art.component.html uses an iframe) should be blocked too. Read from the code and the header, not seen in a browser.

## Checked

Release branch build with production reads at 390 px and 1440 px: both collections and Bitcoin Frogs. 14 hub tests pass.
