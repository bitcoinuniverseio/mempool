# A shared inscription link shows its own art

STATUS: active
OWNER: UNIVERSE-CODING-CREATE
UPDATED: 2026-12-30T11:32:38Z
DONE: Service part in [backend-apis #337](https://github.com/bitcoinuniverseio/backend-apis/pull/337). Gateway part on branch `feat/inscription-link-picture` (8d2d27582), with tests against a running gateway.
NEXT: Merge #337 and install the overlay. Open the Explorer pull request after #289 and #302, release it, then share a live link and look at the preview.
BLOCKER: none
REF: [feature branch](https://github.com/bitcoinuniverseio/mempool/tree/feat/inscription-link-picture)

## Why

An artist or seller who shares `/inscription/<id>` gets the same stock picture for every piece. In Inscribe the link gets a general text card, and in Core no preview at all. The art is what makes someone open the link.

## Done when

- A link to an image inscription previews with that image, on Bitcoin and Dogecoin.
- Text, video, pages and slow reads keep the stock picture, so a preview is never empty.
- The page itself never waits for the picture.
- The overlay with `inscriptions/:id/card` is live before the gateway that points to it.
- Then Inscribe's `/inscription/<id>` and Core's item pages use the same picture address.
