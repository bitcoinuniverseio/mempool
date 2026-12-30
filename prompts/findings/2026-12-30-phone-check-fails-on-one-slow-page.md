# The phone check fails when one page is still empty on a busy build host

- **Repo and area:** mempool, `scripts/universe/visual-qa/mobile-check.mjs`, required check `Mobile and adaptive layout`.
- **Seen:** 30 December 2026, run 52686908930 attempt 3 of pull request 289 (80df4b075), host load between 70 and 100. The only failure among 978 measured pages was `zcash-docs@phone-320: the page shows nothing, so nothing on it was checked`.
- **Not the page:** the same page passed at the six other window sizes in the same run.
- **Cause, from the source:** after opening a page the check waits 2.4 seconds, and up to 15 more only while `main [aria-busy="true"]` exists. A page that has drawn nothing yet has no such placeholder, so it gets no longer wait and counts as empty. The log has no "still loading" line for this page, which fits. One slow start then costs a whole 65-minute check and holds the release.
- **Effect:** the Explorer batch cannot be merged, although nothing is wrong with it.
- **Task:** [prompts/tasks/2026-12-30-phone-check-fails-on-one-slow-page.md](../tasks/2026-12-30-phone-check-fails-on-one-slow-page.md)
