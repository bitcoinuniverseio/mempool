# DBTC and every ABSP token in Explorer: find, understand, follow a receipt, go back

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T23:50Z
DONE: Explorer pages at /protocols/absp (list and search by name, address or transaction), /protocols/absp/dbtc and /protocols/absp/<address> (supply, contract, holders, activity) and /protocols/absp/tx/<hash> (receipt). DBTC and All ABSP tokens are the first two buttons on /protocols. Every page has Go to market and Create on Inscribe. DBTC shows its launch facts at once from the reviewed record and says which numbers are not known yet. Checked on phone and desktop, light and dark, with prepared answers, and the full path was walked with the real market and Inscribe pages. On 2026-12-23 at 23:43 UTC the four pages were opened from this branch against the live reader at 390 and 1440 wide: list, DBTC and launch receipt load, an unknown transaction says the receipt is not ready, no sideways scroll, no page errors, no axe violations.
NEXT: After #233 lands, merge develop in, regenerate the operation matrix, run full CI, merge, deploy the frontend, and check live. Search from the main box, the command list, and the short /absp and /dbtc addresses follow in #249.
BLOCKER: #233 must merge first (develop's chain-dashboard test fails until then). The live reader answers since 2026-12-23 22:43 UTC, but only from the launch record ("reference"). Holders, activity and every transaction except the launch answer 503 "index-not-live", so real receipts wait for the BNB Smart Chain index, owned by Codex.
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
