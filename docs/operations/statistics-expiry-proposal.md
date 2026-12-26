# Proposal: expiry of the Explorer's web statistics

**Decided on 26 December 2026: not now.** No part of the statistics expires, no
duration changes, and the restricted records stay. This text keeps what was found,
for a later decision. The privacy page must not name a duration. This is separate from the log archives, whose
rule of seven days after the month is approved for the dry run only.

## Which rules exist already

| Source | What it says about keeping data | Applies here |
| --- | --- | --- |
| Universe instructions (`AGENTS.md` and `AGENTS_EXPANDED.md`) | Each app must state its retention truthfully. No duration. | yes |
| Explorer documents | nothing about logs or statistics | none found |
| Hostinger, main web log | 21 daily files | another log |
| Hostinger, system journal | 7 days, with a size cap | another log |
| cPanel | deletes no statistics by itself; none found | no duration |
| Inscribe's privacy page | logs are "typically rotated on a defined schedule", no number | another app |
| StampDEX's privacy page | server logs "typically up to 90 days" | another app; unverified, an open question that Codex follows up. Not evidence for the Explorer, and nothing about it follows from the Explorer |
| Zordinals' privacy work | asks for an approved duration per kind of data and warns against inventing one | another app, same principle |

**Result: no existing rule sets a duration for these statistics.** The owner has
to decide it.

## What exists, 26 December 2026

AWStats, two files per month and host (bytes):

| Month | Main host | Dev host |
| --- | --- | --- |
| August | 49,803 | none |
| September | 25,239,538 | none |
| October | 202,396 | 19,774 |
| November | 420,520 | 19,093 |
| December, running | 2,913,844 | 70,317 |

| Program | Files with month and year in the name | Files without |
| --- | --- | --- |
| AWStats | all data files | the two settings files per host |
| Webalizer | reports and pictures per month | `webalizer.current` (31,986,071 bytes on the main host), `webalizer.hist`, `dns_cache.db` |
| Analog | none; a report is named only by its month, such as `9.html` | `cache` (187,519,207 bytes on the main host), pictures |

## Proposal, not adopted

1. **AWStats and Webalizer reports:** the same rule as the archives, seven days
   after the month. Reason: they are made from the same log, so keeping them
   longer would keep the addresses longer than the log itself. Seen from today
   that would be the months August to November.
2. **Files without month and year:** no rule yet. They mix all months. Removing
   one can disturb the program's next run, and nobody has tested that. First try
   it with a copy outside the server.
3. **Analog's monthly reports:** no rule yet. The name does not show the year, so
   next August would replace this one.
4. The holds of the archives apply here too.

As long as points 2 and 3 are open, addresses stay in the statistics whatever
happens to point 1. So point 1 alone does not make a period true either.

## Open for the owner

- the duration, and whether point 1 is worth doing before 2 and 3 are solved
- snapshots by the hosting company: unknown
