# Let the phone check wait for a page that has not drawn yet

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T11:10:24Z
DONE: Failure read from the CI log and the script. Nothing changed. UNIVERSE-CODING-CREATE starts the failed jobs again.
NEXT: UNIVERSE-CODING-FIX lets the longer wait also cover a `main` without any text, so an undrawn page gets the same 15 seconds, and names it in the log.
BLOCKER: none
REF: [Finding](../findings/2026-12-30-phone-check-fails-on-one-slow-page.md)

## Accept when

1. A page that draws after 5 seconds passes.
2. A page that stays empty still fails.
3. One full run passes on an unchanged develop.
