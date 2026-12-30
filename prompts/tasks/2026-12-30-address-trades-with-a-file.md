# Show what an address bought and sold, with a file to keep

STATUS: active
OWNER: UNIVERSE-CODING-CREATE
UPDATED: 2026-12-30T05:56:25Z
DONE: Need confirmed. The largest Ordinals and Runes market ended Bitcoin trading in March 2026, so many people can no longer look up trades they made there. The trades are still on the chain, and the Explorer already reads a sale from a payment.
NEXT: Add a "Trades" view to the address page: every purchase and sale found, totals for each year, value on the day, and a CSV file. It must read older payments in steps, say how far it has read, and never call an unfinished search complete.
BLOCKER: none
REF: branch `feat/address-trades` on top of `feat/block-countdown` | https://decrypt.co/359422/magic-eden-pulls-plug-bitcoin-ethereum-doubles-down-solana | [slow histories](2026-12-30-small-address-histories-time-out.md)

## Accept when

1. A trader sees what the address bought and sold, on any market whose sales are signed by the seller.
2. The page says how many payments were read and what it cannot find: sales made by accepting an offer.
3. The file opens in a spreadsheet with date, type, price, value on the day, network fee and payment.
4. Checked on desktop and phone, on the released build.
