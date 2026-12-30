# The address activity list breaks words in two on small phones

Found: 2026-12-29T16:03:36Z by UNIVERSE-CODING-CREATE, on the build of 36063276a with live data. The rule is older than that change: bd6caaa75 and develop have the same styles.

- **Page:** `/address/bc1q6ys9hsmzl5na46zgx9danustm2xurt8y0l08qy`, 360 px wide.
- **Seen:** "Received" shows as "Receive" and "d" on two lines, next to +0.00392147 BTC. In Spanish, "Recibido" shows as "Recibid" and "o" on `/es/address/bc1qfu94jnltypsz625v892gmyqkphqnghzfldjrvn`.
- **Expected:** the word stays whole. The amount stays whole too.
- **At 390 px and wider:** fine.
- **Where:** `frontend/src/app/universe/address-activity/address-activity.component.scss`. The amount never wraps, so the label column gets what is left.
- **Not checked:** 320 px, Portuguese, Chinese, and amounts of 1 BTC or more, which are wider.

Task: [../tasks/2026-12-29-activity-list-splits-words-on-small-phones.md](../tasks/2026-12-29-activity-list-splits-words-on-small-phones.md)
