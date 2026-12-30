# No em dash and no en dash in anything a reader sees, in any language

STATUS: in review
OWNER: explorer.bitcoinuniverse.io design-task
UPDATED: 2026-12-24T01:45Z
DONE: Ranges read "1 to 10". A missing value reads "Not known", or "?" in counts and tight cells. The one dash in the German text is gone. The text check now covers both dashes, however they are written, in the pages and in all translations. The staking page showed its smallest stake in BTC and its largest in sats under one unit; both are now in BTC.
NEXT: After #233, #248, #249 and #257, retarget to develop, merge develop in, regenerate the operation matrix, run full CI, merge.
BLOCKER: Two lines are left for the owners of #192, #197 and #199: the fee beside an address in transactions-list.component.html, and the row range in data-studio.component.html. The check names both, so it fails if another dash appears there.
REF: Branch ux/no-dashes-47, based on ux/minimal-visual-31. The explorer feature-task agreed to these lines in the files #207 holds.
