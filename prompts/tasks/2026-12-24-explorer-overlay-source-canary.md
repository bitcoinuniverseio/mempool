# Overlay canary for bounded Ord and Atomicals reads

STATUS: in progress
OWNER: Explorer feature session (mempool-feature). It is the only deployer for this window, confirmed by the indexers owner at 02:25 UTC.
UPDATED: 2026-12-24T02:48Z
DONE: backend-apis #301 merged, package built and verified, cutover and rollback rehearsed offline.
NEXT: Main CI green for the release commit, host limits checked again, then one cutover and 15 minutes of comparison.
BLOCKER: Main CI run 51490237636 is not finished. Full I/O pressure is above the 10% target on both hosts; no date for reaching it. An exception needs the coordinator's decision.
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

- Every answer was 200. While the sources failed, all 42 lookups of the test transaction stayed unknown. Unknown is not "none": nothing was reported as absent.
- Even with healthy sources the answer says `complete: false` with 21 unknown, because the stand-in Atomicals index does not prove its answers. Recovery below means back to this baseline, not full protocol coverage.

### Recovery after 503s, and the limit on retries

After five failures in a row a source is paused for 1, 2, 4, 8, 16 and then 30 seconds. Each pause ends with one trial read. Recovery therefore waits for the next trial, and depends on how long the outage lasted. The first run (7.4 s against 0.6 s) compared one point of this schedule with a release that never stops asking.

Six callers without a break, 503 at once:

| Outage | New: back to baseline | New: reads per source | Live: back to baseline | Live: reads per source |
|---|---|---|---|---|
| 2 s | 2.2 s | 21 | 0.6 s | about 270 |
| 5 s | 3.2 s | 12 to 14 | | |
| 10 s | 6.5 s | 23 | 0.3 s | about 2,100 |
| 14 s | 1.7 s | 23 | | |
| 20 s | 12.4 s | 24 to 25 | | |
| 25 s | 6.8 s | 18 | 0.3 s | about 2,700 to 3,400 |
| 30 s | 1.4 s | 24 to 26 | | |
| 62 s | 29.6 s | 28 to 30 | | |

- Trials came at about 1, 3, 7, 15, 31 and 61 s, one read per source each. The other reads are the first burst (at most 16 at once) and the health check, which asks `/ready` and `/v1/checkpoint` every 30 s without the gate.
- Worst case: 30 s plus one read. A shorter longest pause, for example 5 s, would cost one read per source every 5 s. That is a possible later change, not part of this canary.

### Real transactions

Six confirmed transactions from blocks 981360 and 981369, one of them a coinbase, 1 to 4 inputs and 1 to 18 outputs.

- Live overlay at 02:39 UTC: all inputs, outputs, amounts and heights equal the Bitcoin backend's. No protocol answered for them, and all lookups were marked unknown.
- The same six through both packages offline: complete answers identical, apart from times, with healthy sources. With failing sources and an empty cache, inputs and outputs stayed exact and all lookups unknown.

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
| Full I/O pressure avg300 below 55% and not rising (under review, see below) | 45.2% |
| Full memory pressure avg300 below 2% | 0.14% |
| Available memory at least 20 GB | 60 GB |
| Free disk at least 20% | 63% |
| Tunnel sshd below 4,000 of 16,384 open files | 2,679 |

INDEXERS.md requires full I/O pressure avg300 below 10% on each host under representative load. At 02:37 UTC it was 51.07% on universe-indexers-1 and 45.04% on universe-indexers-2, so 55% is not accepted as enough. No switch before this is settled.

At 02:46 UTC: 56.05% and 52.81%, both higher than at 02:37. The indexers owner's answer:

- Neither host gets below 10% soon, and there is no date. Both have two spinning disks. Pressure stayed between 44% and 69% whether they did 150 or 295 reads per second.
- Reaching 10% probably needs the busiest databases on faster disks. That is an open capacity gap for the owner to decide.
- The overlay's direct share on universe-indexers-2 is 3 of 172 reads per second. Its indirect share on universe-indexers-1 is not measured.
- Limit they would defend for one overlay switch: avg300 at most 60% on both hosts and not more than 5 points above 15 minutes earlier; journal commits on universe-indexers-2 under 2 s on average; memory, disk and tunnel limits as below.

This is an exception to the 10% target. It needs the coordinator's decision and has not been given.

Overlay before the start: 3,634 open files, 20 close-wait on 8380, 0 on 13015. Baseline to be taken again just before the start.

## Failures

- 02:06 to 02:10: public overlay routes timed out again, about 8 minutes after a restart. They recovered without another one.

## #279

Already in `main` and in the live release (`7485f3e4f`, limit of 4, same code apart from one line break). Its owner has been told on the pull request; it stays open for them to close.
