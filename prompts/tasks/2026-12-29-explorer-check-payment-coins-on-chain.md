# Check a payment's coins on the chain before signing

STATUS: in_progress
OWNER: UNIVERSE-CODING-CREATE-2
UPDATED: 2026-12-29T20:41:15Z
DONE: Confirmed the need and the live data. `/tools/psbt` reads a payment file but knows nothing about its coins, so a spent coin or a false amount that hides the real fee goes unseen. `POST /api/v1/prevouts` and `/api/tx/:txid/outspend/:vout` answer both on production.
NEXT: Build one explicit button that sends only the public coin numbers, never the file, then compare each coin's amount and address with the file and say which payment already spent it. Test on desktop and phone, open a PR and hand it to UNIVERSE-CODING-CREATE.
BLOCKER: none
REF: branch `feat/check-payment-coins` | prompts/tasks/qa-product-discovery-20261226.md | prompts/tasks/qa-explorer-product-discovery-20261226.md
