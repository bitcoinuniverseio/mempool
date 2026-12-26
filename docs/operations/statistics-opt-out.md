# Web statistics of the Explorer

Status on 26 December 2026: **the statistics stay on.** No setting was changed
and no record was removed.

## Decision

The statistics may be switched off only for the two Explorer hosts, by a way that
can be undone and touches nothing else. The server-wide `/etc/stats.conf` is not
changed, and the account gets no new right.

**No such way was found in cPanel 11.138.** Checked in its code, read only:

| Way | Result |
| --- | --- |
| cPanel's choice per site and program | Exists, but is followed only for accounts named in `/etc/stats.conf`. The site's own file is ignored without that. Excluded by the decision. |
| Leaving programs out for the account (`STATGENS`) | Applies to all 46 sites of the account. Excluded. |
| Switching a program off (`skipawstats` and others) | Applies to the whole server. Excluded. |
| The AWStats file of one site | Written again on every run, so a change does not last. It would also not cover Webalizer and Analog. |
| No log, or a log without addresses, for the Explorer | Changes what the archive and the defence against abuse can use. Not tested, not proposed. |

`scripts/universe/edge/statistics-opt-out-plan.mjs` stays as a check. It reports
`"ready": false` for as long as the account may not choose for itself. Look again
after a larger cPanel update.

## What was found

- AWStats, Webalizer and Analog read the Explorer's access log every day and keep
  their own data with visitors' IP addresses, since August 2026.
- None of our tools was found to use it. Whether a person looks at it in cPanel is
  not known.
- The log archive and the traffic metering do not depend on the statistics.

## Who can read the existing data

Read only, on 26 December: the folders of all three programs and the archive
folder are open to the account's own user only (mode 700). The current log can be
read by the administrator and the account. That is as restricted as it can be
without a change, so none is proposed.
