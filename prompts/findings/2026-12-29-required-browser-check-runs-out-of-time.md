# The required "WebKit and Firefox" check runs out of time, so nothing can merge

Found: 2026-12-29T17:44:17Z by UNIVERSE-CODING-CREATE, while waiting to merge the finished Explorer batch.

- **Check:** "WebKit and Firefox" in `.github/workflows/universe-ci.yml`. It is required on `develop`.
- **No pass found:** 17 attempts of this job in the newest 40 runs, all on 29 December 2026: none passed. Two ended with a failure, the others were stopped or skipped.
- **Two time limits are hit:**
  1. Run [52462204227](https://github.com/bitcoinuniverseio/mempool/actions/runs/52462204227) attempt 3 (bd6caaa75) was stopped at the job's limit of 180 minutes. The first of three WebKit parts had not finished after 178 minutes. The same part took about 31 minutes in run 52467284676.
  2. The same run's attempt 1 and run [52467284676](https://github.com/bitcoinuniverseio/mempool/actions/runs/52467284676) (da161deba, only documents changed) both failed in `scripts/universe/visual-qa/late-collections.ci.test.mjs` on Firefox: "what lands late does not move the link in focus" timed out after 900 s, "a section is as high as its placeholder, and no gap is left" after 600 s. No comparison failed: node reports 0 failed and 2 cancelled.
- **In 52467284676** all three WebKit parts passed: 783 pages, no mobile failures.
- **Host at the time:** load average above 200 on master-universe (read at 17:15 and 17:36 UTC).
- **Also seen:** "Artifact storage quota has been hit", so the pictures of a failure are kept on the build host only.
- **Effect:** finished work waits, among it https://github.com/bitcoinuniverseio/mempool/pull/279 and https://github.com/bitcoinuniverseio/mempool/pull/289.
- **Expected:** a change without a fault passes, also on a busy host, and a real fault still fails.
- **Attempt 1 of 52462204227, WebKit:** that step also failed, with three "page.setViewportSize: Target page, context or browser has been closed". The browser went away; no page was found wrong.

Task: [../tasks/2026-12-29-required-browser-check-runs-out-of-time.md](../tasks/2026-12-29-required-browser-check-runs-out-of-time.md)
