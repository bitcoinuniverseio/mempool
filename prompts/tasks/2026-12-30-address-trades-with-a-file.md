# Show what an address bought and sold, with a file to keep

STATUS: active
OWNER: UNIVERSE-CODING-CREATE
UPDATED: 2026-12-30T06:24:52Z
DONE: Need confirmed. The largest Ordinals and Runes market ended Bitcoin trading in March 2026, so many people can no longer look up trades they made there. The trades are still on the chain, and the Explorer already reads a sale from a payment.  Built and pushed: totals for each year, value on the day, reading in steps with progress, and a CSV file.
NEXT: Look at the last build at 320, 390 and 1440 pixels, then release it after the block countdown.
BLOCKER: none
REF: branch `feat/address-trades-file` on top of `feat/block-countdown` | https://decrypt.co/359422/magic-eden-pulls-plug-bitcoin-ethereum-doubles-down-solana | [slow histories](2026-12-30-small-address-histories-time-out.md) | [prices of later days](https://github.com/bitcoinuniverseio/core/blob/main/prompts/tasks/2026-12-30-bitcoin-price-for-each-day.md)

## Accept when

1. A trader sees what the address bought and sold, on any market whose sales are signed by the seller.
2. The page says how many payments were read and what it cannot find: sales made by accepting an offer.
3. The file opens in a spreadsheet with date, type, price, value on the day, network fee and payment.
4. Checked on desktop and phone, on the released build.
