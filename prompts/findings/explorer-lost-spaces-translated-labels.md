# Numbers and labels run together on the translated Explorer pages

[Task](../tasks/explorer-lost-spaces-translated-labels.md)

## Observed

On 29 December 2026 at 06:26 UTC the repository's text check failed on branch `design/release-polish-20261229` at `1527f8be2`. It names four places where the space between two tags is dropped by the build:

- `frontend/src/app/universe/hub/universe-showcase.component.html`, lines 22 and 23: the number of collections and the number of protocols on the home page.
- `frontend/src/app/universe/protocol-directory/protocol-directory.component.html`, lines 9 and 12: the dot before "Live" and "Not live yet".

This comes from the check and the source. It was not looked at in a browser.

## Expected

The number and its word are separated, and `node scripts/universe/check-text.mjs` passes. The check says how these spaces are written.

## Impact

The home page would read like "12collections". The required checks refuse the branch, so its other work cannot be released: following the device's light or dark setting, and the Spanish, Portuguese and Chinese labels. Production does not have this fault, because the branch was never released.

## Platform

Web, all sizes and languages.

## Steps

1. Check out `1527f8be2`.
2. Run `node scripts/universe/check-text.mjs`. It ends with "Text gate found 4 banned item(s)".

## Checked on the same work

Merged with `feat/inscription-onward-links` it has no conflicts, and 167 tests for the theme, locales, search, hub, protocol directory and ABSP pages pass.
