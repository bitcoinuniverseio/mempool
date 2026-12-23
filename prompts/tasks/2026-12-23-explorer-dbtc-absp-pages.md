# DBTC and every ABSP token in Explorer: find, understand, follow a receipt, go back

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T15:26Z
DONE: Explorer pages at /protocols/absp (list and search by name, address or transaction), /protocols/absp/dbtc and /protocols/absp/<address> (supply, contract, holders, activity) and /protocols/absp/tx/<hash> (receipt). DBTC and All ABSP tokens are the first two buttons on /protocols. Every page has Go to market and Create on Inscribe. DBTC shows its launch facts at once from the reviewed record and says which numbers are not known yet. Checked on phone and desktop, light and dark, with prepared answers, and the full path was walked with the real market and Inscribe pages.
NEXT: After #233 lands, merge develop in, run CI, get review, merge, deploy the frontend, and check live. Then, in files #233, #207, #199 and #197 hold today: send 0x addresses, 0x transactions and "dbtc" from the main search box to these pages, add DBTC to the command list, and redirect /absp and /absp/dbtc (both open the home page today).
BLOCKER: Live numbers need backend-apis #295 merged and deployed with UNIVERSE_ABSP_READER_ORIGIN set, and Core's index running. Develop's chain-dashboard test fails until #233 lands, so CI cannot pass. CI was skipped for this branch and must be run before merge.
REF: Branch ux/absp-dbtc-42, based on develop. Contract: backend-apis docs/universe-explorer/absp-reader-v1.md on feat/absp-explorer-reads. Order: core prompts/tasks/2026-12-17-universe-absp-01-dbtc-integration.md

## Files claimed

`universe/absp/*`, `universe/universe-routing.module.ts`, `universe/universe.module.ts`, `resources/universe/protocols/absp.png` and `dbtc.png`.

## Rules these pages keep

- A null number is "not known yet", never zero. A failed read never says a transaction failed.
- Nothing is called final or confirmed, because the reader does not state it.
- DBTC is never offered as mintable, and an answer that says it is gets refused. "Create on Inscribe" is for a new token.
- Tokens are told apart by contract. Only the verified DBTC contract gets the DBTC logo; a shared symbol gets a letter.
- Receipts are linked only for DBTC, because the reader looks up DBTC transactions only.
- Logos are Core's own files (`frontend/public/protocols/logos`).
