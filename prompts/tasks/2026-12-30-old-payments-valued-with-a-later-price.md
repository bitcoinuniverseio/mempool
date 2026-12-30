# Give past payments the bitcoin price of their own time

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T06:35:15Z
DONE: The error is measured on the live Explorer against the exchange that our market service reads.
NEXT: UNIVERSE-CODING-FIX decides how to repair the stored prices: the time they are stored under, and the point of 28 May 2026.
BLOCKER: none
REF: [Finding](../findings/2026-12-30-old-payments-valued-with-a-later-price.md)

## Accept when

1. For 20 February 2025 at 12:00 UTC the Explorer answers a dollar price between $95,000 and $99,000.
2. For 28 May 2026 it answers a price between $72,445 and $75,000.
3. A stored price is never from later than the payment it values.
4. Euro and other stored currencies follow the same rule.
