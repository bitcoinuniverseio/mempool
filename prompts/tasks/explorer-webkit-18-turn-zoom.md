# Explorer: WebKit 18.2 zooms and jumps to the top when a page with a fixed bar is turned

STATUS: pending
OWNER: unclaimed
UPDATED: 2026-12-27T08:05Z
DONE: Found on 2026-12-27 in the WebKit 18.2 test browser (Playwright 1.49, build 2104) on Explorer pages at 320 and 390 pixels. After a turn the page is zoomed about two times and stands at the top; after turning back the reading position is lost. A plain page of seven elements with one fixed bar shows the same. In WebKit 26.5 (build 2336) twelve of twelve cases keep zoom and place, our page included. No page crashes. No style was changed because of it.
NEXT: Turn a payment page and the plain page below on a real iPhone with iOS 18 and on one with iOS 26. If iOS 18 shows the fault on the plain page too, decide whether the fixed bar should leave the page while it is turned. If only our page shows it, look for the second cause first. Then move the phone check in CI to a current WebKit beside 18.2, so that both are measured by name.
BLOCKER: A real iPhone or a device service approved by the owner is needed; the test server only has the test browsers. There is also a gap in the explanation: on our page the zoom stayed even when every element was set to static, so the fixed bar may not be the only cause in 18.2. One case with 80,007 elements and a fixed bar lost the old browser, and that run ended at its time limit. Both stay open here.
REF: scripts/universe/visual-qa/mobile-check.mjs, scripts/universe/visual-qa/capture.mjs

## Smallest page that shows it

```html
<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<body style="margin:0">
<p style="overflow-wrap:anywhere">Hello there. (repeated 900 times)</p>
<nav style="position:fixed;left:0;bottom:0;width:100%;height:60px;background:#ccc">bar</nav>
```

Open it with a touch context of 390 by 844, scroll to 249, set the window to 844 by 390, wait 500 ms, set it back.

| Page | WebKit 18.2, turned | WebKit 26.5, turned |
| --- | --- | --- |
| Plain text | zoom 1, scroll 220 | zoom 1, scroll 249 |
| Plain text with the bar | zoom 2.164, scroll 0 | zoom 1, scroll 249 |
| Text and a link at -9999 pixels | zoom 1, scroll 220 | zoom 1, scroll 249 |
| 80,006 elements, no bar | zoom 1, scroll 249 | zoom 1, scroll 249 |
| Mining templates page | zoom 2.049, scroll 0 | zoom 1, scroll 249 |

What did not matter in 18.2: a listener that blocks for 1.5 seconds, a page that is always busy, motion, pictures, clipping, the skip link.
