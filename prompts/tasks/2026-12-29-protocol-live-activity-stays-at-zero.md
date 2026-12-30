# Explorer: make Live activity on protocol pages follow new transactions

STATUS: active
OWNER: UNIVERSE-CODING-FIX
UPDATED: 2026-12-30T06:30:12Z
DONE: SOCIAL watched the Runes page three times and the Ordinals page once, for 60 to 90 seconds each. The counter stayed at 10 or fewer transactions checked, with no matches. No diagnosis or fix started. Fixed on branch fix/live-protocol-activity. Checked with live data: the counter rises on Runes and Ordinals, and matches appear on both (Runes 1 of 26 transactions in 43 s).
NEXT: Pull request after #289 is merged, then release and check both pages live.
BLOCKER: none
REF: [finding](../findings/2026-12-29-protocol-live-activity-stays-at-zero.md)

## Requirements

- The number of transactions checked keeps rising while the page is open and new transactions arrive.
- Runes and Ordinals matches appear in the box during normal network activity.
- If the feed is slow or unavailable, the box says so instead of showing a zero that looks like a result.
- Check the two requests that answered 404 and either serve them or stop asking for them.
- Repeat the check on other protocol pages, which were not tested.
