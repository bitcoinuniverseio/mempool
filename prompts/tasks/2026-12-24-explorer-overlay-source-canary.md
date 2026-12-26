# Overlay canary for bounded Ord and Atomicals reads

STATUS: in progress
OWNER: Explorer feature session (mempool-feature). It is the only deployer for this window, confirmed by the indexers owner at 02:25 UTC.
UPDATED: 2026-12-24T03:33Z
DONE: backend-apis #301 merged, main CI 51490237636 green, package built and verified, cutover and rollback rehearsed offline.
NEXT: Load reduction on both hosts with the indexers owner. When every gate passes: check all limits again, one cutover, 15 minutes of comparison.
BLOCKER: Full I/O pressure avg300 must be below 10% on both hosts. The coordinator decided on 2026-12-24: no exception and no hardware orders. At 03:03 UTC it was 53.58% and 45.49%.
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
- **Blocked thread:** the indexers owner sampled the main thread in disk reads of `chain-history.sqlite` from 02:06:37 to 02:07:07. A blocked thread cannot close connections, which explains the CLOSE_WAIT counts. #302 fixes this. Merged as `08cdebc82c71e6507ad387bf0a7e73d6350a8531`, main CI run 51498907505 green. It is not in this package and gets its own release after this canary. Package 51506764482-1, SHA-256 `a62c52db521883abb361fe75ba08070d7184ca7c56f016a049f8943395a452a0`, built from exactly that commit through the branch `release/overlay-08cdebc82`; archive, CI log, provenance and RELEASE-SHA agree. Not live. Order: #301 alone, then this, then #303.

## Offline tests with both real packages

Isolated network, the real release script and the real gateway. systemd and the sources were stand-ins.

Load, 24 callers for 12 seconds per state:

| Sources | Live release: answers, p95, peak source connections | New release |
|---|---|---|
| Healthy | 202, 2.0 s, 500 | 250, 2.5 s, 36 |
| 503 at once | 314, 2.6 s, 425 | 1,062, 0.4 s, 10 |
| Silent | 48, 8.3 s, 169 | 2,522, 0.2 s, 4 |

- Every answer was 200. While the sources failed, all 42 lookups of the test transaction stayed unknown. Unknown is not "none": nothing was reported as absent.
- In these runs the healthy baseline was `complete: false` with 21 unknown. That was a fault in the stand-in, see the next section. Recovery below means back to that baseline.

### The 42 unknowns by cause

The test transaction has 21 inputs and outputs, and each is looked up in Ord and in Atomicals. New package, one cause at a time:

| Sources | Unknown | Protocols answered |
|---|---|---|
| Both healthy, Atomicals names a separate Bitcoin block hash | 0, `complete: true` | all six |
| Atomicals gives its own state hash as the block hash | 21 | Ordinals, rare sats, Runes |
| Atomicals names no block hash | 21 | Ordinals, rare sats, Runes |
| Only Ord answers 503 | 21 | Atomicals, realms, subrealms |
| Only Atomicals answers 503 | 21 | Ordinals, rare sats, Runes |
| Both answer 503 | 42 | none |

So in the 503 runs 21 were binding errors, already there before the outage, and 21 came from the 503s. The stand-in used one value for both hashes, which the reader rejects on purpose.

Live, 02:50 to 03:04 UTC. Two transactions had 38 and 6 unknowns, two for each input and output, and none out of coverage:

- **Atomicals half: binding.** The index answers in 8 ms, but its projection stands at 969052, 12,204 blocks behind its provider, and `bitcoinBlockHash` is null. These stay unknown at any load until the projection is rebuilt.
- **Ord half: saturation.** The proxy on 8385 answered 200, 503 or nothing, with 126 of its 127 clients coming through the tunnel. Ord itself answered the same outputs in 0.6 and 1.7 s. This split is inferred: the public answer does not name the cause per source.
- Without saturation, those two outputs would count as out of coverage, not as covered: Ord says `indexed: false` for them. Both are spent, and one is above Ord's height of 981141.

### Block hashes against electrs, each at its own height

| Source | Height | Result |
|---|---|---|
| Ord | 981141 | Equal, 241 blocks behind |
| Chainbloom | 981377 | Equal |
| Drops and OP_DROP | 981364 | Equal |
| Mezcal, Bitcoin backend | 981382 | Equal |
| TAP | 919930 | Equal, far behind |
| DMT | 919430 | Equal, far behind |
| Atomicals provider | 981256 | Equal |
| Atomicals projection | 969052 | Not comparable: it gives a state hash and no block hash |

### A busy Ord: quick 503 or short queue

8 lookup places at the proxy, 40 ms per lookup, 6 callers, 25 s:

| Proxy | Live release: answers without unknowns | New release |
|---|---|---|
| Quick 503 | 0 of 455 | 2 of 419 |
| Queue of up to 64 | 209 of 209, p95 0.9 s | 195 of 195, p95 1.3 s |

Neither release reads `Retry-After`. The indexers owner, who is changing the proxy, was advised to use a short bounded queue.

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
| Full I/O pressure avg300 below 10% on both hosts (first agreed as 55%, not accepted) | 45.2% |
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

The coordinator refused this exception. The 10% target applies. The indexers owner started reversible pause tests at 02:58 UTC: Counterparty candidate and Atomicals ElectrumX on universe-indexers-1, Alkanes on universe-indexers-2.

Overlay before the start: 3,634 open files, 20 close-wait on 8380, 0 on 13015. Baseline to be taken again just before the start.

### How the start is checked

Read-only, one watch for both hosts. All limits must hold for 15 minutes:

1. The pressure watch reads both hosts about every 5 to 6 minutes.
2. At the first reading below 10% on both hosts, all limits are measured in full. This is the baseline.
3. After 15 minutes (780 to 1,200 s) all limits are measured again. Disk pressure may be at most 5 points above the baseline.
4. Every reading in between must be there, in order and below 10%. A gap of more than 420 s, `nan`, `inf`, an empty or unreadable value, or one reading at 10% or more ends the window. The next eligible reading starts a new one.

Until 03:09 UTC the check had two faults: the watch did not write the row that the 15-minute comparison needs, and `nan` would have passed every limit. Neither led to a start. 26 offline tests cover the new check.

Both packages were hashed again at 03:10 UTC. Both match their own job logs. The digest is checked once more on the host before the install.

### Load reduction

Pause tests by the indexers owner, 2026-12-24, share of time under full I/O pressure from the exact counter:

| Host | Time (UTC) | State | Pressure | Reads/s |
|---|---|---|---|---|
| universe-indexers-1 | 03:00:17 | Baseline | 54.6% | 237 |
| | 03:03:49 | Counterparty candidate paused | 49.9% | 235 |
| | 03:07:19 | ElectrumX paused as well | 41.9% | 251 |
| universe-indexers-2 | 03:00:15 | Baseline | 43.0% | 171 |
| | 03:03:45 | Alkanes paused | 46.5% | 170 |
| | 03:06:15 | Running again | 49.0% | 163 |

- Pausing single jobs does not reach 10%: other jobs use the freed disk time. The owner expects 10% only when the catch-ups are finished, and has no date.
- The Counterparty candidate belongs to the StampDEX coordinator. It was paused by mistake, runs again without loss, and will not be paused again.
- Ord proxy, live since 03:19:22: status reads take 1 to 5 ms (before: 6 to 8 s or failure). Output lookups wait up to 3 s in a queue of 160. In 30 s, 2,623 lookups were still refused.

Where the lookups come from: scans of whole blocks. One starts for each opened block page and one at each new tip.

- 20 s on universe-indexers-2 from 03:29:13: 13,386 lookups for 4,518 transactions, while four different blocks were asked for. Of 60 sampled transactions most were in old blocks (around 944,900, 885,290 and 877,237), which Ord holds. A few were in blocks Ord has not reached.
- **Correction:** the first sample, 15 s from 03:22:03, was read as scans of new blocks only. The larger part is many old blocks scanned side by side, each to its end after the reader has left.
- **Fix:** backend-apis #303, merged as `434ec551212cae73ec4620fee70aaf8090cb9bf2`, main CI 51503346256 green, not live. Package 51504860565-1, SHA-256 `2735fcb14bdcebb6bb19a71864adb207d407df973b0d2b2b3f7116bbaa6235d0`, started by Codex; the archive, the CI log, the provenance and RELEASE-SHA agree (checked again 04:10). One scan at a time, stopped when nobody has asked for the block for two minutes, at most 8 lookups open per source, and no lookups at sources that cannot answer for the block. It needs its own release after #301 and #302.
- The live release has no setting that turns the scans off.
- `POST /outputs` and `POST /inscriptions` pass through the Ord proxy since 03:26:48. Before, it answered 501, so block and address inventories got no Ord data. Not yet confirmed with a real batch.
- Tunnel sshd: 1,295 open files at 03:30:04, limit 4,000.
- **Block summaries built while a source was behind:** they stay as they are until they leave the cache. #303 makes this more frequent, because it leaves a source out for the whole block when it is one block behind at a new tip. Fix: backend-apis #304, merged as `678ee07fd85fe8a10a15691a971436e8e209667f` after green CI 51511386829; main CI 51513733714 green, not live. Package of #303 and #304 together: 51514677273-1, SHA-256 `379ca4a3e56bce518a4777c7c79bac8889310124acbb5685cdff4e7c2ea2d035`, checked against the CI job log. A source that could not answer is asked again at most once a minute, and the block is read again once it can. #303 and #304 should go live as one release, so the #303 package is not to be used alone.

### Address reads at Electrs

Traced by the indexers owner in 60 s: 304 history reads for 105 addresses, and 610 height reads for two heights. That is 152 views: each reads its page twice and checks two heights before and after itself (152 x 4 = 608).

What #256 did with them: neither. It shared address summaries only. History pages and the height checks are added on `integrate/outage-recovery`, not live.

Replay of 152 views in 60 s, 105 addresses, at random times, against a stand-in index, all versions at once:

| Page takes | Version | Views answered | p95 | Height reads | History reads |
|---|---|---|---|---|---|
| 5 ms | Live `404371b31` | 152 | 171 ms | 608 | 304 |
| 5 ms | New | 152 | 106 ms | 328 | 304 |
| 1 s | Live `404371b31` | 2 | 8.6 s | 308 | 152 |
| 1 s | New | 152 | 2.4 s | 316 | 300 |

- History reads stay at 304 on a fast index: pages are shared only while a read is open, and each view needs its second read. Answers are not stored.
- Reorg: the check before a read may be at most 1 s old. The check after it always starts after the read has ended. A block replaced at the same height during the read fails every reader (tested).
- Isolation (tested): a reader who leaves does not end the check of the others, one failure is not passed to later readers, and abandoned slow histories leave room for other addresses.
- **Own fault, found by the replay:** `f24e34ed5` allowed two history reads at a time and let an abandoned one hold its place for 120 s. With 1 s per page, 15 of 152 views were answered. Now eight at a time, 30 s. It was never released.
- **Retries beyond 120 s (found by Codex):** #256 closed its request after 120 s while Electrs went on, and the next reader started the same work again. `2651e5bae` made that 30 s for history pages. Replay, time scaled 1:100, one address that needs ten minutes of index work and is tried every 20 s:

| Version | Jobs started at the index | Open at once |
|---|---|---|
| Live, every attempt its own request | 30 | 30 |
| #256, closes after 120 s | 5 | 5 |
| Now | 1 | 1 |

  A long read now gives its place to other addresses but stays open, and later readers join it. At most 8 summaries and 12 history pages can be open per backend. The log line `[index-read]` states kind, duration and number of open reads, never the address, so this client's share of the index work can be attributed. Not tested against a real Electrs. Every history row still costs a slow lookup there; that is in Electrs, not in this client.
- The disk load comes from the summaries of a few very large addresses (indexers owner, 75 s from about 03:40). Sharing those is the original part of #256.

### Why the 10% limit depends on #256 on universe-indexers-2

- 03:59:25, full I/O pressure avg300 per service: Electrs 90.05%, the next one (DMT) 6.20%, host 67.26%. Indexers owner: the disk itself had room, the jobs wait in the Electrs read cap (90/s). A trial with 180/s runs until about 04:14.
- Explorer backend log, 02:06 to 03:59: 815 summary reads failed at the first Electrs answer. In 802 the caller hung up, after 5.3 s at the median. 13 reached our 15 s limit. Since 02:50 there are 124 to 189 failed address reads per ten minutes.
- Electrs works on after a caller has gone, so repeated reads of a large address add jobs. #256 shares them; it is not live.
- The caller is a web crawler, ExaSearchBot. Codex, public log 03:36 to 04:06: 335 of 340 hang-ups (HTTP 499) on the address API, 345 different addresses and 25 different subpaths. So sharing reads alone would not have fixed it. Indexers owner, 100 s up to about 04:05: all 16 calls to `/api/v1/address/X` and all 5 to `/address/X/txs` at the backend came from it.
- **Crawler limit, live since 04:07:10 (Codex):** only this crawler, GET `/api/address/` and `/api/v1/address/`, 2 per minute together, burst 1, otherwise 429. Other clients keep their answers. No second rule from here.
- The limit started during the 180/s trial. Failed address reads had already fallen to 4 to 9 a minute from 04:01, before it. Effects of the two are only separable at the same cap, before and after.
- **Result of the crawler limit, both at 90/s, 15 minutes each:** failed address reads fell from 152 (03:40 to 03:55) to 40 (04:10 to 04:25). The pressure did not fall: Electrs still read at its full 90/s at 04:27, its own avg300 was 89.96%, the host's 57.44%. Probably old reads that are still finishing.
- Indexers owner, about 04:32: 29 Electrs threads read from disk (49 before the limit), 27 of them created before 04:07. A thread can be reused, so this is not exact. In 35 s at about 04:31 no new long read started.
- Since about 04:36 the owner runs 180/s for up to 20 minutes, with automatic return to 90, so that the old reads end sooner. One job waiting in the cap already counts as pressure; the owner decides on the cap with Codex after this run. The 10% limit is unchanged.
- **The old reads do not finish by themselves.** Indexers owner: 180/s from 04:36 to 04:41 left 30 reading threads and 56.3% on the host. At 04:46, 28 of 31 were still from before 04:07. Proposed: one planned Electrs restart, about 5 minutes without answers. The owner agreed to wait and do it with the backend release that contains #256, at a time settled with Codex, or earlier only if answers get slow.
- What an Electrs outage does to the live backend: address summary and history answer 502 `upstream-unavailable`, never an empty address. Fees, tip, blocks, mempool and the backend's own UTXO route do not read Electrs. Isolated test of the live address reader: cut off during 20 reads, all failed cleanly, no fatal error, the first 10 reads after the return succeeded. The whole backend was not tested.
- Suggested time: with the backend release that contains #256. A restart alone does not open the gate, because universe-indexers-1 is above the limit too (58.45% at 04:45). Correction: a leftover read-only TAP query of the indexers owner ran there from 04:22:55 to 04:48:38, about 3 MB/s, so readings in that time are higher than normal.
- **Second crawler limit (Codex), live since 04:20:19:** the same crawler, 2 per minute per group for transaction, block transaction and outspend reads and for overlay inventory, transactions, inscriptions and blocks. The address limit of 04:07 is unchanged. So the 15 minutes from 04:10 to 04:25 above contain two states. From 04:10 to 04:20, with the address limit alone, there were 22 failed address reads in ten minutes, against 152 in the 15 minutes before any limit. Codex, public log, matched six-minute windows around 04:20:19: hang-ups of the crawler 123 to 2.
- **universe-indexers-1** has no single cause. Indexers owner, without the leftover TAP query: 57.7% at 04:49, 59.5% at 04:55, 61.9% at 04:58. The disk was 100% busy. Reads per second from 04:57:31, 30 s: Bitcoin Core 63, Ord 44, Atomicals 35, TAP service 30, ElectrumX 26, Counterparty candidate 18, TAP writer 15, all together 248. The owner expects less than 10% only when the catch-ups finish.
- **Source labels, backend-apis #305, merged as `8c251b4a455a05cdfcc0d1b7f1602ee4a77d6d49`, PR CI 51514674283 and main CI 51516275732 green, not live:** Drops had stopped at 01:09 and was shown as ready at 28 blocks behind. A source is now shown as behind after about two hours of blocks (12 for Bitcoin). The evidence limit of 144 is unchanged, so old transfers stay verifiable. A 503 on `/v1/checkpoint` is reported as unavailable, not as an invalid answer. The owner restarted the Drops scanner at 04:53:25.

- **Block scans also load the Atomicals service.** Indexers owner, 05:21 UTC: about 960 `/v1/atomicals/utxos/` requests in 14 s through the tunnel, single requests not traced. The live version asks it about every output of a block, although its index stands at 969052. #303 asks once per block and then skips it. If that one question failed, the scan still ran; backend-apis #306 uses the last stated height instead.
- **Catch-ups, indexers owner:** no time estimate for any of them. ElectrumX is closest by block count, 85 behind at 05:13, about 7.4 minutes per block. Ord is the most important, because Dust20, Bitmap and Names wait for it; it has been saving since 01:47:58. The TAP writer has been in one save since 23 December 06:38. The Atomicals service catch-up is paused since 05:10; pressure was 62.1% at 05:20, because ElectrumX used the freed disk time.

## Disk recovery plans, 24 December, 05:30 UTC

The limit stays: full I/O pressure (avg300) below 10% on both hosts before any release. The indexers owner is the only operator of universe-indexers-1. The owner agreed to both plans, with the change for Electrs below.

**universe-indexers-1**

- Measured by the owner, 05:25: 257 and 252 reads per second in total, disk 100% busy. Atomicals service 15.6 and 15.1 with 84 and 115 output lookups per second, so at most 6%. Ord 42 and 39. TAP 12, with 6 and 4 requests in 30 s.
- #303 and #306 end about 100 useless lookups per second there. They will not bring the host below 10%.
- Order: Core, transaction checks and live reads first; Ord and the TAP writer finish their saves; ElectrumX gets the spare time at batch boundaries; the Atomicals catch-up stays paused until ElectrumX has a verified checkpoint, then fills the missing range with hash checks. TAP reads and the Counterparty candidate stay. Reads and pressure are measured after each finished save. Starting point 05:29:13: 269 reads per second, pressure 59.3%, ElectrumX 110, Ord 37, Core 35.

**universe-indexers-2**

- md3: 100 reads per second, 90 of them at the cap of Electrs. The two disks are 35 and 36% busy, about 20 ms per read. Pressure 51 to 52% for the host and 88% inside the Electrs service.
- Electrs had 29 threads waiting for the disk with 7 client connections open, so at least 22 jobs were probably for clients that had left. The backend logged 6 address lines in 10 minutes.
- Conclusion, not proven: the pressure is old Electrs jobs waiting at the cap, not a full disk.
- Cause of the long jobs, found by the owner in the v3.3.0 source: for every history row, Electrs looks up the block of the transaction on disk, although the row already holds the height. The fix trusts that height except where a second block was ever seen. It is written, not built or tested, and its effect is not measured. It needs no reindex.
- Order: one Electrs restart that brings the tested fix, not a restart only to clear old jobs. The stop is not rehearsed. v3.3.0 waits for running requests and is killed after 5 minutes; the last start took 4 min 45 s. So stop and start under five minutes is not shown. The cap stays at 90. Waiting threads are counted every 10 minutes for an hour from 05:33.
- Tests asked for: a block replaced while running, the moment before its replacement arrives, a replacement during a stop or a kill, and equal answers of both programs at the same tip.

**Lookups above what an index has reached:**

- backend-apis #307, transaction, address and portfolio reads, merged 06:49 UTC as `d1aa6797cd4ed81fe1622f7803b590706fde0af0`, CI green, reviewed. It also fixes the cache fault the coordinator reproduced: a failed answer was kept for 10 minutes. The open index is asked again after 30 seconds, then at most every 2 minutes; finished answers of the others are carried over. In the ten-minute test the open index is asked 7 times and the finished one once, 20 times each before.
- backend-apis #306, block scans, open, head `26a6179d0392f21c964596d2a14bdac036ce4aec`. Five review rounds each found a real fault. The important ones were false absences that are also in the live release `e5c1e6926`, found in the code and in tests, not checked on a live page: an Atomicals index that is not ready, an index that goes back below the block during a scan, and a Dogecoin index far behind. Such blocks now read as partial or pending.
- Follow-up after #306: three cases that show partial or unavailable for too long after a recovery (an index that recovers before the scan ends, Ord going back during a scan, a Dogecoin index silent for a whole scan). None shows an absence that is not proven.
- Branch `fix/portfolio-proven-assets`, on the merged #307. Portfolio holdings called a list proven although an index had not reached a coin; portfolio v2 kept only the first index's answer, so Realms and other Atomicals on a coin were not listed and the coin could read as proven; an empty Atomicals answer for an unconfirmed output read as empty.

**Electrs jobs, 05:33 to 06:33 UTC, counted every 10 minutes:** 27 to 44 waiting threads, of which 25 to 27 were older than 70 minutes at every count. Newer jobs finish, the old ones hardly do. This is the baseline for the Electrs fix.

**Live sources, 06:46 UTC:** 16 configured, 5 ready: OP Inscriptions and the backend at the tip, Mezcal 1 block behind, Chainbloom 5, Drops 6. Ord is 263 behind, BLOCK-20 10235, TAP 61474. OP20 is unreachable.

**Fees after a new block:** 60 checks in a row from 05:39 to 06:43 UTC answered. The fix is not live, so this is luck of timing or lower load, not proof.

## Fees after a new block

- **Measured, live 404371b31:** 170 checks from 02:00 to 05:10 UTC, one per minute. `fees/recommended` answered 503 four times: 03:32:29, 04:09:36, 04:44:17 and 04:57:56. Each time the backend was processing a new block or running the first poll after it, and the next check was good. The page monitor stayed silent because it reports only two failures in a row.
- **Cause:** the node tip is read every 30 s on its own timer. If it shows the new block before the backend has processed it, the next fee read closes the fees and also forgets the last complete poll. The block then cannot reopen them, and they stay closed until the next poll ends. After a block that poll took 14 to 34 s in the logged cases.
- **Fix, on `integrate/outage-recovery`, not live:** a tip mismatch closes the fees but keeps the date of the poll, so the block reopens them. Block processing also waits for a node reading already under way. The 120 s limit counts from the same poll as before, and a lost sync still needs a new complete poll.
- **What remains:** between the node seeing a block and the backend having processed it, the plain fee routes still answer 503, because the values belong to the previous block. `fees/estimate`, also not live yet, gives them as last known with their time.
- **Tests:** the new test failed on the old code (`stale` at the previous height) and passes now.

## Failures

- 02:06 to 02:10: public overlay routes timed out again, about 8 minutes after a restart. They recovered without another one.

## #279

Already in `main` and in the live release (`7485f3e4f`, limit of 4, same code apart from one line break). Its owner has been told on the pull request; it stays open for them to close.

**Fee outage from 06:50 UTC, node restart on universe-indexers-1:** the automatic Ubuntu update replaced libc6 and restarted every service that used it, Bitcoin Core included (cause named by the indexers owner). Core stopped 06:49:03, started again 06:52:55 and reads 62733 mempool transactions back from disk, about 10% every 2.5 minutes. Tip, node page and overlay kept answering, fees answered 503 and no wrong fee was shown up to 06:58.

Two faults of the backend found with it, both also in the live `404371b31`:
- After a restart of the node, fees stay off until a fixed 20 minute timer ends, also when the node is whole again much sooner. If the node needs longer than the timer, the backend removes everything the node has not read back yet and calculates fees from the rest.
- A backend that starts while the node is loading takes the first few hundred transactions for the whole mempool, so its fees can be far too low.

Fixed on this branch: the node's own `loaded` statement, read before each snapshot, decides whether a snapshot can be complete or remove anything. The timer ends early once the node has loaded and at least 80% is back. Six tests, five of them fail on the old code. Not live.

