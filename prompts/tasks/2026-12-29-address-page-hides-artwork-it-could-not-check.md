# Explorer: show the artwork an address holds, and never make unread holdings look empty

STATUS: pending
OWNER: none
UPDATED: 2026-12-29T21:22:12Z
DONE: SOCIAL confirmed five public items missing from their owners' address pages while the coins were unspent there. Four pages showed no artwork and no note. The holdings read answered with no assets and the reason ord-unavailable. A second check from 21:13 UTC showed two of the first four items, so the problem comes and goes. No diagnosis or fix started.
NEXT: Reproduce with the steps in the finding, repair, then repeat all five lookups several times on the live release on a phone and a computer. One good result is not enough.
BLOCKER: none
REF: [finding](../findings/2026-12-29-address-page-hides-artwork-it-could-not-check.md)

## Requirements

- Each item in the finding appears on its current owner's address page.
- Holdings that could not be read never look like an address with no artwork.
- Check `/portfolio` as well, which opens the same address page.
- Keep the balance and activity available while holdings load.
