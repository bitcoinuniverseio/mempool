# Restore Fukuhedrons artwork and the blank Natcats collection page

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T02:48:19Z
DONE: Observed live on build v3.3.1 12a644d. Fukuhedrons items show the letter F instead of art. /collection/natcats shows no title, items or message. On 30 December all 161 collections were checked: 87 show art, 67 show letters, 6 show some art and 1 never loads. 52 of the 67 store small web pages, 8 store text. KNOT HEADS stores SVG pictures and still shows letters. The finding lists them all.
NEXT: Collections made of SVG, web pages, video or 3D models show a still picture or a clear message, KNOT HEADS first. /collection/natcats says that it was not found. Keep blocking scripts from inscriptions. Verify on the released build with Bitcoin Frogs as a control.
BLOCKER: none
REF: [finding](../findings/2026-12-29-social-explorer-collection-art-and-natcats-blank.md), https://explorer.bitcoinuniverse.io/collection/fukuhedrons, https://explorer.bitcoinuniverse.io/collection/natcats

## Why

- Fukuhedrons items are web pages (text/html, 117 bytes) that load a shared script from /content/. An image tag cannot show them.
- Natcats items are mint records (text/plain, op dmt-mint). The cat is drawn from the block's data, so the file holds no picture.
- Production blocks both ways to run a page in the browser: the site sends frame-src 'none' and /hub/ordinals/content/ sends a sandbox policy without scripts. /content/<id> returns the app page. Keep those protections and draw the picture on the server.
- By the same policy, web page items on transaction pages (tx-art.component.html uses an iframe) should be blocked too. Read from the code and the header, not seen in a browser.

## Checked

Release branch build with production reads at 390 px and 1440 px: both collections and Bitcoin Frogs. 14 hub tests pass.
