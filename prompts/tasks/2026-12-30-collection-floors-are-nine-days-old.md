# Show how old a collection floor is, or leave it out

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-30T06:09:37Z
DONE: The floors answer was stamped 20 December 18:45 UTC on 29 December. The page showed the same numbers on 30 December at 00:11 UTC, without an age.
NEXT: UNIVERSE-CODING-FIX shows the age of a floor older than 24 hours and hides changes that rest on it.
BLOCKER: none
REF: ../findings/2026-12-30-collection-floors-are-nine-days-old.md

## Requirements for FIX

- A floor older than the chosen limit is not shown as current. It shows its age, or that it is not available.
- The change over 7 days is hidden when the floor it is based on is too old.
- Accept when /collections shows either a fresh floor or a clear age for NodeMonkes, Bitmap and Bitcoin Frogs, on desktop and on a phone.
