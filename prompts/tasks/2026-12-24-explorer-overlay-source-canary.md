# Overlay canary for bounded Ord and Atomicals reads

STATUS: in progress
OWNER: Explorer feature session (mempool-feature). It is the only deployer for this window, confirmed by the indexers owner at 02:25 UTC.
UPDATED: 2026-12-24T02:40Z
DONE: backend-apis #301 merged, package built and verified, cutover and rollback rehearsed offline.
NEXT: Main CI green for the release commit, host limits checked again, then one cutover and 15 minutes of comparison.
BLOCKER: Main CI run 51490237636 waits for runners.
REF: Part of `explorer-bitcoinuniverse-io-product-evolution.md`. Follows `2026-12-24-explorer-outage-relay-and-routes.md`.

## Release

| | New | Rollback target (live) |
|---|---|---|
| Commit | `aec38fa389fa610bdbf56ef252ba2ba0601fbdae` | `e5c1e6926c3e64a21df729359723e254ebe36d86` |
| Package run | 51490375028 | 51436282524 |
| SHA-256 | `4e826d44616d36df905ca7d89511918cb910e396de889fd6aab8750d00ebe0c5` | `802763c77bff0f23bfa73c2313a97c06b2d10b32fed866289e4d02894ea47c35` |

Contains #299, #300 (DBTC stays readable while Core is down) and #301. It replaces the staged `a5b7b6947`. No new settings, database changes or dependency changes against the live release.

## Cause of the overlay outages

- **Connections:** a lookup past its deadline was answered, but its reads and retries went on, and nothing limited the total. #301 fixes this.
- **Blocked thread:** the indexers owner sampled the main thread in disk reads of `chain-history.sqlite` from 02:06:37 to 02:07:07. A blocked thread cannot close connections, which explains the CLOSE_WAIT counts. #302 fixes this and goes out separately.

## Offline tests with both real packages

Isolated network, the real release script and the real gateway. systemd and the sources were stand-ins.

Load, 24 callers for 12 seconds per state:

| Sources | Live release: answers, p95, peak source connections | New release |
|---|---|---|
| Healthy | 202, 2.0 s, 500 | 250, 2.5 s, 36 |
| 503 at once | 314, 2.6 s, 425 | 1,062, 0.4 s, 10 |
| Silent | 48, 8.3 s, 169 | 2,522, 0.2 s, 4 |

- Every answer was 200. While the sources failed, 42 positions of a transaction stayed unknown; nothing was reported as empty.
- Full data came back 4.7 s after a silent outage and 7.4 s after 503s. The limit is 30 s plus one read.

Handoffs, with constant requests to the gateway (all answered 200):

| Case | Result |
|---|---|
| Cutover to the new release | Works |
| Rollback to the live release | Works |
| New release does not start | Live release restored by itself |
| Start slower than usual, long wait | Works |
| Start slower than the script waits | **Fails:** the read-only candidate stays in service and needs manual recovery |

The last overlay start on the host took 168 s and the script waits 90 s by default. The cutover therefore runs with `UNIVERSE_EXPLORER_WAIT_SECONDS=600`, after `chain-history.sqlite` has been read into memory once.

## Host limits agreed with the indexers owner

Values at 02:25:39 UTC.

| Limit | Value |
|---|---|
| Full I/O pressure avg300 below 55% and not rising | 45.2% |
| Full memory pressure avg300 below 2% | 0.14% |
| Available memory at least 20 GB | 60 GB |
| Free disk at least 20% | 63% |
| Tunnel sshd below 4,000 of 16,384 open files | 2,679 |

Overlay before the start: 3,634 open files, 20 close-wait on 8380, 0 on 13015. Baseline to be taken again just before the start.

## Failures

- 02:06 to 02:10: public overlay routes timed out again, about 8 minutes after a restart. They recovered without another one.

## #279

Already in `main` and in the live release (`7485f3e4f`, limit of 4, same code apart from one line break). Its owner has been told on the pull request; it stays open for them to close.
