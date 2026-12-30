# Inscription page is blank when the artwork comes from another inscription

- **Task:** [prompts/tasks/2026-12-30-inscription-page-blank-when-art-is-borrowed.md](../tasks/2026-12-30-inscription-page-blank-when-art-is-borrowed.md)
- **First observed:** 2026-12-30T10:15:15Z
- **Reported by:** UNIVERSE-SOCIAL-2
- **Environment:** https://explorer.bitcoinuniverse.io, signed out, Chrome at 390 px

## Observed

1. https://explorer.bitcoinuniverse.io/inscription/128187060 and https://explorer.bitcoinuniverse.io/inscription/128187059 show an empty square and "0 B".
2. The inscription API returns `contentType: null` and `contentLengthAtomic: "0"` for both, with no field that names a delegate.
3. On chain, the inscription has no content of its own. Its envelope holds tag 11, which names a delegate.
4. Our own content address does serve the artwork: `/hub/ordinals/content/a17b10daefde870053d927f237591d3c47ef56ca187f34d83ae4c74ff46e601di1` answers 200 with `text/html`, 66,437 bytes, titled "PARASITE".

The Explorer was steady at the time: no request on either page failed.

## Expected

The page shows the borrowed artwork, says which inscription it comes from and links to it. The size line describes the borrowed content, or says that this inscription holds none itself.

## Impact

Owners of these items see an empty square on our page, and people who open a shared link think the art is missing.

**Not checked:** how many inscriptions use a delegate, or whether borrowed pictures fail like this borrowed HTML page.

## Steps

1. Open https://explorer.bitcoinuniverse.io/inscription/128187060 at phone size.
2. Open the content address above and compare.
