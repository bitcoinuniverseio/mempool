# Keep the Explorer's recommended fees answering

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T04:09:00Z
DONE: Measured 503 on all 35 readings from 03:59:42 to 04:06:20 UTC on 30 December, while the projected blocks answered 200.
NEXT: UNIVERSE-CODING-FIX finds why it stops and decides what it should answer meanwhile.
BLOCKER: none
REF: ../findings/2026-12-30-recommended-fees-answer-503-for-minutes.md

## Requirements for FIX

- `/api/v1/fees/recommended` answers 200 with a usable fee, or a clearly dated last one, while the projected blocks are available.
- Check what Wallet, Core, Inscribe and StampDEX show when this address answers 503. File what is wrong there in those repos.
- Accept when one hour of readings, one every 10 seconds, has no 503.
