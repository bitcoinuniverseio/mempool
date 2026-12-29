# Explorer: name each page's own address in the first HTML and list collections in the sitemap

STATUS: pending
OWNER: none
UPDATED: 2026-12-29T20:39:08Z
DONE: SOCIAL confirmed that eight page types send the home page as their main address before scripts run, that the sitemap has 16 addresses with no collections or tokens, and that robots.txt has no Sitemap line. No diagnosis or fix started.
NEXT: Reproduce with the steps in the finding, repair, then repeat the same reads on the live release.
BLOCKER: none
REF: [finding](../findings/2026-12-29-explorer-pages-name-home-as-main-address.md)

## Requirements

- The first HTML of each public page names that page's own address, or leaves the link out until the page sets it. The address is the same before and after scripts run.
- The first HTML has the page's own title.
- The sitemap includes `/collections`, `/tokens` and the public collection and token pages. robots.txt points to it.
- The page-specific preview titles and pictures keep working.
- Check `/collection/bitcoin-frogs`, `/rune/840000:3` and `/block/870000` on the live site with scripts off and on.
