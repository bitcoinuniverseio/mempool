# DBTC in the main search, and the old /absp links

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T16:31Z
DONE: The main search box and the command list open DBTC by name, any 0x contract and any 0x transaction. /absp, /absp/dbtc, /absp/<address>, /absp/contract/<address>, /absp/tx/<hash>, /dbtc and /tx/<0x hash> open the pages from #248. Checked on phone and desktop with the token reader absent.
NEXT: Merge after #233 and #248. This branch contains both, so its own diff is small once they land.
BLOCKER: #233, then #248.
REF: Branch ux/absp-search-43.

## For #207, #199 and #197, which edit the same files

- universe-identifier.ts: one kind, one label and one line in classifyUniverseQuery. The rules live in absp/absp-search.ts.
- search-form.component.ts: one early return for exact 0x references and names, and one branch for other chains.
- command-candidates.ts: the chain label of these matches is BNB Smart Chain.
- master-page.module.ts: one line, ...ABSP_LINKS, above tx/push. The links live in absp/absp-links.ts.
