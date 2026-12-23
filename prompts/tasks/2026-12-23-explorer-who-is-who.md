# Turn the labels table into a wall of logos and names

STATUS: in progress
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-23T13:23Z
DONE: /intelligence/knowledge shows known names with their logos. Pools that found blocks this week come first with their share, then names with a logo, then the rest. Search finds a name, a block signature or a payout address. A tapped name opens in place with its signatures, addresses, website and a link to its blocks. Checked locally on phone and desktop, light and dark, with live data, and with made-up answers for missing shares and a failed source.
NEXT: Merge develop in after #233 lands, run CI, get review, merge, deploy the frontend, and check live.
BLOCKER: Develop's chain-dashboard test fails until #233 lands, so CI cannot pass. CI was skipped for this branch and must be run before merge, including the operation matrix check, which cannot run here because a backend package is not installed.
REF: Branch ux/who-is-who-40, based on develop and independent of #237 to #245

## Files claimed

`universe/intelligence-platform`: `knowledge-registry.component.ts`, `knowledge-registry-view.spec.ts`, `knowledge-names.ts` and its spec.

## Notes

- The confidence percentage is no longer shown: every one of the 171 names has the same value. Names that are not verified still say so.
- Asking for a pool logo that does not exist returns a generic picture, not an error. `POOL_LOGOS` lists the real ones and a test compares it with the folder.
