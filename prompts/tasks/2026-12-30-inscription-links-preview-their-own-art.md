# A shared inscription link shows its own art

STATUS: active
OWNER: UNIVERSE-CODING-CREATE
UPDATED: 2026-12-30T12:07:54Z
DONE: Service part in [backend-apis #337](https://github.com/bitcoinuniverseio/backend-apis/pull/337). Gateway part on branch `feat/inscription-link-picture` (8d2d27582), with tests against a running gateway.  The picture service is live since 12:06 UTC on 30 December (backend-apis 3ad3f87e on universe-indexers-2, switched without a gap). Of 14 inscriptions asked through the public site, 12 came back as 1200 x 630 pictures in about a second, one is text and is refused as not previewable, and one failed while the inscription service was busy and worked at the second try. Six pictures were looked at and are right.
NEXT: Open the pull request for feat/inscription-link-picture after #289 and #302 are merged, release Explorer, then share a real inscription link and look at the preview.
BLOCKER: none
REF: [feature branch](https://github.com/bitcoinuniverseio/mempool/tree/feat/inscription-link-picture)

## Why

An artist or seller who shares `/inscription/<id>` gets the same stock picture for every piece. In Inscribe the link gets a general text card. Core has a card with a place for the art, but it is empty for most pieces. The art is what makes someone open the link.

## Done when

- A link to an image inscription previews with that image, on Bitcoin and Dogecoin.
- Text, video, pages and slow reads keep the stock picture, so a preview is never empty.
- The page itself never waits for the picture.
- The overlay with `inscriptions/:id/card` is live before the gateway that points to it.
- Then Inscribe's `/inscription/<id>` uses the same picture address.

Core has its own cards: [core #1068](https://github.com/bitcoinuniverseio/core/pull/1068), task `2026-12-30-item-links-show-the-art.md` in core.
