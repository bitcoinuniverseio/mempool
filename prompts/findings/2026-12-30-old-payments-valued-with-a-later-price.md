# Old payments show the bitcoin price of up to a week later

- **Severity:** high. The dollar value of a past payment can be wrong by up to 21.8 percent.
- **Where:** live Explorer, `/api/v1/historical-price`, and every page that shows a value on the day: payments, address history, blocks.
- **Seen:** 2026-12-30. For 20 February 2025 at 12:00 UTC the Explorer answers $84,089.80. Bitcoin opened that day at $96,632.03 and closed at $98,347.20. $84,089.80 is the price of 26 February at midnight.
- **Pattern:** the stored prices are a week apart until 28 August 2025 and a day apart until 28 June 2026. Each one is the closing price of its week or day, stored under the time at which that week or day began. Compared with the exchange's opening price of the same date, 138 weekly prices since January 2023 are 3.72 percent off in the middle and 21.8 percent at worst. Compared with the end of their period they are 0.02 percent off. For 304 daily prices it is 1.51 percent and 18.1 percent.
- **Also:** the price of 28 May 2026 is $64,035.80. The lowest trade of that day was $72,445.11. This one point is wrong in itself.
- **Related work:** branch `feat/address-trades-file` reads the opening price of every day since 2023 from our own market service, in dollars. It does not change the stored prices, other currencies, or years before 2023.
- **Task:** [prompts/tasks/2026-12-30-old-payments-valued-with-a-later-price.md](../tasks/2026-12-30-old-payments-valued-with-a-later-price.md)
