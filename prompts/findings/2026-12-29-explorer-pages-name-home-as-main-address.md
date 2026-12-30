# Explorer: every page first names the home page as its main address, and the sitemap has no collections

- **Task:** [prompts/tasks/2026-12-29-explorer-pages-name-home-as-main-address.md](../tasks/2026-12-29-explorer-pages-name-home-as-main-address.md)
- **First observed:** 2026-12-29T20:39:08Z
- **Reported by:** SOCIAL (UNIVERSE-SOCIAL-2), while checking how search engines see the pages we share
- **Environment:** https://explorer.bitcoinuniverse.io, signed out. Plain HTTP reads, then headless Chrome 1280x800

## Observed

1. The HTML the server sends for every page checked contains `<link id="canonical" rel="canonical" href="https://explorer.bitcoinuniverse.io">`. Checked: `/collections`, `/collection/bitcoin-frogs`, `/collection/nodemonkes`, `/tokens`, `/runes`, `/rune/840000:3`, `/protocols` and `/block/870000`.
2. After the page's scripts run, the link changes to the page's own address. Confirmed on `/collections`, `/collection/bitcoin-frogs`, `/rune/840000:3` and `/mining`.
3. The same first HTML has the title "Universe Explorer" on each of the four pages where it was read (`/`, `/collections`, `/collection/bitcoin-frogs`, `/rune/840000:3`). The `og:title` is already specific to each page.
4. `/sitemap.xml` lists 16 addresses. It has no `/collections`, no `/tokens` and no collection or token page.
5. `/robots.txt` has no Sitemap line.

## Expected

1. The first HTML names the page's own address, or leaves the link out until the page sets it. Google asks for the same address before and after scripts run: https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics
2. The first HTML has the page's own title.
3. The sitemap covers the public collection and token pages, and robots.txt points to it.

## Impact

Crawlers that do not run scripts are told each collection page is a copy of the home page. Those that do run scripts get two different answers. Most @bitcoinunified posts link to these pages. A web search for the Explorer by name on 29 December returned other explorers and an unrelated project, not this site. That search does not prove this is the cause.

## Steps

1. `curl -s https://explorer.bitcoinuniverse.io/collection/bitcoin-frogs | grep canonical`
2. Open the same page in a browser and read the link again after it loads.
3. `curl -s https://explorer.bitcoinuniverse.io/sitemap.xml` and `curl -s https://explorer.bitcoinuniverse.io/robots.txt`

The cause has not been diagnosed.