**Node page in the same outage:** from 06:59 `/node/overview` hung and ended in a bare 502 after 30 seconds, because five node reads run one after another and each may take 30 seconds or more. Fixed on this branch: the page answers within 8 seconds with what the node has said, names each section still missing, and all visitors share one round of reads. Three tests, all fail on the old code. Not live.

**Block hash by height in the same outage:** the live backend asks only Core. Heights 969052, 979354 and 981404 timed out or answered 503 while the private Electrs on universe-indexers-2 answered in about 1 ms (coordinator trace-070155). At 07:06 all three answered 200 publicly, equal to Electrs and to the expected hashes. The verified fallback is part of #255 on this branch, not live, and needs `ELECTRUM.INDEX_HTTP_URL`. Completed today:
- Readers of one height share one node read, and at most 8 heights wait for a silent node before the index is asked first. 60 different heights cause 8 node reads, before 60.
- Our newest blocks are named only while the index is on the same chain. Before, a replaced block could still be named while the node was silent.
- Tested at the route with a hanging node: answer after about 2 seconds, 100 readers at once, a replaced block on either side, the index down too, "not found" only from the node, and return to live answers. Six tests, five fail on the version before.

**Coordinator decisions, 07:05 UTC:** no forced kill and no restart of Electrs. A cutover needs a graceful drain, a rehearsal, a verified fallback, a rollback and proof of recovery under five minutes, after host 1 has recovered. Indexers owns relay-v2 (28342), its upstream and the OP20 recovery; the retired OP20 release stays stopped. TAP freshness is judged by committed height and hash, because its `/ready` ignores the lag. The Atomicals projection is checked at identical hashes once ElectrumX has caught up and `c581b9b6a9` is deployed by its owner.

**End of the outage, and relay-v2:** Core had its whole mempool at 07:05:10. Node reads failed again from about 07:09, because relay-v2 (28342) stood at its 2 GB memory limit with a full accept queue and 150 connections in CLOSE-WAIT, while Core answered in 1 ms. The indexers owner raised the limit to 4 GB and restarted that relay; it answered from 07:12:31. Checked 07:13: four block hashes 200, node page 200 with peers withheld as intended, public tip 981406 at 07:13:43. Fees answered again at 07:15:03, 20 minutes after the timer began and 10 minutes after the node was whole. Fees were out for about 25 minutes in total. The cause in the relay is still open with its owner.

A likely contributor on our side: out of sync, the live backend asks for the whole mempool with details for a single unknown fee, and again 30 seconds after a failure. Estimated 50 to 60 MB per answer, not measured. Removed on this branch, a fee now costs one small read. One new test, it fails on the code before.

**Merged, 07:28 to 07:29 UTC:** backend-apis #306 as `2b14b6ffc37a88d3085ff0e1a5319c297387cde2` (07:28:53) and #308, the portfolio fix, as `0da6f46783d67450b09818fabd20bdcf3bf6ee0b` (07:29:09), both with seven green checks and a clean review. The merged tree `91b4b6559f904c33cb6c8946019433b538c2b7f0` was tested as a whole before: 1180 tests and types. The main CI run of `2b14b6ff` was cancelled because the next merge replaced it; the run of `0da6f467` counts. Nothing of it is live; the order stays #301, #302, #303 with #304, then these.

**Next fault, branch `fix/fork-is-no-proof`:** address pages and both portfolio versions never compared an index's block with the chain. An index on a replaced block at the current height could prove that a coin holds nothing. Found in review and reproduced in tests, not seen live.

**Address pages, 07:26 UTC:** still 504 after 15.8 seconds for two addresses, although Fulcrum's port has been open since 07:17:40.

**#309, replaced blocks (07:43 UTC):** backend-apis #309, head `f585b3f7fef6bd1409572becca4d162434ce5836`. The first review found one blocker: a slow hash read could make the portfolio drop every asset of an address. Fixed and tested; the second review found no blocker. 1076 tests passed on the final code apart from one changed test line, whose file was run again. CI is open. Left for a follow-up: an index that is not configured is skipped, so the others alone can call a coin empty (not the case live, where Ord and Atomicals are configured); an address view that needs more than 5 seconds stays partial; a reorg during one read.

**Fees, 07:34 to 07:38 UTC:** 503 for up to three and a half minutes. One mempool read took 101.6 seconds for 235 transactions, and block 981409 arrived during it. Both fixes for this are in `integrate/outage-recovery` and wait for #233. relay-v2 was restarted with its own fix at 07:40:25 by the indexers owner; from 07:41 to 07:45 every live check passed.

**Electrs on universe-indexers-2 has answered nothing since 07:12:48 UTC.** Its log shows 4915 `/utxo` queries for 380 addresses and 3197 history queries for 293 addresses between 06:40 and 07:13. The history queries have the form of our live backend. It does not send `/utxo` there, by its code; Inscribe probably does, but the log names no sender. First reported wrongly as all ours and corrected. The disks were about 30 percent busy while Electrs sat at its limit of 90 reads a second. The indexers owner raises that limit step by step for at most 40 minutes, without a restart. Our share is fixed by #256, which is not live.

**Senders to Electrs, correction (07:50 UTC):** measured by the Inscribe owner on Hostinger, not checked here. Most requests reach port 3001 through one shared proxy (Hostinger 38385, tunnel 38388). It passes `/address/X/utxo` and `/address/X/txs/mempool` on without cache, lock or limit; its other routes have all three. In 60 seconds, all paths together: a container running `packages/worker` (owner unknown) at least 56 requests, Core's backend `f1e32940` at least 35, Inscribe's worker at least 35. So the 4915 `/utxo` queries cannot be put on one sender.

**Decision needed from Codex or the proxy's owner:** a shared read and a connection limit for these two routes, answers kept for a few seconds at most, never an old answer after an error, and 503 at the limit, which every sender must read as unknown. Retry trigger: that decision, or Electrs answering again.

**#310, block pages (07:48 UTC):** backend-apis #310, head `137b68a283084f5ba938e49aa3bcd059a6140b17`. A block is read again once the index that left it open can answer, with at most one extra reading when an index had already recovered. 653 tests, types and lint passed. CI and review are open.

**Address pages, cause found (07:58 UTC):** Fulcrum caught up at 07:47:33 and Electrs has answered since about 07:50:40, both reported by the indexers owner, and address pages still ended in 504. The live backend `404371b31` sends all address reads to Electrs over one connection. A trace of it shows a history query sent at 07:57:46.23 and nothing after it until the trace ended seconds later. All nine failed reads in the log from 07:54 to 07:57 were waiting for `/address/X`, and in one test Electrs received such a query one second after the backend had given up. Asked directly, Electrs answered the same address in 6 ms. The fix is #256, part of `integrate/outage-recovery`: separate connections for checks, summaries and histories, and shared equal reads. Its 63 tests passed again on this branch. It needs #233 first, then the full CI run and a backend release.

**Core (07:52 UTC, reported by its owner):** `f1e32940` repeats each address read after a timeout. Its fix goes out with Core #943. Until then `MEMPOOL_READ_ATTEMPTS=1` with a restart of Core is an option for Codex to decide. `packages/worker` probably comes from `bitcoinuniverseio/forked-felines`; not verified on the host.

**#310, final head `08cc9665a4354e568977a0ee988dc5e322bafc59`:** the first review found two ways to repeated scans, both fixed; the second found no blocker. Left for a follow-up: a Dogecoin index that fails for whole scans but answers the single question still causes repeated scans, slowing to one in 15 minutes. #309 and #310 together on main: tree `a4a5605b456d99828a6bfda2aa344d212ee8b20d`, 1250 tests and types passed.

**Coordinator decisions, received about 08:00 UTC:** the shared proxy stays unchanged. Core's `MEMPOOL_READ_ATTEMPTS=1` is staged for its next rollout only, no restart now. `packages/worker` is confirmed as Forked Felines. No further relay-v2 restart. The Explorer owns the caller side of the Atomicals load, the indexers owner measures queue full and expired deadline separately. #301 keeps its gates.

**Atomicals load, caller side (08:01 UTC):** the live overlay `e5c1e692` sent 1132 single-output requests in 15 s to an index that stands at 969052. A simulated block with 1200 outputs, five minutes with the page open:

| Version | Index answers | Index busy |
|---|---|---|
| Live `e5c1e692` and #301 `aec38fa3` | 1200 | 1200 |
| #303 with #304 `678ee07f` | 6 | 1201 |
| #311 | 0 | 0 |

So #301 alone does not lower the number of requests, it limits the open ones; the simulation leaves that limit out. #303 and #304 do not help while the index is busy.

**#311:** backend-apis #311, head `72dc61f5aed25da20078e617ae1e0415f4d277c4`, contains #310. The first review found that a new block's runes could stay hidden, because Ord's stated height may be ten seconds old. Fixed with a test: Ord gets no height. CI and the second review are open. With #309 the tree is `e2fada8e42de101ac3ab6291a8c64bfc787fd7f6`.

**Main CI for #306 and #308:** run 51536265565 on `0da6f467` is green, all jobs.

**Live check after the relay restart, about 08:10 UTC:** tip, hash of 969052, fees and node page answered 200 twice. Six confirmed transactions from blocks 969052, 981375 and 981409 had every previous output, their fee added up exactly, and block height and hash were right. This was a light check, not a load test.

**Electrs PR 5:** the indexers owner plans to run the new program beside the old one on linked index files, once its CI is green, and to compare 30 addresses. The old program stays as the fallback. The switch comes with #256 and only under the coordinator's conditions. Electrs' read limit is now 150 for good, adjusted between 120 and 330 for eight hours.

**Fees 503 at 08:23 UTC (coordinator trace `fees-0823`):** a poll of 74.755 s, of which 73.624 s after reading, right after block 981414. The live log does not separate templates, clients and disk, so the cause of those 73.6 s is not proven. `integrate/outage-recovery` now logs templates and clients apart and states the longest event loop delay.

