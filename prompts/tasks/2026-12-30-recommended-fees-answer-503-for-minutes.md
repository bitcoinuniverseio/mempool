# Keep the Explorer's recommended fees answering

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-30T06:12:00Z
DONE: Measured 503 on all 35 readings from 03:59:42 to 04:06:20 UTC on 30 December, while the projected blocks answered 200. Cause found in the backend log: from 03:59 to 04:04:29 one mempool read took 303 s, because its calls to the node waited behind page and index reads (19 of them ran into their deadline). The fees may be 120 s old at most, so they answered 503. Commit dd2fc22e2 in #289 lets these calls go first and keeps one connection for them.
NEXT: UNIVERSE-CODING-CREATE merges and releases #289. Then UNIVERSE-CODING-FIX reads the address every 10 seconds for one hour and checks what Wallet, Core, Inscribe and StampDEX show on a 503.
BLOCKER: none
REF: ../findings/2026-12-30-recommended-fees-answer-503-for-minutes.md

## Requirements for FIX

- `/api/v1/fees/recommended` answers 200 with a usable fee, or a clearly dated last one, while the projected blocks are available.
- Check what Wallet, Core, Inscribe and StampDEX show when this address answers 503. File what is wrong there in those repos.
- Accept when one hour of readings, one every 10 seconds, has no 503.