- **Prompt observation:** with real mempool, fee, socket and storage code and a write that hangs for 73.624 s, all 36 polls were observed at once and REST, bootstrap and socket stayed current. With the live wait on the disk put back, the test fails.
- **Stale guards:** without new polls all three end at exactly 120 s, and the end of the write does not renew anything. If templates alone take 73.6 s, the previous estimate holds until its own limit and the new one carries the date of its snapshot.
- **Retry after a refused write or sync:** was missing. One refusal turned replacement history off until a restart. Now the bodies stay in memory, a segment whose sync failed is written again under a new name, and a due index is tried again after 5 s, then at growing intervals up to 60 s. A segment that ten reads could not transfer makes history unavailable. Damaged data stays a final failure.
- **A save pins one moment (`16a48f8b4`):** it used to drop its index whenever the cache changed during the write. The second review counted 3904 segments in an hour for the first version of the retry, the third 62 for this one. A save asked for during another follows it, so a shutdown keeps what arrived meanwhile.
- **Third review, fixed in `32bd16e7e`:** a refresh that the 32 MiB limit ended halfway could lead to an index that a restart rejects, and old segments were not reclaimed while a background write ran. Both have a test that fails on `16a48f8b4`.
- **Reorg:** for up to five seconds a block could be named that the index had already replaced. Fixed in `71e253aa9`.
- **Fourth review:** nothing blocks. 48 of 48 bodies came back after a half refresh, and one unreferenced segment remained after each of eight saves instead of one more each time.
- **Tests:** on `32bd16e7e` 1265 of 1266 affected backend tests in 110 files passed. The other one, in `rpc-lifecycle.test.ts`, had a race of its own: aborted before the server had the request, its next call was taken for the first and never answered (40 of 40 when forced, also with the code of #233). It now waits for the request and passes; only that test file changed. Two integration tests (database, NATS) did not run here. 21 tests had failed on this branch since #256 because two setups lacked a module, and two expectations in `mempool-fee-bootstrap.test.ts` were changed on purpose, because `abb1529d4` no longer reads the whole detailed mempool.
- **Not covered:** real disk faults, power loss, and the load after a block on the live host. The last one follows the release.

**Fees 503 again, about 09:20:50 to 09:22:36 UTC:** blocks 981417 and 981418 came in quick succession. After 981418 was indexed at 09:20:40 the next poll began only around 09:21:55, and the live log does not say why. That poll took 36.4 s, of which 2.0 s reading. Tip and block hash stayed available. Same gap as at 08:23, same fix waiting for #233.

**backend-apis #311 merged** as `397f96765562c2e074bd875c63848c639ed60299`, #310 closed as included. Main CI 51550895615 is green, all seven checks. Package run 51554209240-1, SHA-256 `a48a9ecfbced6c311182126cba712e80d044b6dc5cdc0125e81a3b8c85a0b0f0`, taken from the job log and compared with the copy. Not deployed; it follows #301, #302 and #303 with #304.

**#233, 09:12 UTC:** "Backend build and test" failed in run 51537242933 because one signature test hung for 434 s, while 3356 tests passed. The log points to a stalled runner. A rerun of the failed job is up to the owner of #233 once the run has ended.

**Repeated address reads (coordinator analysis `io-Wupa`), 09:35 to 09:51 UTC:** measured on universe-indexers-2, totals only.

- **At the index, 575 s:** 2198 history reads for 295 addresses. 513 of 586 visits had four reads, which fits two overlapping lookups of two reads each. The same addresses came back after about 40 s and after about five minutes.
- **At the gateway, 335 s:** 830 history requests for 291 addresses from one Node client over an SSH tunnel from the app host, 478 of them within a minute of the one before for the same address. No visitor. Which app is not established.
- **Unspent outputs, 335 s:** 561 requests for 287 addresses went straight to Electrs from Node, past the Explorer.
- **Replay, index reads per address:** two overlapping callers cost 4 with the live code and 2 to 3 on this branch, 88 at most for 40 addresses. Six callers with the same first answer cost 12 live, 3 at `7961c1f02` and 2 at `cd70e2477`.
- **Kept:** every caller compares two answers, the second asked for after the first had arrived. If they differ, every caller fails. The chain check before and after, and leaving without ending the read for others, are unchanged and tested. Nothing is kept between visits.

**Slow block hash (coordinator analysis `h419-OyCA`):** 5.9 s through the backend at 09:41, under 1 ms at Electrs. Cause not established. `b4435d4b8` adds a `[runtime]` line every 15 s when something was slow and once a minute otherwise: per pool and method the wait for a connection, the answer, the transfer and the parsing, beside the longest event loop delay and processor time. The comparison before and after the fee fix needs the release, so the latency gate stays open.

**Design findings on #199:** passed to its owner in the existing thread, comment 8028722959. Mezcal is not stale: index at 981421, complete rows, newest recorded activity around block 898751. Only the heading "Recent activity" is wrong. Both Atomicals sources are degraded and still catching up. #197 untouched.

**Fee gaps, same cause as at 08:23:** at most 68 s around 09:40 UTC (block 981419) and about a minute until 09:45:47 (blocks 981420 and 981421).

**Review of both commits:** nothing blocks. 3000 random readers with queues, late joins, departures and failures: in all 1676 completed pairs the repeat followed the first answer. A failed index request fails everyone who shares it. One follow-up is closed: a measurement that throws can no longer leave a call open.

**Tests on `b4435d4b8`:** 1369 affected backend tests in 120 files pass. After the follow-up the RPC tests ran again and pass. The database and NATS integration tests did not run here.

**Sender of the address list:** not established. Known is only that a Node client on the app host reaches the gateway over an SSH tunnel. An earlier version of this record named an app from the pattern; that is withdrawn. The coordinator decided: the shared proxy stays unchanged, 503 means unknown, no caller is inferred from a pattern, and the checks in other apps are the coordinator's. A shared limit needs real route results from each app first.

## Explorer during a source outage, at the real routes, 10:30 UTC

New test `backend/src/__tests__/outage-routes.integration.test.ts`: real HTTP routes, readers and connections, with stand-ins only for Core, Electrs and Fulcrum. Each of them answers 503, drops the connection, freezes, or stays silent until it is restarted: 12 cases. Ten routes are asked in each: address, history, unspent outputs, transaction, status, bytes, spends (one, all, batch) and block by height.

- **Rule tested:** a route that fails never says empty, missing or unspent. A route that still answers gives the same facts as before. Afterwards every route recovers.
- **This branch:** 12 of 12. Only routes that need the failed source fail.
- **Live code `404371b31`, run in isolation:** 12 of 12 for the nine routes it has. So no false zero in these cases. Two differences: transaction routes answer 500 instead of 503, and unspent outputs wait 60 s when Fulcrum freezes.
- **Missing live:** `tx/<id>/outspend/<n>` answers 404 for every transaction, because the route does not exist there yet. That 404 says nothing about an output. The route comes with this branch.
- **Changed:** the two routes for all spends of a transaction now answer 503 when the source fails and 404 only when the source says that a transaction does not exist. Before, both were 500.
- **Not covered:** a source that answers with wrong or old data (other tests), and Electrs losing a request while it keeps the connection open. The reader then waits for that address for up to six hours, on purpose, so that long work is not started twice. A restart or a closed connection ends it.
- **Live revisions read at 10:01 UTC:** backend `404371b31151821e28b7fa173f040a8eec37366c`, overlay `e5c1e6926c3e64a21df729359723e254ebe36d86`, gateway `8c98666d4`.

## Node page without an answer, traced from existing samples, 10:30 UTC

- **Samples:** 6 failures on 24 December, at 07:30:19, 08:21:56, 09:03:14, 09:20:54, 09:47:42 and 09:58:57. Each time the watch got no answer within 20 s. In the same samples the block hash and the tip answered 200.
- **Ruled out:** a relay that refuses, hangs up or is gone. On the live code the page then answers 200 within milliseconds and marks its sections as unavailable (run in isolation).
- **So the request waited.** Either in the backend, where the page makes five calls one after the other over the 8 connections it shares with all bulk work, or for a slow relay or Core. At 09:58:57 a mempool poll ran alongside that needed 26 s to read 3 transactions. At 09:47:42 the next such poll began about when the request ended. At 09:20:54 new blocks were being processed and fees answered 503.
- **Not separable afterwards:** neither the backend nor the relay on host 1 has a log entry for these requests. No single cause is established. The indexers session confirms that relay v2 keeps totals only, no time per request, and that it was restarted at 07:40:25 and 09:46:38. Its fault with large batches refused answers from 09:21:35 to 09:26:06 only, after the failure at 09:20:54 had begun, so it does not explain the six.
- **On this branch:** the page answers after 8 s with what is known, visitors share one read, and `[runtime]` logs queue and answer times apart per method. Not live yet.
- **New test `node-overview-causes.test.ts`** over real connections: with all connections taken the node is never asked and the time counts as queue; with a silent node it is asked once and the time counts as answer; refusal, hang-up and a dead relay are reported at once, without an internal address. Every case recovers. The text no longer claims that the node is busy, because the call may still wait here.
- **After the release:** compare the two times in `[runtime]` whenever the page is incomplete. Until then the latency gate stays open.

**Coordinator decision:** Explorer stays on 3001 and the proxy stays as it is. No Electrs cutover until a restart takes less than five minutes, both programs agree at equal block hashes including busy addresses, rollback is proven and all original gates hold. The indexers session owns the candidate.

**Atomicals catching up, 10:33 UTC:** the indexers session started version 4c07c2567e at 10:30:11; it scans from 969052 to 981425. The live Explorer shows both Atomicals sources as not ready and without a height: `index-atomicals-nfts-and-realms` answers `authority-not-ready`, `index-atomicals` (ARC-20) `no-response`, last answer 10:31:43. Nothing above their height is presented as empty in this list. The comparison at one equal block hash follows once the new state is published.

## One read for simultaneous readers of the same unspent outputs, 10:50 UTC

Coordinator evidence `repeat-Rijh` (synthetic, sources equal to the live release): 16 readers of one script caused 16 `listunspent`, 32 node calls and 14 to 17 proofs. Both deadlines answered 502.

- **Now:** 16 readers cause 1 `listunspent`, 2 node calls and 2 proofs. New `shared-reads.ts`, used for `address/<a>/utxo` and `scripthash/<s>/utxo`, which share by script.
- **Who may join:** only a reader who asks before `listunspent` is sent. Later readers wait and share the next read, so nobody gets an answer older than their request. At most one read runs per script. Nothing is kept after it.
- **Unchanged:** height limit, block hash proof before and after, different scripts apart. A replaced block refuses the answer to all of its readers.
- **Leaving:** each reader leaves alone. When all have left, unsent questions are not sent and block details are not read. The last one keeps its admission place until the raw request has settled.
- **504 `address-query-timeout`:** Electrum deadline, block detail deadline, statistics and source check deadlines, also when a history read passed them on. A failed node call stays 502. No failure becomes an empty list.
- **Two limits found on the way:** the gateway ends a request after 30 s while a read could take 60 s, so the 504 could not have arrived. A reader now gets it after 25 s. And the refusal after 15 s of Fulcrum silence covered balances only, now unspent outputs too.
- **Cost:** a caller that asks the backend directly and used to wait more than 25 s for a very slow address now gets 504 instead of a late answer.
- **Tests:** 20 new in `shared-utxo-reads.test.ts`, one at the real HTTP route, 882 in 77 affected files. Counter-check: letting late readers join a running read fails exactly the freshness test. No load test against the live service, so no claim about live latency.

## Page reads against an Atomicals source that does not answer, 11:05 UTC

Coordinator evidence `atom-qrOB`: the accept queue of ElectrumX on host 1 was full (129/128).

- **Whose client:** the process on Hostinger called "production Explorer" (revision f1e32940) runs a commit of the Core repository, not the Explorer overlay. The overlay runs on indexers-2 and reads port 13015 there. Its code has no `get_ft_info` call; that is in the main backend-apis application and in Core.
- **Live overlay `e5c1e6926`, port 13015:** 52 open connections at 10:56:51, 28 and 29 around 10:57. This release has no limit per source.
- **Gap on main `397f96765`:** the limit of 16 connections per source, which starts with #301, covers output checks only. Activity, asset and portfolio pages were outside it. In isolation, against a source that accepts and never answers, 120 readers opened 120 connections, and all 120 were still open 3 s after every reader had given up. When the answer stopped halfway, portfolio readers waited without limit, because their deadline ended with the headers.
- **Fix, backend-apis #312, merged at 11:25 UTC as `4523637b2000c14d7e900c41a0b88bd0e1199e2c`, not live:** pages share 4 connections per source, apart from the 16 for output checks. The same test opens at most 4, and none is left after 4 s. The portfolio deadline covers the whole answer. A late or refused read is reported as unavailable, never as empty.
- **Tests:** 4 new over real connections (silent, cut halfway, output checks beside stuck pages, recovery). 716 tests in the 24 affected files passed on the first commit; after the second, 591 in the portfolio, gate and new files.
- **CI:** the first full run failed on one new test, which allowed 500 ms and took 513 ms on a busy runner. It now checks the order instead: all output checks finish while every page is still stuck. It fails when both share connections. Run 51573475477 at `460fa3183`: all seven jobs passed.
- **Not covered:** block event reads, and one shared limit across Explorer, Core, Inscribe and dev. The latter needs the other owners.
- **Live state at 11:02:38:** `index-atomicals` unreachable, last answer 10:31:43, 71 failures in a row. `index-atomicals-nfts-and-realms` answers but is not ready. Both without a height, neither shown as empty.
- **Releases:** #301 stays first and unchanged. #312 comes after the package `397f96765`.
- **Node page, 11:11:55 UTC:** again no answer within 20 s, the seventh time on 24 December. Block hash and tip answered 200 in the same sample. 34 of 35 samples between 10:49 and 11:20 were fully green.

## After the ElectrumX restart, 11:37 UTC

- **Reported by the indexers session:** ElectrumX answers again since 11:30:28 with the `get_ft_info` fix (index-atomicals #106). NFTs and Realms continue their block scan from 973404 towards 981429.
- **Read here:** the live overlay has 1 open connection to 13015, down from 52 at 10:56:51. Both Atomicals sources answer their readiness check again and say "not ready", without a height.
- **ARC-20 index (3043):** still in backoff. Its last failure was at 11:29:05, during the restart, and its next attempt is due at 12:23:46. 0 of 708 assets proven after 433 attempts. Passed on to the indexers session.
- **Changed answers:** `dft_info` and `location_summary` are gone from `get`. The overlay does not read them; the main application reads them from `get_ft_info`, which keeps them.
- **Open:** comparison at one equal block hash, once NFTs and Realms are ready.
- **Update from the indexers session, 11:46 UTC (reported, not checked here):** the ARC-20 index is by its code the most likely sender of the `get_ft_info` calls, not backend-apis. Its next attempt stays at 12:23:46. 139 tokens are read and wait for confirmation at the newest block, 569 are still to be read; all 708 must be confirmed within one block interval. `get_holders` gave no answer within 20 s; index-atomicals #107 is in CI and needs one more ElectrumX restart of 6 to 7 minutes. NFTs and Realms at 974812.
- **Electrs candidate (reported):** 2 min 14 s from start to first answer with electrs #7, before 6 min 7 s. Busy addresses are not compared yet, so the cutover conditions are not met.

## Second ElectrumX restart and the disk gate, 12:12 UTC

- **Live overlay `e5c1e6926` during the restart:** counted every 20 s from 11:59:09. Connections to port 13015 rose from 12 to 57 at 12:00:50 and were back to 0 at 12:02:11. None was half-closed. It has no limit per source; #301 sets 16 for output checks, #312 sets 4 for pages. Afterwards, with ElectrumX answering, it held 0 to 45, mostly about 14 (until 12:12:19). So high counts also occur without an outage.
- **Atomicals sources:** both answered the overlay again at 12:06:20 and say "not ready". NFTs and Realms at 976988 of 981430 (reported by the indexers session).
- **Disk reads on universe-indexers-2, 25 s sample at about 12:07:** the live Electrs read 2.1 of 3.3 MB/s, the trial on 3103 almost nothing. Full IO pressure avg300 was 57.9% there and 62.5% on universe-indexers-1, where Electrs is not the cause.
- **Decision requested from the coordinator:** may Electrs switch before #301, once its own conditions are met, while pressure is above 10%? Nothing is switched until then. The limit for #301 stays.
- **Electrs conditions (reported by the indexers session):** restart 2 min 14 s on the trial. 25 addresses match Fulcrum entry by entry at height 981430. Open: three very busy addresses, the histories of two more, and the rehearsed way back.
- **Unasked index:** the address and portfolio views called an output empty or proven on the word of Ord alone when Atomicals was not set up. Fixed on backend-apis branch `fix/unasked-index-is-not-empty` (`7a5938a1b`), no PR yet. Mainnet has both set up, so it is not affected now.

## Inner pages of a block, 12:20 UTC

Finding from the design session at about 12:05: `/api/block/<hash>/txs/N` of block 981424 took 1.4 s for N=0, 22.5 s for N=10, and answered 502 after 31 s for N=20.

- **Cause in the live code (`404371b31`):** the route reads the ten transactions one after the other, and the transaction behind every input on its own. On a slow node that takes longer than the 30 s the gateway waits. How many reads the N=20 page needed was not measured.
- **Already on this branch:** the page comes from one read of the block with its spent outputs, kept five minutes for the next pages.
- **Remaining gap, now closed:** when that read got no answer, the route asked the same node again, for each transaction. Now it does so only when the node answered but cannot give the block in one piece. A silent, busy or lost node is asked once.
- **Time limit:** the visitor gets 503 "unavailable" after 25 s at most, before the gateway's 502. A running block read continues and serves the next attempt. No further transaction is read once the visitor has left.
- **Tests:** 14 in `block-page-read.test.ts` and 4 at the real route (503, dropped, frozen, silent until restarted). The four route tests fail on the previous version with 2 requests instead of 1. 191 tests in the affected files pass. One existing file got a missing stand-in for `Common.isLiquid`; its checks are unchanged.
- **Not measured:** how long one block read takes on the live node under today's disk load. To check after the release with block 981424, N=0, 10 and 20.

## Way back from a new Electrs, 12:30 UTC

- **Users of port 3001:** our backend and one SSH tunnel from another machine (4 samples within 12 s). Nobody was seen on 50002. Who is behind the tunnel is not known.
- **A way back through the backend's setting is too slow:** it reads the address at startup only. Its last restart took 13 min 11 s until it answered (01:03:58 to 01:17:09) and 14 min 27 s until it was in sync, under very heavy disk load. There is no figure for a quieter host. Switch and way back would each need one.
- **Suggested to the indexers session:** keep 3001 as the fixed address and change only which Electrs answers there. To be rehearsed on a spare port, both directions timed. The old Electrs keeps running until the new one is accepted.
- **Pressure on universe-indexers-1 (reported):** Core, Counterparty, Ord, ElectrumX, TAP and others share the reads. The indexers session does not expect it below 10% while Ord, TAP and Counterparty catch up. So #301 stays on hold there even after an Electrs switch.
- **Bitcoin height:** 981430 since 11:34:05. Our node's log, Electrs and the site agree. The node has nine peers and looked for a longer chain at 12:12:17 without a result so far.

## A false "empty" for very busy addresses, 12:40 UTC

Found while testing both paths of `address/<a>/utxo` as the coordinator asked.

- **Live, wrong:** at 12:39:58 the gateway answered `200 []` for 1Po1oWkD2LmodfkBYiAktwh76vkF93LKnh, which has 236,019 unspent outputs (trial Electrs on 3103).
- **Cause:** Fulcrum 2.1.1 hides its limit of 125,000 outputs. `listunspent` then succeeds with an empty list, `get_balance` succeeds with a partial sum, and the error is only in its own log (`Storage.cpp`). `get_history` hides it too and answers with an empty history (corrected by Indexers, seen for l4r4 and 9hw7).
- **Fix on this branch:** the list counts only when it adds up to the balance (`electrum-hidden-limits.ts`). Up to three attempts, because a payment can arrive between the two questions. Otherwise 413 `address-history-too-large`, or 502 when single outputs are missing. Zero balance alone never proves an empty address. An empty history counts only when the index knows no first payment either (`get_first_use`); live it names none for a never used address and one for l4r4.
- **Tests:** 13 new ones fail on the previous code, one of them at the real route. The summary and both payment lists showed a false zero as well.
- **Second wrong answer, live Electrs 3.3.0 on 3001:** 1HFgq6vnpwJxvaDsz8HGA2TgjYYU8HtyBQ has 96,822 history entries and no outputs. It answered 400 "Too many unspent transaction outputs" after 35.2 s. Gateway and trial say 0 at once. Core falls back only on 502 and 504, so this 400 stays.
- **Equal on 3001, gateway, gateway v1 and trial:** 13XZ…R49T (0 outputs, 2,125 history), bc1qx3…7zk9 (11), bc1qes…dktf (19), bc1qyk…fyug (never used, 0).
- **Coordinator decision:** Electrs may switch independently of #301, but only with all its own gates: #7 and #256 CI, equal hashes, history and outputs for all 30 busy addresses, load and rollback proof, one writer, restart under five minutes. No waiver for disk pressure. #301 stays on hold.

## Redirecting port 3001 instead of restarting, 13:10 UTC

- **Indexers, on spare ports with test servers:** the rule is set in 310 ms and removed in 32 ms. New connections change over at once, kept ones only after they are closed. Not proven yet with the real programs.
- **Our side, offline, same HTTP library and connection settings:** 20 idle kept connections closed cost 0 errors. 20 closed while answering cost exactly those 20 requests (ECONNRESET). The next 20 reached the new program each time.
- **ElectrumX restart 13:05:50 to 13:08:55:** all five live checks stayed 200.
- **Open for the coordinator:** what "isolate projection persistence from provider health" must cover, and which evidence counts for histories above 125,000 entries.

## NFT and Realm service stopped for repair, 13:21:25 UTC

- **Cause (Indexers):** the search index reached SQLite's maximum of 2,000 segments, so every write fails with "database or disk is full". It is rebuilt; the asset data is not touched. The projection stays at 969052 until then.
- **Explorer, live at 13:22:33:** `/sources` says `unreachable`, both activity pages answer `unavailable` in 1.2 s and 0.7 s, block 981433 shows all three as `unavailable`, no connection was left open. No false "none".
- **For the coordinator's decision:** entries read during a refresh are already saved one by one with the target of the run. Only skipping them in the next run is missing.

## Package with #312 and #313, 13:43 UTC

- **Commit:** backend-apis `fadcdcd31da7cfd09ec1af553907522044bb594c`, main CI 51592255506 green.
- **Run:** 51595123489, attempt 1. **SHA-256:** `3580b404e51e118ff519636952cb2313bed4861052c5e34ef5c1254d10878506`, taken from the job log and equal to the stored file. The release tool in it is unchanged (`78401631...`).
- **Adds over `397f96765`:** only #312 and #313. No migration, no dependency change. Not live.
- **Order unchanged:** #301 alone, then #302, then #303 and #304, then this package in place of `397f96765`.

## Recovery of the NFT and Realm service

- **Stopped, 13:22:33:** Explorer `unreachable` and `unavailable`. Inscribe the same (13:27 to 13:31, checked by its session).
- **Answering but not ready, 13:43:27:** Explorer `degraded`, `authority-not-ready`, 20 seconds after the requested start and without a restart on our side. Blocks 981433 and 969052 say `unavailable` and `pending`, never "none".
- **Published:** open. Waits for height and Bitcoin block hash from Indexers.
- **Approved by the coordinator:** resume bound to the block hash. Indexers owns it (index-atomicals-nfts-and-realms #116), not live.
- **Search:** `+atom` and `ordi` returned no results and no failures although nobody was asked for asset names. Branch `fix/search-names-unasked-sources` names the gap. No PR yet.

## Fees missing after a block, 13:53 UTC

- **Live 404371b31:** `/v1/fees/recommended` answered 503 at 13:53:58 and 13:54:05, and 200 again about 12 seconds later. The last good sample before it was 13:53:02, so the gap was at most about 75 seconds.
- **Moment:** right after block 981438, which followed 981437 by two to three minutes. Full disk pressure at that time: 69.5% (10 s), 58.4% (300 s).
- **Fits the known cause** (the update waits for the disk while it saves, fixed in #261), but the journal has no line that times this update. Not proven for this case.
- **Value afterwards is right:** 1 sat/vB everywhere, with a median of 0.5 in the next block.
- **Inscribe, stage 2 failed:** its pages show Atomicals lists from block 969052 without their age. Its session is fixing it. `indexedHash` in those lists is a fingerprint, not a block hash.

## Switch and rollback rehearsed for `fadcdcd31`, 14:58 UTC

Private network namespace on the CI server, stand-in sources, empty test databases. So this does not prove the switch with real data volumes.

| Run | Switch and rollback | New release does not start | Slower than the wait |
|---|---|---|---|
| From live `e5c1e6926`, tool in the package | no failed request | old one restored, no failed request | **fault, see below** |
| From `678ee07fd`, tool in the package | no failed request | old one restored, no failed request | **same fault** |
| From live `e5c1e6926`, fixed tool | no failed request, also a second time | old one restored, no failed request | old one restored; if that is slow too, the candidate keeps serving |

- **Fault in the tool of every package so far, #301 included:** after a start slower than the wait the old release does not return and the candidate serves. A further `cutover` or `preflight` stops that candidate, and every overlay route answers 502.
- **Fixed tool** (branch `fix/search-names-unasked-sources`, `2f0bb99`, not merged): refuses both in that state, and `settle` returned to the old release with 39 of 39 requests answered.
- **For the coordinator's decision:** which tool the #301 switch uses. With the old one: wait 600 seconds, and never repeat `cutover` or `preflight` after an unfinished handoff.

## Sources against the chain, 14:42 UTC, tip 981443

- **Every block hash a source reports matches the chain.** At or near the tip: Mezcal, OP Inscriptions 981443; Chainbloom, Drops 981438. Behind: Ord 981241, Block-20 971291, TAP 920030, DMT 919430.
- **No verifiable block:** ARC-20, NFTs and Realms, Alkanes, Bitmap, Dust20, Names. OP20 unreachable.
- **Block-20** gave no answer at 14:44 and answered again at 14:53 (Indexers). It says `ready` about 10,100 blocks behind.
- **NFTs and Realms:** the update failed again at 14:28:49 on text that only looks like an asset ID. Fix: index-atomicals-nfts-and-realms #117, to go live with #116.

## Payments with many inputs, reported by Wallet on 24 December

- **Live 404371b31:** `a1075db5...` with 131 inputs answered 502 after 30 to 32 seconds in 4 of 4 calls. The backend read the parent of each input one after the other; the gateway stops at 30 seconds.
- **Also live:** pages of a block leave out inputs after the 13th (`lazy`, fee -1). #261 already reads such a page from the whole block, with every input. A payment with exactly 13 inputs got fee -1 although complete.
- **Now in #261:** a confirmed payment with more than four parents is read in one piece, two questions instead of 132. Otherwise each parent once, four at a time, shared between visitors and kept for the next attempt. A missing parent no longer makes the payment itself look missing.
- **Tests:** 12, of which 11 fail on the code before. Not measured live.

## Package with the fixed release tool, 15:38 UTC

- **Commit:** backend-apis `b6a639043c9a1edfc3c4b069282bc7f7277c7342` (#314), main CI 51612859203 green.
- **Run:** 51615451143, attempt 1. **SHA-256:** `d8dff031a5f97b6b9b0c2d7b3b0dadfcc267882511abdf597b0913f7b8aba682`, taken from the job log and equal to the stored file.
- **Release tool in it:** `c0748d94a0ef2251631d25927255367a5252aec35348a87e6add1f33c4926631`, the same file that was rehearsed.
- **Adds over `fadcdcd31`:** only #314. Takes its place at the end of the order; the order and all gates stay. Not live.
- **Rehearsed with that tool, 15:40 to 15:47 UTC, same private setup:** from live `e5c1e6926` to `b6a639043`, and from live to #301 (`aec38fa38`). Both passed all ten steps; 1,440 and 1,359 requests, none failed. Test databases were empty.
- **Recommended for #301, not decided:** take the release tool from this package and the application from the #301 package, unchanged.

## #261 page check 1 of 3 failed, 16:47 UTC

- **Run 51610577438, head `f4f08b4fa`:** one page of the set failed, the first one. The screenshot of the home page at 375 pixels took longer than 120 seconds. Every other page finished in 48 seconds or less.
- **Not from this change:** #261 changes one type and one test in the frontend. On develop (run 51586941930) the whole page took 63.8 seconds and passed. The CI server had a load of about 85 to 100 on 32 cores at the time of reading.
- **Next:** rerun only the failed part once the run has ended. If it fails the same way again, the capture needs a fix, not a third try.
- **Known faults of the phone check** (found by design, fixed in draft #262): a link in a closed section counts as too small, and late content counts as a lost reading position. If #261 fails with exactly these, it takes that commit.

## Recovery of NFTs and Realms, stage 3, 17:09 UTC

- **Published by Indexers at 17:04:47:** height 981448, Bitcoin block hash `0000000000000000000038c7b5f6685b86954c5008247a91ec225614bf616576`. The same hash in the service, in its `/ready` and in our own block lookup.
- **Nothing false shown:** block 981450 says `partial` up to 981448, block 981448 says `pending`.
- **Not recovered for visitors yet:**
  - The service last observed its source 32 minutes earlier. The Explorer accepts 60 seconds, so it says `checkpoint-observation-stale`. That limit stays.
  - The activity feed of the service is switched off (`TOKEN_EXPLORER_SOURCE_DISABLED`), so both activity pages say `unavailable`.
- **Open:** Indexers compares the content with ElectrumX. Inscribe checks its own pages.
- **Block 981440:** the assets of this block gave no answer twice (502 after 15.7 seconds, then nothing within 29 seconds). Cause: next section.

## Block 981440 without an answer, traced 17:07 to 17:21 UTC

| Request | Time | Result |
|---|---|---|
| Block assets, 17:07 | 15.7 s | 502 |
| Block assets, 17:08:32 | 29 s | nothing |
| Overlay directly, 17:14:27 | 1.05 s, then 0.018 s | 200 |
| Gateway, 17:14 | 0.10 s | 200 |
| Public address, 17:14 | 3.53 s | 200 |

- **Cause 1, the whole overlay stands still.** Its main thread reads `multichain.sqlite`, the store of pending Dogecoin transactions, itself. Stalls of 11.8, 20 and 26.4 seconds between 17:17 and 17:21; a status request took 20.95 seconds during one. Every route waits, for every chain.
- **Cause 2, a block already read is thrown away.** Every request asks the backend for the block hash first. Nine samples: 0.03 to 7.4 seconds. Electrs on 3001 answered the same question in 0.6 ms.
- **#302 does not fix cause 1.** It covers another file, `chain-history.sqlite`; none of the 527 stalled samples was on that one.
- **Fix for both in the overlay:** backend-apis #317, head `4cce3d7d1`. Not merged, not live. The direct hash lookup in Electrs is in #261 and needs `ELECTRUM.INDEX_HTTP_URL` at the backend release.
- **Unchanged:** the 60-second limit for source observations, the release order and the disk gate.

## Agreed with Indexers, 17:25 UTC

- **Freshness:** index-atomicals-nfts-and-realms #119 looks at height and hash every 20 seconds and renews the time only while ElectrumX still has that block. In CI, not live.
- **ElectrumX:** nine of nine samples at 17:17 were in `transaction_by_atomical_id`. The caller is unknown; backend-apis main does not contain that call.
- **Order:** ElectrumX restart, refresh and comparison, #119, then the activity feed.
- **Open for the coordinator or owner:** the feed needs a new access token on both sides. Nobody creates one without that decision.
- **ARC-20:** no checkpoint. 420 of 708 names resolved at 17:33, 226 earlier; target height 981452. Its last error was a timeout at 16:27:30. The slow ElectrumX fits as the cause; not proven.

## Coordinator decisions, 17:35 UTC

- **Activity feed:** no new token and no credential changes. Existing approved access only after a comparison at the same block hash. Otherwise both activity pages stay `unavailable`. Passed on to Indexers.
- **#317 goes live directly after #301.** It builds on #302 to #314, so a package from `main` contains those too. New package and rehearsal after the merge. All disk, rollback and freshness gates stay.
- **Switch tool for #301:** the fixed one from `b6a639043`, after tests of compatibility and of an interrupted switch.
- **#280 closed as redundant.** Merging it into `main` `b6a639043` changes nothing. Its test passes on `main` (7 of 7) and fails there without the index hint.
- **#261:** no rerun until design has delivered its fix for the home page and the contrast check.

## Interrupted switch rehearsed for #301, 17:38 to 17:53 UTC

- **Setup:** real packages, live `e5c1e6926` to `aec38fa38`, the tool killed with SIGKILL at six points, systemd replaced by a stand-in, empty databases.
- **Tool from `b6a639043`:** no visitor request failed at any point. Five points recover, with `settle` where the candidate was serving. At the sixth, after the route is live and before the clean-up, the candidate stays and **no rollback is possible**.
- **By hand with that tool:** `systemctl stop universe-explorer-overlay-candidate-<first 12 characters of the SHA>.service`, then the rollback works (274 requests, none failed).
- **Fixed tool:** branch `fix/overlay-switch-ends-leftover-candidate`. It passed the last five points (1,661 requests, none failed). The first point ran only with the older tool.
- **For #301:** use the fixed tool once it is merged and in a verified package. Until then the tool from `b6a639043` with the step by hand.

## NFTs and Realms after #119, 18:14 UTC, tip 981459

- **Source ready:** height 981459, lag 0, and the block hash `00000000000000000000011a50612e0d1499ef97f2b8f1f5e9cba0db955e3e2e` is the one of our chain. #119 is live.
- **Comparison by Indexers:** 114 Atomicals against ElectrumX, no difference. The large run is going.
- **Activity feed off,** so new blocks stay `partial` for these protocols.
- **ARC-20 does not answer:** no status within 12 seconds, last answer 17:35:07. At 17:33 it had 420 of 708 names. Asked Indexers.
- **Fault on our side, live:** block 969052 said "read, proven none" for NFTs, Realms and Subrealms after 250 of 3,673 transactions. The block as a whole said `pending`. Fix: branch `fix/block-proves-nothing-until-read`, on top of #317. Its test fails on the code before.

## Fees missing for two minutes, 17:54:54 UTC

- One mempool update took 120 seconds: 1.9 reading, 118.3 publishing. Fees answered 503 and were back at 17:57:03. Fix in #261, not live.

## ARC-20 answers again, 18:20 UTC

- **Cause, by Indexers:** one database read held the lock every request needs, with about 950 requests waiting. The database had to come from the slow disk.
- **Done there:** memory limit from 4 to 8 GB and the database read into memory once. The fix in the code (index-atomicals `e8aa895`) is not running yet.
- **State:** status in 3.7 ms. Not ready, no checkpoint: 0 of 708 proven, 139 stale, 569 pending. The Explorer says `authority-not-ready`.
- **Open:** the scan failed again at 18:19:52 with a timeout on `transaction_by_atomical_id`.

## NFTs and Realms: content compared, 18:39 UTC

- **By Indexers:** 740 Atomicals of 229,531 compared with ElectrumX, no difference, none unreadable. Same height and hash on both sides at the start (981459) and the end (981460, `0000000000000000000197a02f10c8dc6d91f29584a91c5269fd8e49200c710c`). All candidates of blocks 969045 to 969056 included.
- **Checked here:** our chain has the same hash at 981460. Block 969052, read to the end (3,673 of 3,673), says `partial` for these protocols and no longer claims proven absence.
- **Still open:** the activity feed (no approved access), and the content of ARC-20. Its scan is stuck at the token "btc" on slow disk reads; next try 19:19:52.

## #261 with the fixes of design, 18:42 UTC

- Page checks 2 and 3 of run 51610577438 passed. Check 1 failed only on the home page.
- Taken from design: #263 (`c0e49e2d0`) and #262 (`41cb06c7d`), both read in full. The 120-second freeze could not be reproduced and counts as open.
- **At the merge:** those commits carry a marker that skips CI. The merge text for develop is written by hand without it.

## Overlay changes for the package after #301, 18:43 UTC

- **#317 merged** as `f18ab08673b5b032f70928a26c3a03ef2657c380`, all pull request checks green. CI on `main`: run 51646086550. Not live.
- **#318** (switch tool ends a leftover candidate) and **#319** (no proven absence before a block is read to the end) are in CI.
- **Next:** merge both, wait for green CI on `main`, build one package, rehearse it privately from live and from #301.

## NFT and Realm service busy again, 18:46 UTC

- **Cause, by Indexers:** the lookup of a block hash uses the wrong SQLite index and reads the whole events table, for every newly requested height. All read workers are stuck. The data is unharmed, at 981460. Fix, CI and one restart follow there.
- **Our part, measured 19:06:** every connection to 13015 on indexers-2 belongs to the live overlay `e5c1e6926`. It asks for each output of a block it reads and once for the events of that block. Seven block pages opened for checks at 18:14 and 18:40 probably started some of the stuck reads.
- **Not paused:** that needs a config change and a restart of the live overlay, which the current orders exclude. From #303 on, a source that is not ready is no longer asked for every output.
- **Until Indexers writes:** no more block pages opened for checks. The Explorer says `authority-not-ready`.

- **#318 merged**, 19:10 UTC, as `5878021f9a60b6fbb30badd42b3768ad89a10cbd`, all seven checks green. Switch tool in it: SHA-256 `35a94f2c43bdb7f86066433da0294f5d91640eca1e45647b8d3a080360b1840e`, the rehearsed file.
- **#319 merged**, 19:45 UTC, as `cbed2dfbbb0037c3c50dd28738cc89a1d870a073`, all seven checks green. This commit is the source of the next package once its CI on `main` is green.

## NFTs and Realms after the repair, 19:27 UTC

- **Service ready** since 19:21:31 with `609876efb`. Block 969050 there: 15 transfers, block hash equal to our chain. Inscribe: list 200 in 0.65 s at 19:27.
- **Explorer pages opened during the outage** (969052, 969050) keep the older answer, without claiming absence. The live version does not read them again; #304 does.
- **Zero events with `complete: false`** and no block hash are not taken as proof of absence.

## Findings from design, checked at 19:53 UTC

- **Rune links** in the Tokens list are encoded twice and open "That is not a rune". Fix: mempool #265 (`ecd753f6b`), first merge after #261.
- **ZRC-20 names** such as `$ZEC` or emoji answered 400 in the overlay. Fixed in the backend-apis PR from `fix/zrc20-any-listed-name`; not in package `cbed2dfbb`.
- **Zcash node** unreachable since 00:49:44, last block 3,708,816. Owner: Codex.
- **Dogecoin** doginals, drc20, dunes: 503. According to the release list no Ord Dogecoin service runs; it needs a verified recovery point.
- **Block 969046**, read to the end at 19:53: Atomicals `partial`, no absence claimed. While it was being read, the live version claimed it (#319).

## Evening of 24 December, UTC

- **Fees 503 at 20:17:59**, after block 981470: one poll of 66,522 ms, 1,610 ms of it reading and 64,912 ms publishing. An earlier poll ending 20:12:37 took 94,511 ms, 94,019 ms publishing. Same cause as at 08:23 and 17:54; `saveInBackground` in #261 fixes it, not live.
- **Package run 51655481154 failed**: no room for more files in the build server's `/tmp`. Packing moves to the job's own disk in backend-apis #320.
- **#261, page check 1 of 3, failed at 20:01:48**: the browser crashed after 51 pages. 47 browser crashes on that server between 20:00 and 20:03, cause not known; a full `/tmp` alone did not reproduce it.
- **Home at 375** took 127.2 s there and 151.3 s in the run before. Design found that the idle page keeps the graphics process at about 97% of a core.
- **Pages without a source**, reported by design (39 of 115 pages show only "Not available right now"). The 21 routes named answer 503 because their source is not connected or configured, none because of a fault: Ark, Cashu, LSP directory, node releases, Payjoin, collaborative privacy, swap providers, multiparty signing, Taproot Assets, Utreexo, UTXO set (coinstatsindex, cohorts, protocols), Wildkin. Open decision for Codex: which are planned, and whether the others leave the menus.
- **#261, backend job, cancelled at 20:34** by its 90 minute limit; 269 of 275 suites had run. Two failed with ENOSPC under `/tmp/jest_rt`, one in the same minute; all three pass locally. Failed and open jobs are repeated without a new commit.
- **Slow large answers**: `/intelligence/ordering/findings` (7.3 MB) takes 0.14 s at the gateway and 23 to 36 s for a reader, compressed at the edge or not. The hop from the gateway to the public server carried about 230 KB per second. Branch `fix/gateway-compress-answers` sends such answers as gzip (about 0.6 MB). No PR yet, so that it takes no runner from #261.
- **27 more page sources** asked once at about 20:57: 12 answer, 13 are not connected (decentralized mining, node security, compact filters, accelerator directory, reserves, bootstrap snapshots). `bootstrap/overview` and `/chainstates` answer 503 `unavailable-node-source` each time: the reading of our own node fails, reason not logged. Asked Indexers which RPC methods the relay allows.
  Answer from Indexers, read from the relay code: `getchainstates` is refused, `help` is allowed only with `["help"]`; the other four are allowed. Open for Codex: allow `getchainstates` with the next planned relay restart. Our `help` call then needs the allowed form or has to go.
- **#320 merged**, 21:07 UTC, as `d2eb047b1a077efc497205571f78c9be140eaf9d`. Its tests failed once on time limits on the overloaded server and passed on one repeat of the same commit. This commit replaces `cbed2dfbb` as the source of the next package, once its CI on `main` is green.
- **#261, second attempt** of run 51647910832 started 21:06, same commit `07e9392db`: backend tests and page checks 1 to 3. Check 2 had failed on one page load over 45 s; 13 of its pages took more than 50 s. At that time 150 to 210 processes waited for 32 cores and swap was full.
- **Zcash**: the indexer on 8790 had stood still since 00:49 at 3,708,810; Indexers restarted it at 21:00:54. At 21:06:28 the Explorer showed tip 3,711,721 and protocols 1,311 blocks behind, `partial`. The node itself was not down.
- **RPC relay**: `getchainstates` is in prompts #23, not merged. Our `help` call must change before it is installed.
- **CI on `main` for `d2eb047b1`**: one of 5,606 tests over its 30 s limit (AbspController, about 2 s alone). The same file tree passed all seven checks in #320. Repeated once at 21:46.
- **Why tests run out of time**, measured 21:46: `runners.slice` may use 14.4 of 32 cores (`cpu.max 1440000 100000`) for 24 runners, all busy. It was throttled in 52% of all periods since boot; for 45% of the last five minutes no process in it could run. Limits belong to Codex. The four failures in #320 and the ones on `main` fell on different tests each time.

## Package `d2eb047b1`, 24 December 22:03 UTC

- **Source** `d2eb047b1a077efc497205571f78c9be140eaf9d`, CI on `main` 51667119450 green (tests repeated once). **Run** 51673726520, attempt 1.
- **SHA-256** `1aa92a1fce03ce0ed18793b94950bad41e23634e5342f1305e300c0c3d81cd29`, read from the job log and equal after taking the package from the store. It replaces `b6a639043`.
- **Contents**: everything on `main` since #302, last #317, #318, #319, #320. Its switch tool is `35a94f2c…`.
- **Not live.** Order: #301 alone first, then this package, both only after all gates pass.
- **#261, second attempt, page check 1 failed at 22:09**: only `swaps-inspect` at 375, page load over 45 s; 162 pages captured, nothing else blocking. No third attempt before the build server has room.
- **Rehearsal, 24 December 22:08 to 22:24 UTC**, private network, one run at a time, with the package's own switch tool. All four runs passed:
  - from #301 and back: 1,436 of 1,436 requests answered
  - from the live version `e5c1e6926` and back: 1,459 of 1,459
  - from #301, killed at six points: 2,240 of 2,240
  - from the live version, killed at six points: 1,940 of 1,940
- After every kill the old release came back and was verified; no candidate process was left. The manual step of the `b6a639043` tool is no longer needed.
- **Limits**: simulated sources and empty databases. This proves switching and rollback, not speed under real load.
- **Runtime needs compared with #301**: a search of the Explorer sources found no new environment names, no new tables, and the lockfile is unchanged.
- **Disk pressure, from Indexers after 22:24 UTC**: the fall on host 1 is temporary; Ord has been saving since 21:33 and will read again afterwards. The rise on host 2 (30% to 41%) has no known cause and no planned job; the ARC-20 service working through "btc" fits in time but its share is not measured.
- **#261, second attempt, backend cancelled at 22:36** by its 90-minute limit, with 252 suites passed and one failed. The failed file, `ark-native-proof.test.ts`, had two tests in which the native codec hit its own 5 s limit (`vpack-reconstruction.ts:22`): 5.5 s each, against 0.7 s and 0.6 s in green run 51537242933. The verdict was "unavailable", not "invalid", as intended. No limit was changed.
- **Same job, green run against this one**: native engines 392 s against 1,589 s, unit tests 1,625 s against more than 3,196 s.
- **To run these two tests locally** the codec must be installed in `rust/arkade-codec`; without it they fail after 0.08 s.
- **#261, second attempt, page check 2 passed at 22:38**: 160 pages in 28 minutes, none over 30 s. Two contrast findings and one blank canvas were reported without blocking. Page check 3 started at 22:38.
- **Package tester (`/tools/package`, `/api/v1/mempool/simulate`) answers 503 for every transaction**, reported again by design on 25 December. Cause: the shared relay allows neither `decoderawtransaction` nor `testmempoolaccept`. The fix is #244, not merged. It also needs Codex to install the bridge with a credential of its own, which decision 1 ("No new token or credential changes") does not cover.
- **Fees 503 at 22:51:20 and 22:51:26 UTC, right after block 981482; 200 in three direct requests after 22:51:31 and in the watch at 22:52:17.** A poll ending 22:50:56 took 23.9 s, 23.7 s of it publishing. #261 moves that write off the publishing path.
- **#261, page check 3 passed at 23:00.** Third attempt started at about 23:03 with only the failed parts (backend, page check 1, final frontend check), because the build server had room: runners stalled 9.5% over the last minute and 19% over five (47% at 21:45), 15 jobs instead of 24, nothing queued.
- **Search found no Bitcoin assets by name** (reported by design, 25 December; confirmed live for `DOG` and `840000:3`, both 200 with an empty list and no failure). Package `d2eb047b1` already names the gap in `notSearched`. The lookup itself is commit `b460c279`, branch `feat/search-bitcoin-assets` in backend-apis: runes by name or ID, inscriptions by ID, each with the block searched to. 100 local tests pass, 15 of them fail on the old search code. No PR yet, so it takes no runner from #261.
- **#261, third attempt**: page check 1 passed 23:27, final frontend check 23:27, mobile 00:02, backend 00:09 UTC on 25 December. WebKit and Firefox still running at 00:20.
- **Build server disk**, 25 December: 112 GiB at 23:56, 105 at 00:20 (design's readings), then 107 GiB rising by 435 MiB in 40 s. Several test runs of Inscribe, Core and StampDEX write and free space at the same time; it swings and no single cause was found.
- **To do, small**: `time-machine.service.ts:100` calls the group from 0 to 5 sat/vB "1-5 sat/vB". `history-validation.ts:69` and saved history use the same names, so old names must stay readable.
- **#261, third attempt ended 00:46 UTC, 25 December**: everything green except WebKit and Firefox. WebKit part 1 of 3 lost its browser twice while opening an empty tab (`browserContext.newPage`, 23:45:37), before any page was requested. Parts 2 and 3 and Firefox passed. Cause unknown; no memory kill was found in the runner's service. Fourth attempt repeats this one job on the same commit, started about 00:48.
- **`/tools/policy-lab` checks nothing** (design, 25 December: 503 for three valid payments). Same refused node call as the package tester, by a path #244 did not cover. Commit `17495faa3` on `feat/simulation-rpc-policy` (on top of #244, not in the PR yet) sends that call from the policy page and PayJoin to the bridge.
- **The policy page's explanations were wrong or made up**: fixed costs of 1,500 and 1,000 sats, a "typical" minimum of 1.0 sat/vB (our node: 0.1), "insufficient fee" explained as below the minimum although it is a refused replacement, and "min relay fee not met" not recognised. Checked against Bitcoin Core 29.x. Fixed in `a5f6b0d79` on `fix/honest-fee-words`, no PR yet. That release also reads both sets of fee group names; only a later one may write the new names, or a rollback would reject saved history.
- **Fallback if WebKit loses its browser on an empty tab again**: local branch `fallback/empty-tab`, `ee7d3575e` on #261's head, taken from design's 31e36af13, 10 of 10 harness tests pass. Not pushed, because a push restarts every check. Losses after the site was requested are judged as before.
- **Fees 503 from 01:05:59 to 01:07:01 UTC, 25 December**, right after block 981494: a poll of 63.2 s, 61.5 s of it publishing. The known cause, fixed in #261.
- **Fees 503 from 01:20:05 to about 01:21:01 UTC, 25 December**, right after block 981495: a poll of 42.8 s, 41.7 s of it publishing. Same cause, fixed in #261.
- **Genuine proofs of older blocks refused after a new block** (`POST /api/v1/intelligence/verification/spv-proof`, 503 `invalid-proof-source`). The shared relay keeps block answers for one to six hours with their old confirmation count, and the check required the exact current count. Shown live with block 123457: valid at 01:07:54 (tip 981494), refused at 01:20:38 (tip 981495). Fixed on `fix/cached-confirmations` (`284b3cae1`), together with Taproot Assets proofs, swap checks, address totals and the height of spent Ark outputs. The new tests for this fault fail on the old code. No PR yet: after #261. After release: ask for the same proof before and after a block.
- **Sending a transaction answers 400 for every failure** (`POST /api/tx`, `/api/tx/push`, `/api/txs/package`), also when the connection to the node breaks, times out or the relay answers 503. That reads as "refused" although the payment may have gone out: a risk of paying twice. Found by reading the code and shown in isolation; nothing was sent live. Fixed on `fix/send-outcome-unknown`: 400 only for the node's own verdict or unreadable bytes; otherwise 503 with `outcome` `unknown` plus `txids`, or `not-sent`. The node is asked once. `/api/txs/test` and the node page's calls follow the same rule. 15 tests fail on the old code, all pass on the new. No PR yet: after #261, before the other small fixes.
- **Slot after #261:** proposed to design to take #273 (refused input shown as an outage, including the silent payment address page) and `fix/send-outcome-unknown` into #265, for one CI run. Trial merge on #261 without conflicts; the generated matrix has to be regenerated on the final state.
- **Code -27 on sending** (already in a block) carried no text; Core's `mempool-provider.service.ts` looks for "already known" there and would report the confirmed payment as rejected. Fixed on the same branch. Whether that path uses Explorer in production is not checked. Wallet sends through Core, not Explorer (their statement).
- **#261 merged** at 01:49:16 UTC, 25 December, as `13543b0f133f2cd1c1102d7e204e7d4df163c616`; content identical to the tested head `07e9392db`, all required checks green (run 51647910832, WebKit and Firefox on the fourth attempt). #255, #256 and #258 closed as contained. Develop run: 51704552534. Not live: the backend still runs `404371b31`.
- **Why the last backend start took 13 minutes** (24 December, 01:03:58 to 01:17:09 UTC): 10 min 25 s went into restoring the history of replaced payments, before the server listens. 28,041 files (77 MiB) are read one after another, then checked with the node; the log does not separate the two. The journal of the whole host has no lines from 01:04 to 01:13. Fix on `fix/faster-history-restore` (`c35024bd0`): eight small files at once, same checks, two timing lines. Not measured on a real disk. Wanted in the same release as #261.
- **Host 1 has no date below 10%** (Indexers, 25 December, about 01:55 UTC): even without Ord's catch-up, Core, Atomicals and the TAP Ord writer keep reading. Reported to Codex.
- **Sending, follow-up:** the outcome is called `unclear`, not `unknown`, because the live Inscribe server searches for "known" and would read it as already sent (`acf9987d4`). Core fixed its side on `f83690136`, not live. Inscribe has a fix, not live.
- **#321** (runes and inscriptions in Bitcoin search) merged into backend-apis `main` as `0cee273fe1e4c60570046c895f0406368051521b`. Not in package `d2eb047b1`.
- **#265** at `09dab9b17` contains develop `13543b0f1`, #273 and the send fix `acf9987d4`; run 51706062839, watched by design. Later, not in this PR: treat 404 and 405 on sending as "may have been sent", because the public nginx cannot be checked from here.
- **Restart, measured by Indexers at 02:01 UTC, 25 December**, 300 random files each on host 2: 41 files/s one at a time, 96 files/s four at a time, about 18,500 files/s from memory. Reading more files at once would still leave 7 to 8 minutes, above the goal of five.
- **Restart, final fix** on `fix/faster-history-restore` (`c33ae7752`): the server starts once the mempool and blocks are loaded; the history of replaced payments follows in the background, two files at a time, with every check it had. Until then API and live updates answer `rbf_restore_pending`. From the last start's times, answers would begin after about 2.5 minutes instead of 13; calculated, not measured. Preloading the files is no longer needed.
  - Changes that arrive meanwhile are held (at most 150,000) and applied in the step in which the history becomes available. A stop gives up at once and changes no file; replacements seen during that loading are then lost.
  - A node that does not answer is asked again for up to an hour. After that, or with a damaged file, the history stays unavailable until the next start. The log names the number of damaged files.
  - Blocks mined meanwhile get no stored audit. A page open at that time shows "unavailable" until it is reloaded (passed to design).
  - Log lines to measure: "Read N saved replaced transactions in X ms", "Checked the saved replaced transactions with the node in X ms", "Restoring replaced transactions in the background ended after X ms: available".
- **Failed runs from server overload, 25 December**: backend-apis `main` after #321 (run 51705831604, 02:13, eight unrelated suites out of time) and "Documentation gates" of #265 (run 51706062839, 02:16, "gateway startup timeout" after 5 s). Runners waited for CPU 72 to 80% of the last five minutes. No product check failed on its content.
- **Combined branch** `integrate/backend-fixes-1225`: restart, block details from an earlier tip, refusal texts, compressed gateway answers, and a start wait of 60 s instead of 5 s for the test gateway. One CI run instead of four; proposed to design right after #236.
- **Restart, real backend process, private, 02:30 UTC, 25 December.** 3,000 saved files, stand-in node with 50 ms per answer, develop `13543b0f1` against the combined branch at the same time:
  - first answer after 28.5 s (develop) and 1.8 s (branch); history complete after 28.5 s and 25.5 s; both wrote the same index, same hash
  - node without usable answers: develop had not answered after 100 s; the branch answered after 1.8 s, paused 60 s and then 120 s, stopped within about a second on SIGTERM, and left every saved file unchanged
  - Not covered: a full mempool, the real disks, the database and blocks. The live time is still to be measured.
- **Switching the backend is on hold by `docs/operations/DEPLOYMENT.md`**: it asks for a second instance that listens before the old one stops. With this branch a gap of about 78 s to 2.5 minutes remains. Decision for Codex: accept one announced gap, or prepare a second instance (host 2 had 52 GiB available at 02:23; the live backend uses 5 GiB).
- **The official release build cannot pass yet**: `universe-release-artifact.yml` requires `docs/acceptance/qualified-release-evidence.json`, which is not in develop, and the workflow has never run. The live backend `404371b31` was placed as `releases/backend-<sha>` with its own systemd drop-in; no record of its build was found. Question for Codex: which route applies to a backend-only release?
- **Silent payments index about 9,600 blocks behind** (reported by design; live at 02:43 UTC: 971875 of 981500, block time 17 October). Cause, from the code: each missed block costs one node request per input, in sequence, and one failure discards the block. Fix `b0c6519bf`, in the combined branch: one block read with spent outputs, a pause of 5 s to 5 min after it, a pause file in the cache directory that stops it without a restart, only the newest block waiting in memory, key checks in steps of 10 ms (0.8 s in one piece before, measured in isolation with 8,000 inputs). Its share of the reads on host 1 is not measured; asked Indexers. The reason shown live ("RPC is unavailable") dates from 24 December, 07:40. After release: compare the stored entry of one block indexed earlier with a fresh one, and watch the height.
- **Fees 503 on 25 December**: at 02:35:05 UTC, back by 02:35:09, after block 981498; and from 02:43:07 (block 981500). The poll logged at 02:38:33 took 119.8 s, 119.3 s of it publishing. Same cause as before, fixed in #261, not live.
- **More fee outages, 25 December (UTC)**: back at about 02:44:35; then 02:49:38 to 02:50:36 (block 981501), 02:52:20 to 02:53:16 (block 981503) and 02:54:15 to 02:55:16 (block 981505). Watched once a minute, so times are accurate to about a minute. Same known cause, fixed in #261, not live.
- **develop's backend job after #261 failed at 02:44 UTC** (run 51704552534): 3,620 tests passed, one ran out of time (30 s), "restores a complete history from what was really on the disk, whenever the power fails". It wrote hundreds of files and waited for real disk syncs; 40.5 s on the busy server, 1.4 s here. It now keeps the simulated states in memory and records a sync instead of waiting for one; its limit is 120 s. Every assertion is unchanged, and it still fails when a file is published without a sync.
- **The backend adds to host 1's disk load** (measured by Indexers on host 2, 40 s at about 02:45 UTC): about 14 single `getrawtransaction` calls per second with details, 63% of them for transactions older than a year, about 70% slower than 5 ms. Their estimate, not a measurement: a quarter of Core's 115 disk reads per second. The silent payments backlog fits this pattern, but visitors' pages use the same call. Fulcrum made 147 of 381 disk reads per second at about 02:46 UTC, in bursts.
- **Balance questions to Fulcrum were not shared**: each address overview asks twice, and a question sent cannot be withdrawn, so a visitor who gives up and asks again adds another. Now shared like the UTXO reads: per script at most one running and one waiting, never an answer to an older question. Isolated test: 32 questions for 16 visitors before; for ten visitors who leave, 10 before and 1 now. The effect on the live disk load is not known.
- **Repeated calls to the node** (measured by Indexers, 40 s at about 02:59 UTC, 25 December; backend and Electrs together): `getblock` 53 calls, no repeats, so sharing identical block calls would not help. `getrawtransaction` 6,436 calls, 2,045 of them repeats. `getblockhash` 229 calls for 10 different heights, `getblockheader` 298 for 125. #261 already keeps spent outputs and shares simultaneous reads, but is not live. No further cache until the same count has been taken before and after the backend release.
- **Disk reads, average of about 02:48 to 02:58 UTC** (Indexers): host 1 251 per second (Core 27%, Fulcrum 22%, ElectrumX 22%, Ord 13%, Atomicals NFTs/Realms 10%, TAP Ord 5%); host 2 201 per second (Electrs 58%, DMT index 40%, which Indexers is looking at).
- **The second balance question per address overview stays**: the unconfirmed balance can change without a new block, so an unchanged height and hash do not replace it.
- **backend-apis `main` with #321 is green** (`0cee273fe`, run 51705831604): only the failed `tests` job was run again, at 03:22 UTC, 25 December, once the runners waited for CPU about 30% of the time. It passed without a change. No package has been built from it; `d2eb047b1` stays the one after #301.
- **Fees 503 from about 04:16 to 04:19 UTC, 25 December**, right after block 981513: the poll logged at 04:18:13 took 116.8 s, 113.9 s of it publishing. Known cause, fixed in #261, not live. Blocks 981510 to 981512 (04:12 to 04:15) passed without a failure in checks about once a minute.
- **#265**: backend job and all three route checks green in run 51706062839; the documentation job still has to be run again by design.
- **develop's run after #261 ended at 04:44 UTC, 25 December, with two failed jobs** (51704552534). All route, layout and visual checks passed. Failed: the backend job (the one slow test, see above) and "WebKit and Firefox". There Playwright's WebKit driver crashed at 04:26 ("Assertion error" in `WKPage._onTargetCreated`, on the second attempt of one page), and at 04:29 an address page did not load in Firefox within 90 s. No page fault was measured; runners waited for CPU about 74% of the time. The failed jobs will be run again when the server is calmer. The crash was passed to design, who owns the harness.
- **GitHub's artifact storage quota is used up** (first seen 04:29 UTC, 25 December). Jobs do not depend on it: build and evidence stay on the build server.
- **The runner clean-up ends parallel jobs of the same run** (found by design, checked here in the script and its log, 25 December). At 04:46:23 UTC the clean-up after #265's layout job sent TERM to nine processes; in the same second WebKit ended with code 143 in the parallel "WebKit and Firefox" job. `/opt/actions-runner/hooks/job-completed-cleanup.sh`, `belongs_to_this_job()`, accepts every process of the runner user that carries the same `GITHUB_RUN_ID`. Processes in job containers belong to that user but not to a runner service, so nothing protects them. Owner action for Codex: also require this runner's `RUNNER_NAME`, and drop the match on the run id in the command line. Until then failed jobs of one run are run again one at a time.
- It does not explain develop's WebKit crash at 04:26 UTC. That was a gap in design's guard against driver crashes; fixed in `6a296237d`, comes with #248.
- **Two abandoned requests keep Electrs reading on host 2** (found and measured by Indexers, 05:22 to 05:25 UTC, 25 December): two of its 105 threads do practically all of its reading, about 500 KB/s each, 21 and 18 GB so far. Electrs finishes a request even when the caller has gone. It made 112 disk reads per second, 78% of the host's. At that pace such a read takes about 10 to 12 hours. Nobody restarts Electrs for it.
  - Our log for 24 December, 16:30 to 20:30 UTC: no address read hit our time limit; 75 were abandoned by the caller, 43 of them during a summary request to Electrs. That fits, but does not prove which requests they are: Core's direct `/utxo` requests are not in our log.
  - Indexers is building an optional time limit in Electrs that saves progress and answers "still being read". The backend now names that as a timeout (504) instead of "could not be reached"; it was never shown as empty.
  - Core's proxy, read by Indexers in its configuration: `/address/:address/utxo` waits 15 s for Electrs and falls back to our gateway only when nginx itself fails or times out (`proxy_intercept_errors` is missing there). An own 503 or 504 of Electrs would be passed on. So the limit should be 20 s, above both callers' 15 s: nobody sees the new answer and the proxy stays as it is. This replaces the earlier suggestion of 8 to 10 s.
  - Tested in the backend: such a refusal ends the shared request, readers cause one request per wave and never a loop, and the next visitor asks again.
  - Open: a history that needs 12 hours would need about 2,000 requests of 20 s at today's speed. The disk is protected, but such an address stays unanswered until Electrs reads less per entry.
- **develop's backend job** was started again on its own at about 05:19 UTC, 25 December, with the runners calm.
- **develop's backend job is green on the rerun** (run 51704552534, job 159919445510, ended about 06:09 UTC, 25 December) without a change: 3,621 unit tests and the 28 database tests passed; the slow test took 8.0 s. Still failed in that run: "WebKit and Firefox". It is run again after #265's rerun of the same job has ended.
- **#265's rerun of "WebKit and Firefox" failed at 06:31 UTC, 25 December, on the same two things as develop** (job 159921668348): the WebKit driver crash that design's guard misses (fix `6a296237d`, comes with #248), and one Firefox load of the address page over 90 s. No page fault measured, clean-up script not involved. In both Firefox failures at least one screen size had passed before. Load is the likely cause, not proven: runners waited for CPU 73 to 74% of the time. The next attempts wait for a calm server, one at a time.
- **Fees 503 from about 06:39 to 06:41 UTC, 25 December**, right after block 981523: the poll logged at 06:40:31 took 88.2 s, 87.0 s of it publishing. Known cause, fixed in #261, not live. Between 04:19 and 06:38 UTC no check failed, about once a minute.
- **#248 now carries #265** (design, 25 December): head `7d7d8016d`, run 51741324648, with both fixes for the browser job. No more reruns on #265. develop's browser job is not run again either; the merge of #248 starts a full develop run.
- **Combined branch on #248's head, tried privately**: no conflict, no file changed on both sides, types clean, 566 affected backend tests pass. The generated matrix must be regenerated in the final merge (`electrum-api.ts` and `index.ts` changed); tried out, only hashes and sizes change.
- **Fees 503 from about 06:45 to 06:46 UTC, 25 December**, with block 981524. Cause not confirmed: the backend logs a mempool poll only above 10 s, and until 06:48:09 there was no such line. Processing the new block itself also holds up the main loop in the live version (one node request per transaction); #261 changes that too. Which of the two it was is not known.
- **Fees 503 from about 06:53 to 06:54 UTC, 25 December**, with block 981527: the poll logged at 06:53:59 took 75.3 s, 74.8 s of it publishing. Known cause.
- **Fulcrum did not answer for at least 60 s before 06:50:44 UTC, 25 December**: 45 tip questions of the live backend timed out, the only such episode since 02:00. At 06:54 an ordinary address answered in 0.6 to 0.7 s. Cause not proven. Indexers: host 1's disk was at 100% from 06:40 to 06:50 and wrote 8.2 MB/s instead of about 2; four blocks arrived within seven and a half minutes, the third at 06:49:03. Their reading: Fulcrum was working on that block on a full disk. The next episode is reported to them at once.
- **The long reads in Electrs on host 2 renew themselves** (Indexers, about 08:26 UTC, 25 December): one of the two old ones has ended, the other has read 22.6 GB, and a new one started at about 08:20 to 08:22. Our log has five summary requests to Electrs that began between 08:20:00 and 08:22:19 and were left by the caller after 3 to 6 s; which one it was is not known. So waiting does not lower the pressure for good. #261 shares one request per address and lets the next visitor join it; the time limit with electrs #5 ends the long reads. No separate live change for it.
- **Fees 503 from about 08:59:30 to 09:00:30 UTC, 25 December**, with block 981536, the third block within about four minutes: the poll logged at 09:00:25 took 46.1 s, 45.1 s of it publishing. Known cause. Before that no failed check of the fees since 06:54 UTC.
- **The runner clean-up stopped #248's browser job** (run 51741324648): at 09:05:36 UTC, 25 December, the clean-up after the layout job sent TERM to nine processes; WebKit ended with code 143 in the same second. The layout job itself had failed on one click (`chain-menu@phone-390`, 30 s time limit), with runners waiting for CPU 72 to 82% of the time; cause not proven. All other jobs so far are green, three visual jobs still run. Both failed jobs have to be run again one at a time. The script is unchanged since 12 November.
- **Protection of the browser job in the workflow** (design, `65b4bfee4` on `test/webkit-driver-crash-62`, no PR yet, not in #248): "WebKit and Firefox" starts only after all other jobs have ended, also if one of them failed, so that a skipped required check cannot count as passed. Read and tested here: its test fails without the condition and with a job left out. The clean-up script itself still has to be fixed by Codex. Design runs #248's two failed jobs again, layout first.
- **A third job of #248 failed at 09:14 UTC, 25 December**: "Visual matrix (protocols-and-home)", one page load over 45 s (`home chain-down default @1440`), no contrast failure, clean-up script not involved, runners waiting for CPU 60 to 72% of the time. Whether to run the jobs again or to push the workflow order into #248 is design's decision.
- **The CI jobs share a fixed limit of 14.4 of 32 cores and run into it all the time** (found by design, checked here about 09:20 UTC, 25 December): in 30 s they were throttled in 300 of 301 periods, while 40% of the host's CPU was idle. `cpu.pressure` "full" of `runners.slice` was 34 to 38%. The limit is set by `universe-resource-balancer` (45% runners, 45% inference, 10% system). This probably explains the single time-outs on different pages; not proven for each. Decision for Codex: a higher limit while the rest is idle, or fewer jobs at once.
- **#248 is run again job by job by design** (layout, protocols-and-home, browser job last). No other full run is started meanwhile.
- **Node page without an answer from about 09:26 to 09:27 UTC, 25 December**, after block 981539 (first seen about 09:25:30): `/node/overview` gave no answer within 20 to 30 s, and `/block-height/969052` once gave none either. At 09:27:20 the node page took 4.8 s, from 09:27:33 again 1.0 to 1.4 s. The poll logged at 09:27:19 needed 27.4 s to read 37 new transactions from Bitcoin Core (otherwise mostly 0.2 to 3 s). So Core on host 1 answered slowly; why is not known. Disk pressure at 09:26:43: host 1 50%, host 2 45%. Reported to Indexers while it was happening. Fees and tip stayed available.
  - Measured by Indexers on host 1, 09:28:08 to about 09:29:15 UTC, two minutes after the worst moment: disks 100% busy, full pressure 50 to 52%. Bitcoin Core read 84 times per second (41 to 59 on average between 07:55 and 08:24) and wrote 11.5 MB/s, all other services together about 1.3 MB/s; Ord read 65 times per second, ElectrumX 55, Fulcrum 15. Block processing is likely, not proven. Several services read at once after each block, on two spinning disks.
- **Fees 503 around 10:06:30 UTC, 25 December** (first failed check 10:06:28, good again by 10:07:26), after blocks 981540 and 981541 within about 80 s: the poll logged at 10:06:37 took 79.4 s, 78.7 s of it publishing. Known cause, fixed in #261, not live. Node page, overlay, tip and block lookup stayed available.
- **#248, runs one at a time:** "Mobile and adaptive layout" passed on its second attempt; "protocols-and-home" is running, the browser job comes last.
- **Electrs #8 (time limit for long address reads) is not ready** (Indexers, 25 December): on a private test chain an address whose unspent outputs add up to 0 lost its saved progress on every request and answered 504 for ever; 1,237 of 1,239 checks were the same as before. Fix `19e36ee` written, not built. Do not plan with `9ae4b3d`.
- **An older fault, by the code also in the live Electrs:** it aborts when it asks the node for the newest block while blocks have been taken back and the replacement is not there yet; systemd starts it again after 15 s. Fix `8d4c1c9` written, not built or tested. Both belong in the same coordinated switch.
  - Our side, read in the code of this branch: a refused connection becomes 502 `upstream-unavailable`, never an empty history or a zero balance (tested); no shortcut from "balance 0" to "no unspent outputs" was found in the address code. No old address values are shown instead.
  - **Both Electrs fixes passed Indexers' comparison on the private test chain** (25 December): 1,239 checks for the time limit and 410 for a node standing below Electrs, none different. The version with electrs #5 to #7 stopped itself when the node came back from a restart 5 blocks older; the corrected one waited and matched the node afterwards. Not covered: real data, real load, the 30 busy addresses at the same block hash. CI and merge come after Core's browser run. The Electrs switch is Indexers' and is not done at the same time as our backend release.
- **Fees 503 around 10:52:50 UTC, 25 December** (good again by 10:53:46), with blocks 981544 and 981545 about 17 s apart. The poll logged at 10:53:13 took only 14.6 s, and the fees already failed before it began, so slow publishing does not explain the start.
  - **Second cause, read in the live code (`404371b31`), likely here, not proven:** if the node already stands at a new block that this backend is still processing, a fee request throws the last poll away. The finished block then cannot bring the fees back; only the next complete poll does. It may also explain 06:45 to 06:46.
  - #261 keeps that poll, so the processed block brings the fees back at once (test "a block brings fees back at once, also when the node tip was seen before the block was processed", run here, passed).
  - **Not removed by #261:** while a new block is being processed, `/fees/recommended` can still answer 503 for a short time, on purpose, so that no old fees pass as current. So the release should make these outages much shorter, not rule out every one. To be measured after the release.
- **Decision by Codex, 25 December about 11:00 UTC: the backend release with #261 goes before #301.** Conditions: all required checks, by way of develop and main, only on universe-indexers-2, no Electrs change at the same time, preferably without a gap, otherwise one announced read gap of at most 150 s at a quiet time with writes protected and last verified reads, a tested way back and recovery in under five minutes, full disk pressure (avg300) on host 2 below 10% in four readings over 15 minutes. Afterwards verify the live commit, fresh fees, whole transactions and the way back. The CPU limit of the runners stays; heavy test runs one after another.
  - State: develop is 13543b0f1 (#261); its browser job failed, the fixes are in #248. So first #248, then develop's full run, then a pull request to main from a fixed branch at that commit.
  - Host 2 has not been below 10% once in 368 readings since 24 December; lowest 19.9% (10:46 UTC, 25 December). `host2_gate.py` watches for it.
  - Same dependencies, same lock file and same database version (113) as the live `404371b31`; develop merges into main without conflict.
  - **Way of switching, to be rehearsed:** the blue/green switch of 19 December (task file of the product evolution, handoff 16). The database lock allows one backend only, so the second instance on 8997 gets its own cache folder and no database access: it only bridges reads and never becomes a second writer. Without that bridge #261 alone would stay away for about 6 minutes, because it still waits for the history of replaced payments; only `c33ae7752` in this branch listens before that.
- **Order agreed with design, 25 December:** #248, develop's full run, release branch to `main` (develop's commit plus the two workflow commits `65b4bfee4` and `0fd0dd3ec`, no app code), then #272 (now contains #248, #249 and the CI fixes), then this branch. One full run at a time.
- **The live frontend (`398824748`) and #248's new send answers:** its own error text function was run on them. It prints them as JSON behind "Failed to broadcast transaction:", with the warning "This may have been sent. Look up the transaction ID before you pay again." and the ID readable; never shown as sent. The lead-in contradicts the warning; design's pages in #248 fix that once the frontend is released.
- **dev.explorer.bitcoinuniverse.io** serves the frontend `a31ab6cc9` and passes `/api` to the live backend, so a new backend cannot be tried there separately. No written procedure for updating it found; question to Codex.
- **Host 2's readers, measured by Indexers at 11:05 UTC, 25 December (40 s):** the DMT index 338 reads per second (64 MB/s, one pass through its database, probably the row count of the old version), overlay 18, live Electrs 2 (68 at 10:28), all others about 5; full pressure 15%. The long abandoned Electrs reads have ended, but can come back until #261 is live. Indexers installs the DMT version without that count once the pass has ended, then measures 15 minutes. In 18 to 25 December the host's own 10-minute records never show avg300 below 10% (lowest 17.9%).
  - Agreed: no Electrs switch before the backend release is finished; the bridge on 8997 is announced first and never started inside the four readings.
- **Bridge for the backend switch** (`scripts/universe/read-bridge.mjs`, 7 tests): without the database, owner data (keys, watchlists, notifications) and timestamp records are kept in memory only, so entries would be lost and lists would look empty. The guard in front of the second instance lets through only listed reads (fees, node page, tip, blocks by hash, transactions, addresses) and sends; everything else gets 503 "Nothing was saved", also the live socket. A send that breaks off is unclear and is never repeated.
  - Not yet proven: that every listed read really needs no database. The rehearsal compares both instances answer by answer.
  - Limit: block lists, charts, mining pages and the live updates stay away while the real backend restarts, about 6 minutes with #261 alone. Question to Codex whether that is acceptable; with `c33ae7752` (this branch) the restart is estimated at 78 s or more.
- **Decision by Codex, 25 December: at most 150 s without an answer, on every read path, watchlists included.** Writes stay safe, no blind repeats, transaction IDs preserved. The combined branch may be included for early readiness. The rehearsal measures the real restart and every route, also the late history and writes. Disk pressure and all earlier gates stay. Codex switches the frontend on dev once #248 is green. So the order is: #248, develop's run, this branch, release branch to `main`, then #272.
- **Correction: early listening alone is not enough.** The last real start (24 December, universe-indexers-2, busy disks) took 13 min 11 s from systemd's start to the open port, not 6: 68 s until the first log line, 3 s to the database, 65 s until the start of the cache load, 17 s mempool cache, about 10 min 25 s history of replaced payments, 14 s rest. Without the history that leaves about 165 s plus the stop. The history itself stays 503 while it loads in the background, which counts as a read path too.
  - Direction, not built yet: the new backend starts next to the old one, loads everything and only then takes over the database lock, so that the gap is the handover alone; the cache files are read into memory beforehand.
- **Reading the cache into memory before the switch** (`scripts/universe/prewarm.mjs`, 6 tests): only reads, at a set number of files per second, stops when full disk pressure rises by more than allowed or cannot be read, and shows with `--check` how much is still in memory, counted in whole pages. How much time it saves is not measured yet.
  - Agreed with Indexers for host 2: announce time and rate first; stop at a rise of more than 3 points; order: the four readings, then one slow copy of the cache folder for the rehearsal; reading into memory comes right before the switch, and the pressure must be below 10% again after it. DMT's long read is still running (avg300 18.8% at 11:19 UTC).
- The shared Bitcoin relay on 28332 was down from 11:14:43 to 11:16:37 UTC, 25 December, by a mistake during an update (Indexers). Our live checks, about one a minute, all answered 200.
- **Danger to visitors' money in the live backend (found by design, 25 December, checked here at the original sources):** `/intelligence/payments/payjoin/compatibility` lists JoinMarket as "production", although its makers warn that sending a Payjoin with v0.7.0 to v0.9.12 can lose all the coins spent (archived, not fixed). BTCPay Server removed Payjoin in 2.5.0, Wasabi sending in 2.8.5; Sparrow only sends.
  - **Our own check had the same gap:** `/analyze` did not look at the signature type a receiver sets on the sender's inputs. All six open types passed. Proposal and signed transaction are now refused with a plain warning; the list names only Sparrow as sender and warns about JoinMarket. Tests: 7 of 9 new ones failed before the change, all pass after it. The native signature engine is not built locally, so one older test runs only in CI.
  - Not live before the backend release. Question to Codex: block the two paths at the gateway or the edge until then.
- **#248's browser job failed on its second attempt** (11:24:54 UTC, 25 December) on one page: WebKit, `opentimestamps@phone-320`, "Provisiolal navigation canceled". Firefox passed, the other two WebKit parts had no failure, the clean-up script was not involved. All other required checks are green, so only this job has to run again, alone (design).
  - JoinMarket is also marked `maintenance: archived` with a warning in the protocol list of collaborative privacy (`/intelligence/collaborative/protocols`), on design's hint; the live page had invited people to use it.
  - Design's page in #272 also names Bull Bitcoin and Cake Wallet. Their payjoin library refuses open signature types since 1.0.0-rc.8. The backend list stays with Sparrow; nobody made a payment to test any of them.
- **DMT on host 2 runs the corrected version since 11:29:12 UTC, 25 December** (Indexers): `/status` answers in 4 ms instead of not at all; 448 abandoned questions had been queued. Indexers' pressure readings run since about 11:30; no extra reads from here meanwhile.
  - Our overlay added to that queue: it asks each source at most every 15 s and one question at a time, but did not pause after failures. Fixed on backend-apis `fix/pause-failing-source`: the pause doubles with each failure in a row up to two minutes and ends with the first answer; the chain's own node is always asked at the normal pace. 253 tests pass. No pull request yet, to keep the build server free; not in the packages that wait.
- **Payjoin block on the live site (Codex, `04-payjoin-hold.conf` on Hostinger).** Checked from outside at about 11:35 UTC, 25 December: GET `compatibility` and POST `analyze` answer 503 "Temporarily unavailable" on the live site, also with a slash at the end, capital letters or a query; signet and testnet4 answer 503 `network-unconfigured`; dev answers 503 and 403. The tip answers 200.
  - **Lift it only when** the backend with both fixes is live, and behind the same entry (a) the list names Sparrow as sender only and warns about JoinMarket, and (b) `analyze` refuses a proposal for each of the six open signature types and still accepts an ordinary one. Then report to Codex; Codex lifts it.
  - **Wallet** (`backend/shared/private-payments/payjoin-v2.ts`) refuses every Payjoin proposal today. **Core's** Payjoin suite accepts only SIGHASH_ALL when it checks the signed payment, before sending. Core's older `universe-pay/payjoin-v2.ts` compares `pi.txid === pi.txid`, which is always true, so a removed input can pass; only a test uses it. Both reported to their owners.
- **Clean-up script of the build server** (root's, `/opt/actions-runner/hooks/job-completed-cleanup.sh`, SHA-256 `dc9adcef…`, `belongs_to_this_job()` lines 132 to 136): it matches the run number, which all jobs of a run share. At 09:05:36 UTC the end of #248's `mobile` job on universe-6 sent TERM to processes of the same run; the browser job ended with exit code 143 in the same second. A corrected copy, tried with dummy processes, leaves another runner's process alone and still stops its own. Not installed; owner step for Codex.
- **Fees:** 503 seen once at 11:35:57 UTC, back by 11:36:50, right after block 981548.
  - **Wallet's answer (read in its code on develop `99b8c40cb`, no new test):** a website's request to sign with NONE or SINGLE, with or without ANYONECANPAY, is refused before the signing window opens (`psbt-safety.ts:137`). ALL with ANYONECANPAY is allowed and marked in the review. Signing for websites is switched off in the released extension. Our rule for Payjoin goes into the wallet's later Payjoin work.
- **The bridge now covers the history of replaced payments too** (`scripts/universe/read-bridge.mjs`, 25 December). The second backend, started beforehand on its own copy of the cache folder, answers the listed reads, the four history paths and sends for the whole switch. Everything else, with the live connection, goes to the real backend, and while that is down gets 503 "Nothing was saved". So a history that loads for minutes after the start is not a gap.
  - What is left to stay under 150 s: the time from the real backend's stop until it answers again, for block lists, charts, mining, watchlists and live updates. Not measured yet; the start of 24 December spent 68 s before its first log line and 65 s between the database and the cache load, the reason for the latter is unknown.
  - Nothing is asked twice: a write that breaks off reads as unclear, never as "nothing saved". 11 tests pass. To prove in the rehearsal: same answers from both backends for every listed read, and the second backend's history complete from the copy.
- **Host 2's disk pressure was below 10% for the first time at 11:49:13 UTC: 9.19%** (10.45% at 11:44:02). Four readings in a row are needed.
  - **Core's answer (25 December):** both gaps were real and are fixed with tests (its count: 69 pass). The suite now refuses an open signature type before the sender signs, and the older check compares the real transaction ID. They come with Core's next development release (#943), not with the waiting release `4c60dc940`; production lacks them. Core found no mention of JoinMarket, BTCPay or Wasabi in its code, pages and docs. Open for Codex: whether the early refusal should reach production sooner.
- **Host 2 stays just around the limit (Indexers, 25 December):** below 10% from 11:45 to 11:53 UTC, then up to 11.5%, 9.1% at 12:00. A new window runs until 12:24; no extra reads from here. DMT also wrote 2.13 million finished rows again every hour; fixed there since 12:00:09 (index-dmt #40).
  - **What remains is our overlay's `multichain.sqlite`:** 14.8 GB, 800 MB of it in memory. Neither #261 nor #301 changes its tables or writes; package `d2eb047b1` only moves the reads off the main thread.
  - **One cause found in our code:** every 30 s poll wrote every waiting Dogecoin transaction again, with two index entries, only to move its time. Fixed on backend-apis `fix/write-only-changes`: a change is written at once, an unchanged one every five minutes. Its share of the 35 writes a second is not measured. No pull request yet.
  - **No old rows are deleted:** they are the visible history, and that could not be undone. Lasting plan: new rows in a new small file, the old one for reading only. Indexers may keep the file in memory as a test after the backend release and before #301's comparison readings.
- **Can a payment be sent twice by itself? (design's question, 25 December, read in the code)** Not in our own path: the gateway (live `8c98666d4`) repeats only GET and HEAD, the backend (live `404371b31` and this branch) calls the node once, and the bridge sends once to one backend (tested).
  - The guard between Electrs and the node on develop could repeat a send after 429, 502, 503 or 504. Only programs that send directly through Electrs use it. #251 closes it (`870eb6574`, 23 December 20:07 UTC; Codex deployed a guard from that branch at 20:16). To confirm on host 2: SHA-256 starts with `53684bffd66efd89`.
  - Open: the relay and Electrs (asked Indexers), the ingress on Hostinger (Codex).
- **The clean-up script of the build server is fixed** (installed 11:39 UTC, 25 December, SHA-256 `1e9e34f3…`). The installed rule, tried with dummy processes, leaves another runner's process alone and stops one in its own workspace.
- **Host 2: 5.75% at 12:04:50 UTC**, the lowest reading so far.
  - **Which answers may read as "not sent" (for design's #272):** 413 and 415 come only before the send begins; our gateway and backend never give 401, 403, 414 or 429 for the two send paths, and never pass such a status on from the relay. But the live backend passes on the node's own fault `-32603` as 400, and the page in #248 reads any negative code as "Not sent". Reported, with the list of real verdicts in `send-outcome.ts`; #248 is not restarted for it. After an unclear send, `-25` can mean that the payment went through the first time; a hint is suggested.
- **Codex's answers (25 December, 12:10 UTC):** the proxy on Hostinger has one upstream (127.0.0.1:8385) and no rule that sends a POST again. A timeout or an internal fault must never read as a refusal. The early Payjoin refusal goes into the first safe backend release, with tested refusal codes; the block on the two Payjoin addresses stays until the fixed backend was checked directly. All pressure, CI and rollback limits stay. Passed on to Core and design.
- **Host 2 met the pressure limit for the first time:** four readings in a row below 10% over at least 15 minutes (11:59:36 9.54%, 12:04:50 5.75%, 12:10:00 8.52%, 12:15:35 9.50% UTC, 25 December). It proves that the limit can be met, not that a switch may happen now: four fresh readings are needed right before it.
- **#248's browser job failed on its third attempt** (12:20:38 UTC, 25 December). WebKit passed completely. Firefox stalled in `address-portfolio-target.ci.test.mjs`: the address page at 768x1024 did not report "load" within 90 s, twice, with all requests done. The runner had enough memory and got no stop signal; the cause is unknown. All other checks are green, so only this job has to run again, alone and unchanged.
- **Design's session was ended for lack of memory at 12:24:16 UTC** (kernel log, scope of the terminal it ran in). All sessions share 56.6 GB and used 56; bitmapworld's design session ended the same way at 12:19:00. The runners were not affected. Nobody restarts #248's job until design is back or Codex decides.
- **The scheduled live check on develop fails** (run 51772539025, 10:46 to 10:51 UTC): the pinned protocol list is newer than the live overlay (patina, tandem and anima are not served yet), which stays so until a newer overlay is live; `/dogecoin` did not finish loading within 45 s; a screenshot of the address page waited 30 s for fonts. At 12:25 both pages answered 200 in under 0.6 s, the address data in 4.9 s.
  - **Cause of the shortage:** `/tmp` on the build server lives in memory and holds 52 GB, 27 GB of it scratch files of the sessions; the largest folder is 13 GB (Indexers' session, told at 12:33 UTC). Nothing was deleted here; 4 MB of it is ours. Design's session was back at 12:29, and #248's browser job was running again by 12:32.
- **Host 2 rose again after its four good readings:** 14.76% at 12:21, 17.30% at 12:26, 20.04% at 12:31 UTC. Cause unknown; asked Indexers.
- **Decided by Codex (25 December):** small scratch files stay in memory, no large builds there, disk scratch only when bounded and with more than 100 GiB free throughout. Indexers is compressing its own 9.9 GiB test database. The switch on host 2 waits for a sustained recovery of the disk.
- **Bootstrap page (`/intelligence/bootstrap/overview`, 503 live):** the node relay allows `getchainstates` since 11:16 UTC on 25 December (prompts #23) but refuses the general `help` call, and our reader gave up because of that one. It now shows the chainstate and reports as unknown (`null`) whether the node offers `loadtxoutset` and `dumptxoutset`; a plan that needs one of them stays refused, with that reason. 59 tests pass. Live with the backend release; whether the live relay answers `getchainstates` for us is to be checked then.
- **Sending twice, the last two links (Indexers, 25 December):** the relay in front of the node never repeats a send and refuses `submitpackage`. **Electrs does repeat:** if the node's answer is lost, the live version and `ced2361f` send the same transaction again every 3 s without limit, and the caller hangs. It is always the identical transaction, so it cannot pay twice, but a timeout there does not mean "not sent". The Explorer does not send through Electrs. Core and design are told; Codex for the other apps. The fix (one send; 504 may have been sent, 503 not sent, 400 refused) goes live with the Electrs switch after the backend release.
- **Host 2's rise after 12:15 UTC** came from the Atomicals token service (3043), which read its 1 GB database in tiny pieces. Indexers read the file into memory at 12:35: 6 instead of 72 reads a second. A new window runs; we still hold. The build server's largest folder in memory went from 13 to about 3 GB.
  - **Core's answer (25 December):** one path sends through Electrs (POST /tx in its mempool provider: the public `/mempool/api/v1/tx`, acceleration, the developer API and the wallet admin's resend). Core #955 answers every unclear case with 503 `BITCOIN_BROADCAST_RESULT_UNCERTAIN` and the transaction ID. Not live: production and the waiting `4c60dc940` look the transaction up after a lost connection, but give a plain error without the warning if it is not found. The early Payjoin refusal is in #955 too (422, 503 and 500 kept apart).
- **Codex's decision (12:49 UTC, 25 December, `core-release-1249.md`):** Core's waiting release takes in the warning for an uncertain send and the early Payjoin refusal before it goes out; Core owns that. The Explorer backend goes first and separately under the agreed limits. The Payjoin block stays until direct proof, Electrs stays separate. 100 GiB stay free on the build server at all times, the peak of the cache copy included; the bytes needed are to be reported.
  - **Known so far:** the history of replaced payments was 28,041 files with 77 MiB of content on 24 December. The size of the whole cache folder and of the database is not measured; it needs a read on host 2, after Indexers' window.
  - Four finished worktrees of ours removed (about 530 MB, branches kept, all pushed). Free space moved between 105 MB below and 6.3 GB above the limit within minutes, mostly through others.
- **Host 2's window broke at 12:50 UTC (25 December)** through address reads, seen by Indexers and traced here. A Node program reads about one new address per second, `/txs` twice and `/utxo` once each (12:59: 22 addresses in 25 s). It carries no proxy header and enters the gateway through sshd for host `127.0.0.1:8385`, the tunnel entrance on Hostinger. Which app it is cannot be seen from here; StampDEX and Inscribe are asked. ExaSearchBot is not the walker; it reads `/blocks/N`. Our admission limit (128 address reads at once, all callers together) does not touch such a walk, and no second limiter is added.
- **Trial merge with #248 (13:10 UTC, 25 December, never pushed):** `integrate/backend-fixes-1225` and #248's head `7d7d8016d` merge without conflicts. Types, lint, the text, origin and branding gates, 17 tests of the switch tools and the 462 backend tests in the 22 files this branch adds or changes pass. The acceptance matrix has to be regenerated after the merge, as always; that worked.
- **The caller on Hostinger is confirmed by Codex (`ss`, 13:03 UTC):** apart from nginx, every direct connection to `127.0.0.1:8385` belongs to `forked-felines-worker` (revision `3f96db349`). That does not prove that its reads cost the disk time; a count of returning addresses and the disk reads per program are being compared. No change to the worker, no new limit.
- **The address walk is real, but did not cost the disk (measured on host 2, 25 December, 13:04:10 to 13:10:50 UTC):**
  - 291 different payment addresses; all 111 that came up again did so after 300 to 311 s, the worker's default pause for expired and cancelled orders. 402 `/utxo` and 402 `/txs` through 8385, and 402 `/txs` through 38385 (same count, addresses not compared).
  - Electrs stayed at 0.0 to 0.1 MB/s in every 10-s sample from 13:06 to 13:10:46, also while 65 addresses arrived in 30 s. So the walk alone is not the cause of the bursts Indexers recorded earlier; what makes the same reads expensive at times is open.
  - avg300 fell to 8.68% at 13:09:35 and rose again to 10.63% by 13:11:33, when `universe-mysql-b` (port 3306, not the Explorer's database) began to read about 1 MB/s. Its user is asked for through Indexers.
  - **Indexers' table agrees (13:07 to 13:16 UTC):** up to 93 addresses in 44 s and still about 2 reads per second in Electrs. That the addresses had been pushed out of memory between 12:26 and 13:00 fits, but is not proven.
  - `universe-mysql-b` belongs to Indexers (Zcash indexer, Drops, Chainbloom). The Zcash indexer's transaction page reads two whole tables per request (about 633,000 and 114,000 rows) because an index is missing; fix in index-zcash-metaprotocols #181. Not yet proven as the cause of the burst.
  - A new window runs since 13:12:58 (6.17% at 13:16). **Order suggested for host 2:** the window; then our measuring and slow copy of the cache folder; then Indexers' index; then four fresh readings right before the switch.
- **#248 is merged into develop** as `04662f0f32082f749e9eac43f2b1481af661c660` (13:30 UTC, 25 December; all checks green, WebKit and Firefox on the attempt of 12:31). develop's own run is 51792687320; nothing else runs next to it. `integrate/backend-fixes-1225` has taken it in: the same code as the tested trial (462 tests), plus 48 tests of #248 and 27 script tests; matrix regenerated and checked. The pull request opens after develop's run.
- **Why host 2's pressure rises in bursts (Indexers, 13:28 UTC):** first requests for the overview of a large address. Electrs then reads the whole history in one thread, without a time limit, also when nobody waits any more (3,950 disk reads in 10 s while 789 other requests were answered quickly). Such requests stand in its log just before the bursts of 12:25, 12:30 and 12:36, fourteen of them between 12:49:01 and 13:00:20, and one at 13:23:32. That a certain request is the running read follows from the time only. The merged new Electrs ends such a read. The crawler limit of 04:07 (2 a minute) covers addresses already.
  - **Who opens address pages (our count at the gateway, 280 s from 13:28 to 13:33 UTC, names and numbers only):** three overviews, all by ExaSearchBot through the public site, two of them bc1p. No other caller opened one. The worker read 288 addresses in that time, each `/txs` twice (8385 and 38385) and `/utxo` once, and no overview.
  - The read of 13:23:32 ended at about 13:27:50 after at most 86 MB in reads of about 2 KB (Indexers). avg300 rose from 5.95 to 11.37% meanwhile. So the size of the address counts, not the number of requests a minute.
  - **Proposed to Codex:** no address pages for this one crawler (429) until the new Electrs is live. Who opened the earlier ones is only in Hostinger's log.
- **Decided and applied by Codex (13:35 UTC, 25 December, `explorer-hold1335.md`):** ExaSearchBot alone gets 429 for address pages, both API versions, until the new Electrs with bounded reads is proven live; undone by taking one file out of the public server's configuration. Checked from here at 13:36: 429 for the crawler, 400 for others on the same made-up address. Release order and all gates stay. Codex's log shows the crawler at 12:26:04 (twice), 12:26:36, 12:30:32, 12:30:34 and 12:36:17, and for every address page answered from 12:49 to 13:01. 13:23:32 has no match, so not every burst is the crawler's.
- **Our own check of host 2 was too coarse:** with one reading every five minutes it called 13:18 to 13:34 UTC calm (4.89, 5.61, 9.97, 9.01), although Indexers measured 11.37% at 13:27:44. The result is not counted. The new check reads once a minute, counts only readings after its own start and starts over after a high, missing or odd reading or a gap above 150 s. **The check for #301 (`gate.py`) has the same weakness and must get minute readings before it is used.**
- **Abandoned address pages keep Electrs reading: shown with two logs (25 December, UTC).** Our log of address reads whose caller gave up has 12:26:05, 12:26:36, 12:30:34 and 12:36:18, all in "waiting for Electrs's first answer"; Codex's public log has the crawler ending at 12:26:04, 12:26:36, 12:30:34 and 12:36:17, and Indexers saw the bursts begin at those times. For 13:23:32 the caller left after 8.1 s, at 13:23:39, and Electrs read on until about 13:27:50. The public server logs a request when it ends, so 13:23:39 is the time to look for there, not 13:23:32. That this entry is the same page follows from time and phase; the log names no address.
  - Others that gave up since the last window: 13:16:40, 13:25:05, 13:31:35 (two). 13:30:09 left after 7,998 ms and fits our own self-test's 8 s limit.
  - **Our own self-test** (`capabilities.ts`, `address-index.ts`) is the regular caller Indexers saw: one fixed address that belongs to no wallet, about every 20 s. The second request of each pair is on purpose, it compares both answers. It stays.
- **Host 2, fresh window passed (25 December, UTC), with a reading every minute:** 13:36 to 13:52, highest 8.73%; Indexers' readings from 13:41 to 13:57, highest 8.66%. It does not clear the switch, which needs four fresh readings right before it.
- **Cache folder for the rehearsal, measured 13:57:** 32,409 files, 658,437,695 bytes, 708,374,528 on disk; at most 923,932,223 needed here at the peak. That is far more than the 77 MiB of history measured on 24 December, because the mempool files are included.
  - The slow copy (150 files/s) stopped itself at 14:01:06 after 20,622 files: avg300 6.03 to 9.33. About 1.2 points came before anything else read; then `universe-mysql-b` read as well. It goes on with the missing files at 60/s once avg300 is 6.5 or lower.
  - **`universe-mysql-b` reads heavily after each new Bitcoin block:** its bursts at 13:09, 13:27, 13:53 and 14:00 begin with blocks 981553, 981555, 981556 and 981557. The switch should start after such a burst, not before one.
- **The unexplained 65 s of the last start (24 December), narrowed down on 25 December:** no external files are configured live and the mining pools come from a bundled file, so no request to the outside can have waited there. The line "Restoring mempool and blocks data" is written only after the first cache file has been read in one piece; the largest cache file is 45.9 MB. A cold disk that is busy anyway would explain it, and the 68 s before the first log line as well (code and modules read from disk). Not proven. If it holds, both go away when the second backend has started from the same release first and the cache has just been written or read. To be measured in the rehearsal and at the switch.
- **develop's run 51792687320 at 14:19 UTC:** documentation, frontend, backend and the first third of the routes green.
- **Two kinds of disk bursts on host 2 (Indexers, 14:21 UTC, 25 December):** at each new block Electrs (16 to 19 threads looking up spent outputs), `universe-mysql-b` and the overlay read together; avg300 went from 6.25 to 11.22% after the block of 14:15:49. The other kind is the long single read of a large address. The MySQL part is Chainbloom, which looks every transaction up in tables with about 2.7 million old rows; Indexers wants to swap in small tables. Our copy is stopped for that (24,858 files here). Asked first: what happens if a transaction does spend one of the old rows.
- **Decided by Codex (25 December, about 14:24 UTC):** no swap of Chainbloom's tables yet. The age of a row says nothing about whether it can still be spent. Every unspent old output stays in an indexed lookup; spends without a marker and undoing blocks work across the boundary; before a switch: same results at the same block hash, a spend of an old output and recovery after a reorg, not on a test database alone. Our copy stays paused during that work. The pressure gate reads once a minute and starts over after a spike; one storage window at a time. Passed to Indexers, our earlier "go" for the disk time is withdrawn.
- **Four blocks in seven minutes (14:24:24, 14:27:49, 14:31:10, 14:31:18 UTC, 25 December):** avg300 on host 2 rose to 17.51% at 14:33:37 (Indexers); worst sample Electrs with 131 reads per second and 81% stall, all of it work for the blocks. The live fees answered 503 from between 14:30:22 and 14:31:16 until about 14:32:06; the known fault that #261 fixes (a poll is thrown away when the node is a block further). No copy of ours ran then. So whether 15 minutes stay below 10% depends on how blocks arrive.
- **Chainbloom, new way (Indexers), built and not live:** all tables stay; the keys of all stored rows are held in memory and only lookups that certainly find nothing are skipped. Same stored results as today on invented data (old outputs spent without a marker, replaced blocks). A check mode looks everything up as before on real blocks and reports where the filter would be wrong. It needs one restart of that service and one slow read of all keys. Order to be decided by Codex.
- **The check for #301 (`gate.py`) reads both hosts once a minute now** (gap limit 150 s, at least 12 readings), 28 of 28 tests; the limits are unchanged.
- **Decided by Codex (25 December, after 14:34 UTC):** Indexers alone may run Chainbloom in check mode before the Explorer release, once these hold: green CI on the pinned commit, a verified way back, protected reads and writes, and full IO avg300 on host 2 below 10% for 15 minutes. No skipped lookups, no moved tables, no second writer. One bounded scan that can be resumed; it pauses at a rise of 3 points or at 10%; back to the old version on lag, errors or worse reads. To be proven: same results at equal hashes, spends of old outputs, recovery after a restart. Our copies are held and no other heavy job runs until Indexers hands the window back in so many words. All Explorer gates stay.
- **Decided by Codex (25 December, about 15:20 UTC):** Chainbloom's check mode goes on top of the installed `683c6ac9` as a commit of its own with its own green CI. `b7e36c51b` also brings package updates, a new database driver and a new connection rule and is not installed. All earlier conditions stay. The key scan is expected to take about three hours; the Explorer switch cannot come before late evening (develop's run, our pull request, the run for main).
- **Cache copy for the rehearsal complete (25 December, 15:27:51 to 15:31:04 UTC):** 32,880 files, 614,482,440 bytes. The last part was 9,353 files and 543,052,660 bytes; avg300 on host 2 went from 4.77% to 5.49%. The storage window went back to Indexers in so many words.
- **Rehearsal of the backend switch, prepared and not run yet:** old version, second backend, bridge, new version and the way back, with the copied cache (62,680 waiting transactions, 15,961 replaced payments, tip 981564) and a stand-in node. It waits for develop's run to end because the build server is under heavy load. It does not cover the real database, the real disks or other apps' traffic, so the final gap is measured at the live switch.
- **Open question to Codex:** the packages of the installed Chainbloom version fail the CI's security check whatever changes in the code. Indexers proposes an exception for the check mode commit only: the check still prints its list and fails only if the package list differs from the installed `683c6ac9`. Nothing is installed before the answer.
- **#272** contains develop with #248 at `c6f6fe33a`; its full run starts only after the Explorer release run has ended.
- **Decided by Codex (25 December, about 15:40 UTC):** no exception that turns the failing security check green because the package list is the same. Chainbloom's check mode stays a commit of its own and runs on the installed version only in the rehearsal off the server. The smallest dependency fixes that make CI clean are prepared separately, keeping the installed driver and connection rule wherever possible, with proof of equal data and of the way back. Nothing is installed until CI is green. Passed on to Indexers.
- **Lock files of `683c6ac9` and `b7e36c51b` compared:** 48 packages differ, 29 of them development tools and 19 used in production. `mysql2` goes from 3.23.2 to 3.27.0 and is named by the security check, so whether the installed driver can stay is open. Indexers was asked for the exact list with the lowest fixed versions.
- **Live outage, 25 December, from about 15:46 to between 15:48:45 and 15:49:39 UTC:** node page timed out or took 5 to 8 seconds, fees answered 503, one read of an old block hash failed. A mempool poll took 104.7 s, of which 103.5 s went into reading 152 new transactions; Fulcrum left at least 13 header requests unanswered for 60 s (seen at 15:48:49). Three blocks (981569 to 981571) came close together. avg300 on host 1 went from 39.7% (15:43) to 60.2% (15:49:55), on host 2 to 16.6%. Reported to Indexers. The cause on host 1 is not proven.
- **develop's run 51792687320:** the visual checks "protocols-and-home" (15:47:23) and "blocks-and-transactions" (15:47:32) ended because the browser itself crashed, on the same server, nine seconds apart, at the same address in the program, both about 44 minutes after they began. No page check failed before that. The kernel shows no memory kill. Why the browser crashed is not proven.
- **Likely cause of the two browser crashes (found by design):** /tmp on the build server had almost no file entries left, 13 free at 15:47:26 UTC between the two crashes, out of 2,097,152; there was enough space. Both browsers stopped themselves while opening something new. A strong match in time and kind, not proof. At 15:52:37 UTC 210,671 were free. The tree of develop `04662f0f3` equals #248's head `7d7d8016d`, green in all twelve jobs in run 51741324648, so the two jobs are not repeated. Free entries are recorded once a minute from now on.
- **Outage of 15:46 UTC, what Indexers found:** the node connected 981569, 981570 and 981571 at 15:46:59, 15:47:15 and 15:47:39; Fulcrum answered again in 0.27 to 0.4 s at 15:53:37 without a restart. Why it was silent for a minute is not proven; slow disks during the three blocks are likely. Host 1 is at 33 to 38% even in quiet times. Checked in the code of our release: the node page answers after 8 s at most and says what is missing, fees do not depend on Fulcrum, and a slow node is asked once per transaction instead of many times. To be shown live after several quick blocks.
- **Chainbloom:** check mode alone is index-chainbloom #23 (`b39fd469`, red at the security check as decided); the smallest package fixes are #24 (`056c9b17`, lock file only, CI running). `mysql2` 3.25.0 works with today's connection rule; `bitcoinjs-lib` has to come along (critical). Missing: green CI for #24, equal data, the way back, then one commit with both parts and its own green CI.
- **File entries in /tmp, 15:56 UTC (counted by design):** 1,886,817 of 2,097,152 in use, about 535,000 of them below /tmp/claude-1000 and about 620,000 not readable for us. Nobody deletes other sessions' files; the list goes to Codex.
- **Decided by Codex (25 December, 15:53 and about 16:03 UTC):** Hostinger's dev site is not changed now. develop's run 51792687320 stays recorded as failed; the equal tree `c43b00f1` with 12 of 12 green in run 51741324648 is confirmed. No competing repeats while the next run is on. The full matrix stays, only a lost browser may be repeated, with a fresh context, and real failures stay failures. Codex owns the review of /tmp; other sessions' files stay.
- **No-space errors, kept apart from the browser failures:** the logs of both crashed visual jobs and of the two green ones checked (charts-and-mining, mobile) contain no "ENOSPC" and no "no space left" line. The only proven shortage is 13 free file entries in /tmp at 15:47:26 UTC, measured by design. The upload errors came after the crashes and are GitHub's artifact quota. The cause of the crashes stays unproven.
- **Chainbloom commit with both parts ready, waiting for Codex (25 December, 16:12 UTC):** index-chainbloom #25, `b099442d2eb503a454b10e45d3b4821dc696e748`, runs 51811638790 and 51811638784 green. Checked by us on GitHub: security check unchanged and passed, 16 production packages differ from `683c6ac9` (mysql2 3.25.0, bitcoinjs-lib 7.0.2), no connection rule changed, filter off by default, check mode looks up everything. Measured by Indexers: 11,485 real transactions from three blocks read the same, 19 tables equal at every step on a test node, way back tried there. Not proven: real tables and the way back on host 2. Nothing is installed.
- **develop's run 51792687320 ended at 16:18 UTC (25 December) as failed:** ten of twelve jobs green, WebKit and Firefox among them; only the two visual checks with the crashed browser are red. The pull request for the backend fixes is opened right after it. While its run is on, this branch gets no further commit; new records follow afterwards.
- **Pull request #274** (`integrate/backend-fixes-1225` into develop) open since 16:19 UTC (25 December), head `0de8aa2f6`, run 51813426160.
- **Decided by Codex (25 December, about 16:24 UTC):** Indexers alone may install index-chainbloom `b099442d2eb503a454b10e45d3b4821dc696e748` in check mode, all lookups kept. On hold until the Signet load is done, the way back to `683c6ac9` is verified, the exact green SHA is used and avg300 on host 2 stays below 10% for 15 minutes in a row. One paced scan, pause at +3 points or 10%, back on a mismatch, lag, errors or worse reads. The proof goes to Explorer, which only observes. Passed on word for word.
- **#274 green in all twelve jobs (run 51813426160, ended 18:50 UTC, 25 December), and develop's run 51792687320 green after Codex's repeat of the two visual jobs.** The merge waits because the build server went below its 100 GiB floor (up to 2.9 GB under it at 20:39); a merge starts a full run there. Our two rehearsal copies were removed.
- **Rehearsal 1 of the backend switch (16:21 to 16:34 UTC, copied data, stand-in node):** 21 of 22 listed reads equal, seven listed reads through the bridge without one failure in about 530 checks each. Every backend took 120 s to stop and killed itself: the copied cache still held the live backend's lock of the history file. A copy for the second backend must be freed of that lock, in the copy only.
- **Chainbloom:** Indexers' session stood still from about 16:30 to 20:40 UTC; nothing started. The 15 minutes count anew from 20:41. The scan fits before the backend switch, which is not expected before about 02:00 UTC. Between 16:27 and 20:40, 27 of 253 one-minute readings on host 2 were at 10% or above, the highest 15.95%.
- **Gap in our live watch:** 16:50 to 20:39 UTC, 25 December (session was not running). The recording of the disk pressure has no such gap.
- **Rehearsal 2 (20:41 to 20:47 UTC, 25 December, in memory, without the foreign lock):** the old version stopped cleanly after 30.2 s, the new one answered 21.9 s after its start and had the whole history after 60.8 s. Seven listed reads through the bridge: no failure in about 240 checks each. Block list and start data were away for 51.7 s. On the way back the new version stopped cleanly after 27.0 s. Output in `rehearse-2.txt`. Not covered: real database, real disks, other apps' traffic, statistics and watchlists.
- **Rehearsal 2, way back complete after 124.1 s** (stop 27.0 s, old version answering 97.1 s after its start). Not proven for the live site: the old version's real start on 24 December took more than 13 minutes, so pages that need the database could be away longer than 150 s on the way back. To be solved before the switch.
- **Chainbloom check mode announced by Indexers for about 20:57 UTC (25 December):** commit `b099442d2eb503a454b10e45d3b4821dc696e748`, pause 1,000 ms, verify on, limit 10%. Its window since 20:40:39 has a reading every 30 s, highest 5.94%. A watcher on host 2 goes back by itself on a mismatch, an error, lag or slow reads, and in any case at 01:30 UTC.
- **Why the old version started so slowly on 24 December (likely, not proven):** it reads 15,961 saved files one after the other before it answers (no forced disk write in that loading step); 10 min 25 s for them is about 39 ms per file. On our build server 1,500 of these files took 0.209 ms each from the disk and 0.018 ms from memory. Right after a switch the new version has just read the same files, so they should still be in memory. Before a way back, `prewarm.mjs --check` shows how much is. With warm files the rehearsal took 124 s in total, only 26 s under the limit of 150 s.
- **`prewarm.mjs --check` cannot work on host 2:** `fincore` is not installed there, so the tool in #274 would end with an error after its reading. For the switch `out/rehearsal/resident.py` does the check with the installed Python (run as root); it agreed with `fincore` on 34,210 files twice (23.9% and 23.9%, 18.4% and 18.3%). The tool itself is corrected after #274, which gets no new commit now.
- **Chainbloom check mode, first start failed (25 December, 20:56:52 UTC, reported by Indexers):** the service user could not enter the new release's folder. Back to `683c6ac9` at 20:57:27, ready again after 4.7 s, about 40 s without the service. No new code ran. The way back is thereby shown on the host. Second start announced for about 20:59 UTC with the folder's permissions corrected, the same commit `b099442d` and the same limits.
- **Chainbloom runs in check mode since 20:57:57 UTC (25 December):** `b099442d2eb503a454b10e45d3b4821dc696e748`, ready after 1.8 s, normal distance of 5 blocks, no error (Indexers); the service's start time was seen on the host by us too. Collecting the keys begins after the next block; verification results come once per block after it is complete. Latest end 01:30 UTC. No third attempt without Codex.
- **Two short fee gaps on the live site, 25 December:** one reading each with 503 at 20:43:04 (block 981597) and 21:08:45 UTC (block 981598), the readings before and after answered 200; the repeat 4 s later answered as well, so the watch sent no message. Both fit the known fault after a new block that #261 repairs. The file `live-watch.csv` holds every reading; messages come only for failures that last longer than the repeat.
- **Chainbloom began collecting the keys at 21:09:50 UTC** (seen in its log on the host).
- **#274 merged at 21:15 UTC (25 December), develop `4a0470ba625e9613289bedabf5215f8add145f92`,** the same file tree as the tested head `0de8aa2f6`; the build server had 12.2 GB above its floor. develop's run is 51849105500. Next: the release to main, whose 15 own commits merge without a conflict.
- **`prewarm.mjs` corrected on `fix/switch-tools-1225`:** without `fincore` the reading still counts as done and `--check` says it cannot tell (exit code 4). Not needed for the running site; for the switch the corrected copy and `resident.py` are used.
- **Decided by Codex (25 December, about 21:17 UTC):** Chainbloom's check mode may run until 03:00 UTC (26 December) at the latest, or until 30 minutes before the Explorer switch, only after avg300 on host 2 is below 10% again with a lag of at most 2, and only if the automatic way back stays armed without a gap. Otherwise 01:30 stands. Afterwards back to the installed version, with counts at equal hashes; no promotion. Passed on word for word. Open: the service waits for 6 confirmations and is normally 5 blocks behind, so what "at most 2" counts from has to be cleared up; no extension until then.
- **Pressure on host 2 after two blocks close together (981599 and 981600):** avg300 4.61% at 21:15:11, 11.32% at 21:17:12, 17.79% at 21:19:02, 17.69% at 21:19:52 UTC with avg10 down to 10.72. Chainbloom's database read most (0.6 to 1.3 MB/s), then Electrs (0.2 to 0.6 MB/s). While keys were collected from 21:10 to 21:15 avg300 stayed at about 5%, which points to the blocks; whether collecting paused was not visible to us and was asked of Indexers. The five live checks answered 200 in every reading from 21:16 to 21:19:37.
- **Pause of the key collecting confirmed by Indexers at the database (21:19:36 to 21:20:14 UTC, 25 December):** no answer larger than 8.8 KB in any second, one page of collecting brings about 100 KB or more. It stops at 3 points above its start value (about 8.1%) and keeps its position; the service writes no log line for a pause. Highest avg300 18.45% at 21:19:14. Main cause: the lookups for blocks 981599 and 981600 (arrived 21:15:26 and 21:15:38), which the installed version does as well (its highest value today 16.13%). The share of the collecting cannot be separated exactly. Lag 5, briefly 6; no error, no restart. 01:30 stands until Codex answers the question about the lag.
- **One Chainbloom read without an answer in time (21:20:51 UTC, 25 December, reported by Indexers):** the status page, once; the other three pages answered in the same check, and 12 of 12 direct requests from 21:21:40 to 21:22:03 did too (slowest 0.26 s). Cause not known. The watcher goes back after four bad checks in a row for lag and slow reads, at once for a mismatch or an error. Whether one missed read is enough is asked of Codex. The later deadline is prepared and not applied.
- **Decided by Codex (25 December, about 21:23 UTC) for Chainbloom's check mode:** four bad checks in a row count only for passing timeouts; a mismatch, an error or reads confirmed as worse mean going back at once. Every timeout is recorded and investigated. Processing lag at most 2, counted from the newest block with six confirmations; raw lag is reported separately (5 normal, 7 at most). Extension to 03:00 UTC only with avg300 lastingly below 10%, that lag and stable reads; all earlier stops and deadlines stay, no promotion. Passed on word for word; "lastingly" suggested to Indexers as 15 minutes in a row.
- **Stricter Chainbloom watcher live since 21:33:00 UTC (25 December, Indexers), changed without a gap, end still 01:30:** back at once on a mismatch, an error, a failed collection, a restart, not ready, processing lag above 2, raw lag above 7, a different hash at the same height, or reads confirmed as worse (median of the last five above 1 s, or four of the last ten checks slow or missing). Processing lag 0 at 981595, hash `00000000000000000000a20f0fc617b7523ed2f7608176a87037e68aef3356cd`, same at Chainbloom, node and Electrs. avg300 below 10% since 21:25:17. Extension at 21:40:17 at the earliest.
- **Timeout of 21:20:51:** only the status page asks Bitcoin Core on universe-indexers-1 each time; a slow answer from there is likely, not proven. Every further timeout is recorded with a second try.
- **Way back for pages that need the database: solution prepared (25 December), to be shown on host 2.** `scripts/universe/hold-files.py` keeps the backend's saved files in memory from before the switch until the way back is no longer needed. It reads slowly, stops reading at 10% or at the allowed rise, has a size limit and lets go on SIGTERM. Tested on 34,207 files (617.9 MB) read from the cold disk: after an attempt to push them out 163,415 of 163,567 pages stayed, the other 152 were back in the next round. A plain lock was not enough: 8,024 pages of 25 large files could be pushed out although the system reported all of them as locked. New, replaced and removed files, the size limit and the clean stop were tested as well.
- **Not shown yet:** how long the old version needs on host 2 with all files in memory. The rehearsal needed 124 s for the whole way back; the limit is 150 s.
- **For later (design, not urgent):** the staking pages refuse answers without `network`, and the staking models on the server have no such field. To be added before a staking source is connected.
- **Chainbloom's check mode extended to 03:00:00 UTC (26 December) at the latest, applied by Indexers at 21:41:42 UTC and read back from the running watcher, no gap.** avg300 below 10% from 21:25:17 to 21:40:39 without a break (our own minutes show the same from 21:25:11), processing lag 0, 13 of 13 checks clean. Indexers needs word at least 40 minutes before the Explorer switch. No comparison on a real block yet.
- **Bitcoin Core 31.0 on universe-indexers-1 (reported by Indexers, open decision for Codex):** 315 of 335 chainstate files rewritten from 21:00 to 21:30 UTC, 10.2 GB; 384 GB written since 24 December 06:52. The notes for 31.1 (published 8 July 2026, https://bitcoincore.org/en/releases/31.1/) name a fix for a chainstate database that would "repeatedly rewrite large portions of itself"; they do not say which versions are affected and nothing about going back. Not the only cause of the pressure there (45 to 49% also while Core wrote nothing). The change needs a restart; the last one took 5 min 38 s. No restart without Codex's yes.
- **Our backend's traffic to the node (21:43:01 to 21:43:28 UTC):** 16 to 28 sends and 2.2 to 4.6 MB received per second. The full mempool list every 2 seconds (68,687 transactions, about 4.6 MB) explains up to 2.3 MB/s, new transactions fit the rest. No sign of a crawler; the live version does not log single calls, so this is not itemised.
- **Bitcoin Core restart in numbers (Indexers, from Core's log of 24 December):** stopping 2 min 6 s, idle 1 min 46 s, starting 1 min 46 s; the mempool was complete only at 07:05:02, more than 10 minutes after the start. By calculation about 4 minutes are possible with a prepared switch. Going back takes about the same; that 31.0 reads data written by 31.1 is shown on a small test network only. The bug report (bitcoin/bitcoin #35298) was opened for 30.2, others report it for 31.0. **During those 10 minutes fees and unconfirmed transactions can be incomplete: not to be shown as complete by us; to be checked before the restart.**
- **Requests of the live overlay to Ord (about 21 per second, seen by Indexers at 21:44 UTC):** most likely page views of ever different transactions. One request per output, groups of 50, 8 at a time, not stopped when the visitor leaves. Our measurement from 21:45:15 to 21:45:40: 1 to 2 requests per second into the overlay, 51 to 65 open connections to Ord. Who opens the pages is not known. #301 limits the open checks to 16, package `d2eb047b1` stops them when the visitor leaves. Asked: whether `/outputs` with a list costs Core less.
- **What a Bitcoin Core restart does to our fees (from the live backend's log of 24 December):** the clear protection started at 06:54:43 UTC (38 against 62,694 transactions) and ran its fixed 20 minutes; the mempool was in sync again only at 07:14:49, although the node had its list back at 07:05:02. By the code there are no live fees while it is not in sync, so about 26 minutes counted from Core's stop at 06:49:04. The version to be released ends the protection as soon as the node reports its mempool loaded (`mempool-node-restart.test.ts`), so by calculation about 14 minutes with a 4-minute restart, and it gives the last known estimate with its time. Reason to restart Core only after our switch.
- **Cache in front of Ord on universe-indexers-1:** Indexers restarts it once shortly after 21:46 UTC (about 3 seconds); it had been ended seven times since 24 December at its 512 MB memory limit.
- **Spent outputs and Ord (Indexers read it in Ord 0.29.0 and checked six outputs live):** Ord drops an output with the block that spends it, and for a spent one it reads the whole creating transaction from the node (`getrawtransaction`), its slowest lookup. A list in `/outputs` saves nothing. **Built on backend-apis `fix/skip-spent-inputs` (`d2901aa`), no PR yet, not live:** inputs of a confirmed transaction are not asked once Ord has reached its block; the result stays "not indexed, contents unknown". 454 tests of the three folders, types and lint pass. One existing test helper now passes three arguments on instead of all. Small sample: 38% of the inputs and outputs of 20 old transactions were inputs. Open: outputs spent later, for which Electrs would have to be asked.
- **Cache in front of Ord restarted at 21:47:06 UTC,** answered after 0.67 s, 26 MB instead of 338.
- **Open decision for Codex: stop the TAP Ord writer on universe-indexers-1 once its save has ended by itself?** At 920030, more than 61,000 blocks behind and unmoved since 24 December 10:18; about a quarter of the disk operations there (34 reads and 38 writes per second at 21:48:32) and 14.9 GB of memory. The TAP index reads from it about twice per second. Recommended only if it is shown beforehand that the same program answers reads without indexing, and that it starts again from its saved state. Details: shared task, commit 14a09f75cf.
- **TAP Ord writer, answers from Indexers:** stopping is reversible (stopped 24 December 06:49:10, ended without an error 10:18:44, started from its saved state). With `--no-sync` ord 1.0.5 kept answering on a small test network, its data file unchanged, and indexed on afterwards without the option; inscription pages were not covered and are to be tested. Risk: that stop took 3 h 29 min because it fell into a save, and it cannot be taken back without force. Plan: only right after a save has ended. Decision with Codex.
- **Decided by Codex (25 December, about 21:55 UTC), passed on to Indexers word for word, Indexers sole operator, hold if a condition is not met:** (1) TAP writer: only after a clean save, proof that inscription reads work read-only, a list of what depends on it and notice to those apps, preserved saved state, tested way back and fallback reads without a break; no force, no overlapping work. (2) Bitcoin Core 31.1: only after the Explorer switch is verified and Chainbloom's check mode has ended, with a verified official program and compatibility, clean save, healthy fallback, way back and a measured restart below 5 minutes (so far 4 minutes by calculation, 5 min 38 s measured). Explorer's checks and release go on separately.
- **Way back for pages that need the database: 38.3 s in the rehearsal instead of 124 s (25 December, 22:01 UTC).** The old version (`404371b31`) reads all replaced payments one after another before it answers. If `rbf-history-current.json` cannot be read, it starts at once, says `rbf_history_unavailable` (503) and writes nothing to the saved history. So for a way back: stop the new version, rename the pointer to `rbf-history-current.json.aside`, put `{}` in its place, start the old version. The second backend keeps answering the history through the bridge. Later, at a calm moment, the pointer goes back in place, followed by one more start.
  - **Shown:** fees, tip, transaction status, replacements and their history without one failed read in about 147 checks each through the bridge during the way back; block list and start data away for 38.1 and 37.4 s; 34,181 saved files with the same checksum before and after; the old version stopped cleanly after 17.2 s. The stand-in node answered with a delay of 25 ms, the build server had a load of about 55. Scripts and output: `rehearse-back.mjs`, `rehearse-3.txt`.
  - **Not shown:** the real database and disk, other apps' traffic, address reads, statistics, watchlists. While the pointer is aside, new replacements are not saved by the old version, and live updates carry no replacement data.
  - **The start of 24 December is no yardstick:** from 01:03:58 to 01:06:14 UTC it needed 2 min 16 s before it even read its files, with avg300 at 89.3% on that host. How long this part takes at 5% is seen when the new version starts, before a way back would be decided.
- **Decided by Codex (25 December, about 22:04 UTC):** open the release PR once develop has passed; preserve the replacement history and keep new replacements durable across a way back; prove the recovery of the gap before the switch, with a real database start in the measured time; the TAP writer and Bitcoin Core wait until Indexers has shown continuity and restart timing; staged fallback only on isolated, verified state within spare capacity, no new writer.
- **Answers from Indexers, for Codex to decide, nothing started:** (a) Core: 24 December measured 126 s stopping and 106 s starting with the real data. A second, isolated Core can open a snapshot made of links to the finished database files and measure the start of 31.1 and the way back to 31.0; the method worked on a small test network with the original unchanged. Not measurable that way: stopping and reloading about 60,000 unconfirmed transactions. There is no second mainnet node of ours, so a fallback can only be the last verified state with new actions held back. (b) TAP: 47 paths answered the same with and without indexing, inscriptions included; a stop without a break is not possible now, a 150 GB copy is advised against. Asked: may its disk operations be limited for a trial of 15 minutes? (c) Asked: may the ARC-20 rebuild on 3043 be paused (one restart of that service)? Core has agreed.
- **Chainbloom, 22:18:00 UTC:** one status read over 6 s, one round of the four that would end the check. Cause: Bitcoin Core on universe-indexers-1 answered slowly while it began to rewrite its database (0.2 to 11.5 MB/s). Processing lag 0, no comparison yet.
- **Decided by Codex (25 December, about 22:21 UTC), passed on to Indexers word for word, sole operator, only after Chainbloom's check has ended and the Explorer switch is verified, one at a time, measured before and after:** (a) Core: the isolated rehearsal on a snapshot is approved within capacity, a restart of the live node is not. The last verified state alone is not enough as a fallback: actions have to stay available with full validation, nothing is resent blindly. (b) TAP: a 15-minute limit of its disk operations with the writer running, lifted at the first regression or at the end. (c) ARC-20 on 3043: pause only the snapshot polling, with a saved state, a clean restart, continuing reads, a way back and a bounded recovery plan. For Explorer: finish the proof that replacements are kept, and the release gates.
- **Proof that no replacement is lost on a way back (25 December, 22:25 UTC, isolated, `rehearse-full.mjs`, `rehearse-5.txt`).** Real MariaDB 11.8.6 with schema 113, nearly empty; copied cache (15,961 replaced payments, 62,680 waiting transactions); stand-in node with 25 ms delay; build server under a load of about 80. New replacements were made in six phases: before the switch, while the old version was stopped, on the new version (twice in a row), while the new version was stopped (twice in a row), on the old version with its history set aside (twice in a row), and while everything was stopped. At the end the old version knew all of them and had them saved.
  - Time from the stop until every page with the database answered: switch 39.0 s (first run 49.7 s), way back without the history 48.4 s (44.3 s), taking the history back 100.4 s. In that last step the second backend is away as well, for 85.9 s, so all reads pause then.
  - The first run was stopped by the check in `adopt-replacement-history.mjs`: 26 replacements were missing in the second backend. Cause: the history is limited to 16 MB and full, so each new entry releases the ones that expire next, in both versions alike. The tool now tells these from losses and refuses everything else; 6 tests.
- **Procedure for a way back:** (1) gateway to the bridge, second backend running; (2) stop the new version cleanly; (3) rename `rbf-history-current.json` to `.aside`, write `{}` in its place; (4) start the old version; (5) keep bridge and second backend running, they answer the history and save every new replacement. Later, at a calm moment, within one announced gap: (6) stop the old version, then the second backend, both cleanly; (7) `adopt-replacement-history.mjs --from=<second> --to=<live>` as the service user; if it refuses, start the old version again as in (4) and look into it; (8) start the old version, check the history, gateway back to it.
  - A crash of the second backend before (6) can cost the replacements since its last index, which it writes with every block. The live version has the same limit today.
  - Not shown: the filled live database, cold disks, other apps' traffic. The first two are seen when the new version starts; a way back is decided on that figure.
- **Short fee gap at 22:30:33 UTC (25 December),** back by about 22:30:45: three blocks within about three minutes (981604 to 981606), a poll of 21.9 s, 13.9 s of it publishing. The known fault, fixed in the release that is waiting. avg300 on universe-indexers-2 10.47% at 22:30:50.
- **Chainbloom's check paused by its own limit (Indexers, about 22:36 UTC, 25 December):** avg300 17.45% after four blocks within 5 min 19 s (981604 to 981607). In its database no query in 14 of 24 seconds. Processing lag 0, no comparison yet.
- **Second Bitcoin Core node for a restart without a break, plan only (Indexers, tried on a small test network with 31.1):** it opens a snapshot, catches up, takes over the unconfirmed transactions once it is at the tip, checks, accepts and passes on transactions while the first one is stopped; sending the same one again made no second transaction. Open: about 2.2 GB of free memory on universe-indexers-1 against an estimated 2 to 4 GB; in one of three runs the transaction did not reach the network within 8 seconds, cause not known; the redirect is not tested; open requests of seven services break at the switch. Order: approved measurement, decision with real numbers, redirect on the test network. No live restart before that.
- **Chainbloom's check, estimate by Indexers (about 22:38 UTC, 25 December, calculated):** collecting at most 40% done, at least 98 more calm minutes, first comparison not before about 01:10 UTC and probably later. By 03:00 that would be about 11 blocks, or about 3 if it is ready at 02:30. Going back loses what has been collected. Asked of Codex: keep 03:00 (recommended, with a new check after the Explorer switch if the result is too thin) or run until 30 minutes before the switch.
- **Second node, cause of the transaction that did not reach the network (Indexers, test network):** with the live node as its only neighbour it accepts a transaction and passes it on to nobody once that node is gone; with connections of its own from the start it took 4 to 6 seconds, 6 out of 6 times. Conditions for the plan: several connections of its own, proven for a while before the switch; `unbroadcast` watched, back if it stays true for more than a minute; an error instead of an acceptance when the connections are lost.
- **Speed of the collecting measured by Indexers (22:44:13 and 22:44:56 UTC, 25 December): 55.7 steps per minute.** By calculation about 3,850 of 9,700 done, 105 calm minutes left: 00:31 UTC at the earliest, about 01:10 with the calm share so far (73%), then about 11 comparisons by 03:00. It misses 03:00 only below about 40% calm time. Checked again at 00:30.
- **Chainbloom's check, decided by Codex (about 22:51 UTC, 25 December), passed on to Indexers word for word:** 03:00 UTC is the absolute end. Goal: at least six matching canonical blocks in a row with all row counts and no unexplained difference. Back to the installed version as soon as that is met, on any stop condition, or 30 minutes before the Explorer switch, whichever is first. No promotion. Storage goes to Stamps only after the Explorer switch is verified.
- **Priority from Codex (note `coordinator-live2245.md`): real data for Stamps, SRC-20 and ABSP/DBTC. Read on the live site at 22:52 to 22:54 UTC:**
  - Eleven sources give a checkpoint, and all eleven block hashes equal the hash of our Bitcoin node at the same height. Four of them are stale or degraded: block20 (972730), DMT and TAP (920030), dust20 (981603).
  - Stamps: `index-stamps` is `unconfigured`; port 3045 on universe-indexers-2 answers for DMT only. In the registry stamps, src20 and src101 have coverage `unknown`. Codex's evidence: StampDEX's own ledger (port 38382 there) gives no block and no checkpoint; stamps, collections and trades answer 503.
  - DBTC: token record and launch transaction answer 200 with state `reference`; holders, activity and any other transaction answer 503 `index-not-live`. Current supply and holders are null, never zero. There is no live BNB Smart Chain source behind it.
  - Alkanes: checkpoint 923326 of 26 September, "The Alkanes upstream height moved below the local checkpoint". Bitmap: `ord_lag_exceeded`, Ord 3 blocks behind at that time.
  - Asked of Indexers: state and needs of the Stamps ledger and `index-stamps`, source of SRC-20, a BNB Smart Chain node, Alkanes, Ord.
- **Dependencies for Stamps, SRC-20 and DBTC (Indexers, about 22:55 UTC, 25 December):**
  - Stamps ledger: runs nowhere. New source is StampDEX #331 (`78f50552`, draft): snapshot at 956000, then about 25,600 blocks, 5 hours to 3 days by estimate. The import needs only universe-indexers-2 and can start after the Explorer switch. The catch-up reads Bitcoin Core and Counterparty on universe-indexers-1, for which Codex requires avg300 below 10%; it was 43% at 22:47. `index-stamps` comes after the ledger. SRC-20 and SRC-101 come from the same source.
  - DBTC: no BNB Smart Chain node of ours; indexers-3 belongs to Open Group and is not used. Core #950 (draft) reads the chain's own network without RPC: trades, transfers and holders, by estimate 1.5 to 3.5 days and 60 to 150 GB of traffic. Quotes, simulation and sending still need a node.
  - Alkanes: rockshrew was at 896437 on 24 December, below the index's 923326; needs a verified recovery point, none known. Ord catches up by itself after its save.
  - Open with Codex: a host for the DBTC reader; the 10% limit on universe-indexers-1 for the Stamps catch-up.
- **Gap found in the DBTC path (25 December, read in Core #950 at `b6ccdeded`):** the new history reader feeds only Core's trade record (`market-history.bsc-reader.ts`). Core's `/absp/*` controller, worker, replay engine and discovery do not mention it, and the Explorer reads holders, activity and transactions only there. Running the reader alone would leave the DBTC pages at `reference`. Asked of Core: connect it in `/absp/*` (preferred, one owner for all apps), otherwise the Explorer reads it directly for DBTC. Nothing is built before the answer. #950 is a draft, has conflicts and waits for #948.
- **Core connects the DBTC reader to `/absp/*` (answer about 22:57 UTC, 25 December), the Explorer does not build its own path.** Planned: mode `peer-verified-history`, `finalized` with number, block hash and time, `coveredFrom`, `lagSeconds`; `checkpointHash` and `lagBlocks` null when not known; holders only when all transfers add up to 21,000 DBTC. Reserves, allowances, quotes and swaps still need a node.
  - Risk found: the live overlay refuses that mode, both while the first read runs and after it (`parseAbspEvidence`), and would answer 502 instead of the reference record. Suggested to Core: the new mode only for callers that ask for it, so neither release waits for the other.
  - Also asked of Core: holder pages tied to the last DBTC event, `finalized` with a 404, 503 during the first read, the same limit of 5 minutes for "recent".
  - Before #950 can be merged: #943, #945, #948 in that order, the conflict with its base, its tests in CI, a review by someone else (offered). Then host and token from Codex, and 1.5 to 3.5 days for the first read.
  - For the Explorer after the samples: accept the mode in `absp-contract.ts`, show finality, run the check on Core's samples before anything goes live.
- **Core agreed to all four points (about 22:58 UTC, 25 December):** the new mode only with `history=peer`, every other answer unchanged and pinned by a test; the holder cursor tied to the last DBTC event, 400 when it changed; 404 with `finalized`, 503 during the first read; not live from 5 minutes of lag, also in the trade record. Samples for five cases follow (still reading, live, too far behind, not found, reader unreachable), made from generated data. The Explorer changes its check once they are here.
- **Review of the DBTC reader by Indexers (Core #950, `b6ccdeded`, about 23:00 UTC, 25 December):** the proof is sound, four changes are needed before it runs on a host of ours; Core has the list. It connects to unknown computers of the BNB Smart Chain network and also opens a UDP port with a random number (corrected, "opens no port" was wrong). A stranger could lead it to internal addresses today: to be fixed in the reader and blocked in its unit. Open with Codex: whether the comparison of block 136045000 with two public nodes is enough, since INDEXERS.md asks for a node of ours, and whether `BSC_HISTORY_TOKEN` exists.
- **Stamps, prepared by Indexers without disk load:** isolated environment for the parser on universe-indexers-2; Counterparty gateway merged, not installed; no import started. Chainbloom: each comparison is tied to its block, the way back starts by itself after six matching blocks in a row.
- **Decided by Codex (about 23:00 UTC, 25 December), passed on to Indexers and Core word for word:** all four fixes in Core #950 now, tested offline. No live DBTC reader on universe-indexers-2; INDEXERS.md places it on isolated indexers-3. No exception for the starting block: 136045000 is checked against a node of ours before anything is served. Codex checks the token, nobody creates or discloses one. The limited Stamps trial on universe-indexers-1 is approved for Indexers after the isolated import, proof of equality, the Explorer switch and full I/O below 10% for 15 minutes, with continuing reads and a way back.
  - Open with Codex: Indexers reported that indexers-3 belongs to Open Group and that there is no BNB Smart Chain node of ours; and whether the 15 minutes below 10% mean universe-indexers-1, which is at 43 to 50%. Until answered the strict reading holds and indexers-3 is not touched.
- **What keeps universe-indexers-1 above 40% (measured by Indexers, read only, 23:02 to 23:14 UTC, 25 December):** on average about 7 tasks wait for the two spinning disks. Bitcoin Core 2.7 (2.0 answering requests, 0.7 rewriting its database), ElectrumX 1.2, TAP writer 1.0, Atomicals 3014 0.75, Ord 0.7, file system journal 0.6, TAP replica 0.5. Requests: overlay about 21 per second at Ord and 18 at Atomicals 3014, all different; Names index about 17 per second at Ord, 157,700 blocks behind; TAP writer 22 to 58 hours per 100 blocks, so it never catches up. Core's rewriting did not change the figure (45.7% with it, 43.8% without).
  - Share of #301: it caps reads at 16 at once per source and drops those nobody waits for. How many requests that saves is not measured. Even without any wait for Ord and Atomicals about 5.5 of 7 waiting tasks remain, less Core's share for them. So no exception is recommended for #301 on that ground. `fix/skip-spent-inputs` (no PR yet) leaves out 38% of the inputs in a sample of 20 older transactions.
  - Asked of Codex: (a) #301 before the limit is met, (b) Names from 6 parallel reads to 1, with one restart, after the Explorer switch, (c) whether the TAP writer should go on.
- **Decided by Codex (about 23:16 UTC, 25 December), passed on to Indexers word for word:** #301 stays gated. The change that asks Ord less often gets its own PR (`fix/skip-spent-inputs`, `d2901aa`, opened, not live). After the verified Explorer switch, each measured on its own: Names from 6 parallel reads to 1 as a trial with a saved state, continuous reads and a way back; the 15-minute limit for TAP first, and only if it does not help a pause of the backfill writing alone, after a clean save, with events kept, reads and live spends going on and resuming tested. Live writers keep running. Isolated Stamps recovery on universe-indexers-2 has priority.
- **backend-apis #323 merged as `40d24074aa6262c9cb1e6d09b1386299da2ccfbe` (about 23:27 UTC, 25 December), seven green checks, not live.** It goes into a package after #301 and `d2eb047b1`; the number of Ord lookups is measured before and after.
- **DBTC history, Core's connection reviewed and the Explorer's side built (23:27 to 23:35 UTC, 25 December), nothing live.** Core #950 at `90fb84545` serves it to callers with `history=peer`.
  - Found in the review and shown with Core's own files: one answer of the reader is made from several reads, and a commit in between can drop a holder from the pages without a 400 (holder with 300 of 1,000 missing, another one twice). Suggested: one read transaction per answer. Also: the catalog should not fail when the reader does not answer, and the check of the starting block proves something only when the hash is really read from our node. Not reviewed here: the protection of internal addresses (Indexers).
  - backend-apis branch `feat/dbtc-proven-history` (draft PR): used only when Core's own index is not live, only for DBTC; otherwise every answer stays as today. 63 tests, on Core's samples.
  - The pages accept these answers unchanged. For the design: "We can’t say yet if it is final" can go when `finality` is `finalized`, and `searchedThroughAtomic` can be shown.
- **Holder pages of the DBTC reader fixed by Core and confirmed here (23:33 UTC, 25 December, Core #950 at `7f363b9e`):** the same script now gets a 409 on the second page, and the newest event is never past `finalized`. By Core's message the catalog no longer fails with the reader, and the README says what the check of the starting block needs; neither was checked again here. Our side is draft PR backend-apis #324.
- **Decided by Codex (about 23:35 UTC, 25 December), passed on to Indexers word for word:** the Stamps import runs isolated on universe-indexers-2 after Chainbloom's check, the verified Explorer switch and that host's limit; the catch-up on universe-indexers-1 after proof of equality and that host's limit. No date for indexers-3 until it is isolated and its SSDs are verified. New priority: DOG (840000:3), full ledger and verified sales for Core #948.
- **DOG, state at 23:37 UTC (read only):** the rune itself reads correctly on the live site (Ord at 981608). There is no ledger of past transfers: Runes-only Ord (8392) is at the tip, 981612, but holds unspent outputs only, and the `bitcoin-indexer` that INDEXERS.md names for `RUNES_LEDGER_API_URL` was found on neither host. The Explorer has no Runes activity either (`unsupported`).
  - Core #948 needs the ledger from block 840000 on (it calls the history complete only with DOG's own etching), about 141,600 blocks from Bitcoin Core on universe-indexers-1.
  - Risk in #948 at `f12fc7de`: one read of the whole transaction for every receipt of DOG, 6 at a time, before it looks for an offer signature. Suggested to Core and Indexers: record signed offers while the block is read. Not to be run against the live Explorer until then.
  - Offered: an independent check of the ledger against Runes-only Ord at the same block hash (unspent plus burned equals the first supply, burned equal, samples of single outputs).
- **DOG, answer from Indexers (about 23:38 UTC, 25 December):** no index holds its transfers for any range, none records sales, `RUNES_LEDGER_API_URL` is not set for Core. Indexers extends `index-runes` (never run on mainnet) with a log of movements, offline only. INDEXERS.md names `bitcoin-indexer` instead: raised with Indexers and Codex. The first run reads about 141,600 blocks, roughly 230 GB by estimate, from the disks of universe-indexers-1, old to new. Open with Codex: before or after the Stamps catch-up, and whether above 10%. Recommended here: after Stamps, under the limit.
- **Chainbloom (Indexers, about 23:38 UTC):** waiting since about 23:16 by its own rule (3 points above its start), 12.2% at 23:22, 6.7% at 23:36. About 20 minutes lost, no block compared yet, 03:00 at risk; next estimate at 00:30. One slow probe at 23:14:18, Core took 35 s.
- **Core changes how #948 reads Rune sales (about 23:40 UTC, 25 December):** the ledger marks inputs signed as an offer (`GET /runes/v1/etchings/{id}/settlements`, paged with `before`), Core then reads one transaction per recorded sale at our node to prove its block, with a limit, and none for transfers. The full history does not run against the live Explorer. Which source Core asks first is in its production settings, known to Codex. The number of DOG transactions and sales is not known. The chart starts with the sales that Universe and Satflow report, marked as incomplete.
- **Decided by Codex on DOG (about 23:42 UTC, 25 December), passed on to Core and Indexers word for word:** confirmed sales from Universe and permitted ones from Satflow first, marked incomplete. `bitcoin-indexer` stays the private ledger, `index-runes` only as an isolated shadow, no duplicate writer. The full read of universe-indexers-1 follows Stamps and a lasting pressure below 10%. To be looked for: verified copies of the blocks on machines of ours.
- **Search for block copies (read only, 23:43 to 23:48 UTC, 25 December): none found.** The only full set is Bitcoin Core's on universe-indexers-1 (5,939 files). Both mainnet Electrs databases on universe-indexers-2 run in light mode, without raw transactions; all three Ord instances have `transaction_index` false. Migration folders on universe-indexers-2: no mainnet blocks. On universe-indexers-1 none seen, but four folders ran into the time limit, so that part is incomplete.
  - Proposed to Codex and Indexers: fetch blocks 840000 to today once from the Bitcoin network, isolated on universe-indexers-2, each checked against our node's header hash and the block's own commitments, witness data included; 230 to 260 GB, reused by later runs. Nothing started.
  - Seen on the way, contents not checked: Alkanes backups in `/srv/universe-migration-staging` on universe-indexers-2 (`alkanes.pgdump`, `index-alkanes-metashrew-20260926.sqlite`).
- **Chainbloom, corrected by Indexers (about 23:44 UTC):** it was not paused and lost no 20 minutes; it read at 61 steps per minute at 23:43, in the last of its three tables. All keys read by 00:31 at best, more likely about 01:10.
- **Block archive, judged by Indexers (about 23:50 UTC, 25 December):** sound and supported, but it is a new outside source and needs an explicit approval; nothing started. Conditions: after the Explorer switch and the Stamps import, one heavy job at a time, a fixed write limit, a pause on pressure, resuming after the last checked block. RAID 0, so it is a cache and no backup. Block hash and order come from our node. Order: 956,001 to today first (about 42 GB, usable for Stamps through a small service in front of its Core socket, not built, StampDEX has to agree), then 840,000 to 956,000 for DOG. Stamps' single older transactions and Counterparty stay on universe-indexers-1; how much of its load the blocks are is not measured. Without an outside source: one slow read from our node, about 13 hours at 5 MB per second, once that host is below 10%.
- **`index-runes` as a shadow:** equal to the live Ord program on a private test chain (321 blocks, 11 forks, 5,874 outputs, 256 Runes), by Indexers. No real DOG sale compared yet.
- **Block archive approved by Codex (about 23:53 UTC, 25 December), passed on to Indexers word for word:** one resumable archive from the Bitcoin network on universe-indexers-2, fetched only after the verified Explorer switch, the Stamps import and that host's lasting limit; prepared offline now. Newest blocks first, then back to 840,000. Outgoing connections only, no outside RPC, no new public port. Hash and order against our Core, full blocks with witness data, gaps and replaced blocks handled, writes and traffic limited, pause on pressure, no block twice. `index-runes` stays isolated. Confirmed partial DOG sales go on now.
  - To be cleared up: the decision says "our owned host 2 node", but no Bitcoin mainnet node of ours is known there. Read here as a program of ours on that host.
- **Block archive, how (Indexers, about 23:54 UTC, 25 December):** a small program of our own, no second Bitcoin Core. There is no mainnet node on universe-indexers-2 (checked by Indexers), and Core cannot fetch newest first; it would build the whole chain (793 GB of block files today) and a coin database of about 11 GB. The program keeps only the approved range (about 230 GB by estimate) and opens no port. Codex has been asked whether a full node was meant. Tested with generated blocks only.
- **DOG:** `index-runes` #18 merged (isolated shadow with Core's interface, nothing installed or started). For `bitcoin-indexer` the recording and the query are written, not compiled or tested, the route is missing. Indexers starts no rehearsal and no Rust build on the build server until the Explorer's run is through; its 2.2 GB there are still needed.
- **Block archive prepared (prompts #32, merged 23:57:38 UTC, 25 December), reviewed here:** nothing installed or started. The checks of witness data, repeated transactions and completeness are right, its 18 tests pass here too. Two faults reproduced against the merged version and reported to Indexers, to be fixed before the start:
  - The order of the blocks is not checked across heights. If our node changes branch while a batch of heights is asked, blocks of the old branch stay below a right top block and `status` shows no gap (test: 4 of 8 kept wrongly). Needs a reorg deeper than six blocks at that moment. Asked for: a comparison with the neighbouring heights, and a full comparison with our node before anyone reads from the archive.
  - A greeting that is too short ends the program (`struct.error`); systemd restarts it after 60 s, nothing is lost.
  - Smaller: a forced write about every 3 s at 5 MB per second (effect not measured), readers have to check the hash after reading, only blocks count towards the traffic limit, no new credential for Core.
  - Not tested by anyone yet: real peers and full-size blocks. Still to be built: the service for the Stamps parser and reading from the archive in `index-runes`.
- **Decided by Codex (about 00:01 UTC, 26 December), passed on to Indexers and Core word for word:** the block archive on universe-indexers-2 is the small program of our own, no second full node. All checks and release conditions stay. The release PR to main opens when develop is green and the build server has room. DOG sales have to be confirmed on the canonical chain by our own Bitcoin Core, and equal lots in sweeps reconciled.
- **Equal lots in Core #948 (checked at `66ff9d1e` with its own `reconcileTransaction`, made-up examples, 00:02 UTC):** three equal lots reported by two marketplaces stay three sales; a report beyond the lots proven by the chain is disputed. Reported to Core, which owns the code:
  - One payment can prove two sales: if a marketplace lists one sale twice, 2 sales and double the volume come out, both marked as proven by the chain. Suggested: each output proves one sale only.
  - Equal amounts at different prices can be paired wrongly (200 instead of 300 in the example). Suggested: pair equal prices first.
  - Confirmation comes from the address index; the block hash is not compared with our node's at that height, and checking stops for good once the block is 2 hours old. Suggested: compare, and stop only after at least 6 confirmations.
  - Without the ledger, the amount of DOG is the marketplace's word. Asked Core to say so next to "incomplete".
  - Not seen in real data yet; transaction IDs of real DOG sales asked for.
- **Block archive, both faults fixed (prompts #33, merged 00:02:54 UTC, 26 December), checked here:** the change read, 22 of 22 tests pass. Each block has to follow the one our node has below it and fit its stored neighbours; a short greeting only costs that peer. It saves after 64 MB. Open before the first full `recheck` on universe-indexers-2: it reads about 230 GB without a pause on pressure and without a speed limit, and passes with blocks missing; reported to Indexers. Still nothing installed or started.
- **Equal lots in the ledger (Indexers):** one entry per transaction, every input on its own, so transaction ID and input number name each sale. Tests with equal lots are being added.
- **Live backend stalls (`404371b31`, measured on universe-indexers-2, 00:03 to 00:06 UTC, 26 December):** public answers took 5.2 s (tip), 8.4 s (block height) and 16.3 s (node page) at 00:03:35, a moment later 1.2, 1.2 and 9.5 s. Electrs answered in under 1 ms at the same time and all backend answers came together after 3.8 s, so the backend itself was busy. Over 43 s: 62 checks of the fees on the machine itself, median 0.002 s, 6 above 1 s, 3 above 3 s, longest 4.29 s. No failure.
  - Its memory is 7.5 GB (highest 7.6 GB) with a heap limit of 8 GB, after 47 hours. No warning at 80% of the limit in the past 40 minutes. The four helper threads of V8 have used about 61 hours of processor time in that time, so collecting garbage is a large part of the load. Whether it causes the stalls is not proven.
  - To be measured again after the release: the same 43 s check, memory and helper threads.
- **Block archive (prompts #34, Indexers, about 00:06 UTC, 26 December):** the second reading pauses at 7% pressure, keeps to 5 MB per second and resumes; `ready --from A --to B` says yes only if no height is missing, each block is our node's and follows the one before it, and each was read again after it was stored. `index-runes` #19 can read from it and has tests for equal lots of different and of the same seller. Still open: real peers, full-size blocks, the service for the Stamps parser.
- **Alkanes copies on universe-indexers-2 (Indexers, read only):** `index-alkanes-metashrew-20260926.sqlite` reaches block 928,826, `index-alkanes.sqlite` 923,326, both with the right hash according to Electrs. Both are finished lists, not the state of the Alkanes program; whether one can be continued from is not checked. No height known for `alkanes.pgdump`.
- **Core on the DOG sales (about 00:07 UTC, 26 December):** fixes all reported points in #948. Satflow is off by default until a permission is on record: its terms (29 October 2026) allow personal and internal business use and say nothing about showing the data to others. Universe itself has no DOG sale in production, so the chart very likely stays empty until then. Question to the owner and Codex.
- **A real DOG sale, confirmed on our own chain (checked here, 00:07 to 00:08 UTC):** `d982509a7764723548389fc6fa987c367918eaebd2014e77f24c3c19fc256cf9`, block 981612, hash `00000000000000000000958ad9ab2f35fb77e1cda7795d59a3082d434ae202ba` equal at Electrs, Ord and in Bitcoin Core's log: 15,000 DOG for 24,885 sats, amount equal in the Runes message and at Ord. Core's `runeSales` finds exactly this sale. The seller is paid at another address than the one that held the DOG, so the payment has to be matched by its place, not only by address.
  - Found in the newest 24 blocks (981590 to 981613, 40 MB, read one at a time through our Electrs). 27 transactions in 4.8 hours name DOG in their Runes message, one of them is a sale of this form.
  - Three real transactions with equal lots (`72a12488…`, `fc81c83d…`, `13a9b6e8…`, other Runes): the sellers got back less bitcoin than the lots held, so they are no sales, and `runeSales` counts none. Given to Core as test cases; the rule is missing where only a marketplace reports a sale.
- **Decided by Codex (about 00:10 UTC, 26 December), passed on word for word:** no permission to show Satflow's data is on record, its direct feed stays off until the rights are documented. Sales proven by our own node and Ord come first, across all marketplaces. `d982509a…` is a fixed test and the live acceptance test, with negative controls. Partial coverage stays. The Explorer release goes on after green checks, space and rollback conditions.
- **DOG trades in the newest 24 blocks (981590 to 981613, 4.8 hours, checked here):** 7, not 1. Besides `d982509a…` there are six swaps in which both sides sign the whole transaction: `e2f24262…`, `03e7c811…`, `4c7ffe6c…`, `eb10477a…`, `87db90ec…`, `98fc741f…`. DOG goes to the side that pays, bitcoin to the side that gives DOG, 1.19 to 1.32 sats per DOG, amounts equal at Ord where still unspent. One address is on one side of all six; which market it is, is not known.
  - Core #948 and `/settlements` know only signed offers (`SINGLE` with `ANYONECANPAY`) and would miss these six. Suggested to Core and Indexers: a second form, calculated per address over the whole transaction.
  - All seven could be proven without history, so a ledger could begin with new blocks. Asked Indexers whether `bitcoin-indexer` can.
  - Test data: `S/out/dog-acceptance.json`, SHA-256 `32ab84059ddb35cfedd0559d0f0f2906698fbc0660ae20f60ba2c8ca2c08d68b`, 7 sales, 23 real transactions that are none (20 DOG transfers, 3 with equal lots of other Runes). Only transactions that name DOG in their Runes message were looked at; the classification is ours.
- **DOG ledger from new blocks (Indexers, about 00:16 UTC, 26 December): possible, nothing started.** A copy of the Runes-only Ord index on universe-indexers-1 gives all unspent balances at one block; the ledger follows every new block from there. `index-runes` can start that way, `bitcoin-indexer` cannot (it treats unknown outputs as empty and needs every past mint). The second kind of trade is being added, with the 30 transactions as a test.
  - Measured here (00:17 UTC): the file has 2,299 MB, 1.7% of it in memory, so the copy reads about 2.3 GB from the disks. At 5 MB per second it takes about 8 minutes, longer than many gaps between blocks; asked for a faster copy right after a block and at most three attempts.
  - Open with Codex: (1) this one copy after the Explorer switch and the Stamps import, although universe-indexers-1 is above 10% (44.7% at 00:16); (2) `index-runes` as a private supplier of `/settlements` for Core until `bitcoin-indexer` has caught up. Recommended here: yes to both.
  - The live test `d982509a…` lies in block 981612. A ledger starting later cannot contain it; then a newer sale or a test read from 981590 on is needed.
- **Decided by Codex (about 00:18 UTC, 26 December), passed on to Indexers word for word:** no cold copy of the Runes index while universe-indexers-1 is at 45%. Either an existing consistent backup plus checked new blocks, or wait for 15 minutes below 10% after the switch and Stamps. `index-runes` may supply Core privately with DOG after all 30 tests, an independent check of balances and chain, proof of taking blocks back and of the way back, one protected source only, and a named start of coverage. Live test: a newer proven sale, `d982509a…` stays as a fixed test. According to Codex, Core's working copy gets the 7 DOG sales and the 20 DOG transfers right.
- **Existing backup found (read only, 00:19 UTC):** `/srv/universe-migration-staging/idx2-ord-runes-only/index.redb` on universe-indexers-1, 2,155,868,160 bytes, unchanged since 21 October 2026 06:28:04 UTC; by the time that is about block 972,429 (estimate, not read from the file). About 9,200 blocks (roughly 16 GB) since then, all in the first part of the block archive. It lies on the same busy disks, so reading it is not taken as allowed yet: asked Codex. None found on universe-indexers-2.
- **Decided by Codex (about 00:21 UTC, 26 December), passed on to Indexers word for word:** a copy from another machine is preferred. After the switch and the Stamps import, only the unchanged October backup may be read above 10% avg300, only while avg10 is below 10%, with proven idle priority, healthy live reads and no other heavy job, starting at 256 KiB per second, at most 2 MiB per second, pausing at once, resuming by position, and checked before use. No copy of the live file. The archive is prepared independently.
  - Measured (00:22 UTC): avg10 (full) on universe-indexers-1 over 45 s was 44.4 to 53.9%, never below 10%; of 600 one-minute values the lowest is 30.1%. So there is no such moment at present. The disks run with `mq-deadline`; whether idle priority gets through is not proven. No copy found on universe-indexers-2 or in the readable folders of the build server.
- **Core #948 (about 00:23 UTC):** all points reported, swaps included, are in commit `cced17a2d`, not pushed yet at 00:24. By Core's own tests all 30 real transactions come out as expected (7 trades, 23 others). To be checked here once pushed.
- **Build server:** 4.2 GB above its floor at 00:23 UTC, below the 6 GB wanted for the release run; other teams' builds are running. Own data there is about 0.8 GB, so nothing worth removing.
- **Chainbloom, report at 00:28 UTC (Indexers, 26 December):** still reading its last table, no block compared yet. Healthy at height 981611, lag 0. universe-indexers-2 above 10% since 00:26 (11.8% at 00:27), so it mostly waits. Estimate: table done about 01:15 to 01:30, six blocks about 02:15 to 02:30. If the table is not done by 02:15, Indexers ends the check then. 03:00 stays the end.
- **DOG (Indexers):** `index-runes` lists both kinds of trade; of the 30 real transactions exactly the 7, balances equal to Ord. The step from an Ord index to the start is being written.
