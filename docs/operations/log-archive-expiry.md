# Expiry of the Explorer's log archives

Status on 26 December 2026: seven days after the end of the month is approved as
the scope of the dry run, and only for that. Deleting is not approved. Nothing is
deleted, nothing is scheduled and no server setting was changed.

## Why

The web server moves the Explorer's access log into one archive per month. The
archives hold visitors' IP addresses, and no rule deletes them. The privacy
page may name a period only when one is really kept.

## What the tool lists

`scripts/universe/edge/log-archive-expiry.mjs` reads the names and properties of
the files in one folder, never their contents, and prints a manifest.

A file is past its time only if all of this is true:

- its name is exactly that of an archive of `explorer.bitcoinuniverse.io` or
  `dev.explorer.bitcoinuniverse.io`, for one month
- that month ended at least 7 days ago (`--keep-days`), counted in UTC
- it has not changed for 2 days
- it is an ordinary file with one name and belongs to the owner of the folder

Everything else stays, and the manifest says why. A name that contains an
Explorer host but does not fit exactly is reported under `unrecognised`. Files
of other sites are only counted.

With 7 days and a daily run, a line in an archive is at most 39 days old.

## Holds and exceptions

`docs/operations/log-archive-holds.json` names what stays although its time is
over. The list must be given on every run; one entry that cannot be understood
stops the tool. Each entry has:

- `scope`: `all`, one month such as `2026-12`, or the exact name of one file
- `reason`: why it stays
- `until`: the last day of the hold, or `null` until somebody removes it

Use a hold for a security incident, a legal request, or a dispute that needs the
logs. Give an end date where one is known. **Today everything is on hold, because
deleting is not approved.**

## Sizes on 26 December 2026

| What | Files | Bytes | Covered by the expiry |
| --- | --- | --- | --- |
| Archives, main host, December | 2 | 55,182,170 | yes |
| Archives, dev host, December | 2 | 122,143 | yes |
| AWStats, both hosts | 16 | 28,935,285 | no |
| Webalizer, both hosts | 84 | 34,374,043 | no |
| Analog, both hosts | 57 | 190,254,390 | no |

The dry run lists nothing today. Seen from 9 January 2027 it would list the four
December archives, and with the hold in place none of them.

To run it without installing anything:

```sh
HOLDS=$(base64 -w0 docs/operations/log-archive-holds.json)
ssh HOST "runuser -u ACCOUNT -- node --input-type=module - \
  --folder=/home/ACCOUNT/logs --statistics=/home/ACCOUNT/tmp --holds=$HOLDS" \
  < scripts/universe/edge/log-archive-expiry.mjs > manifest.json
```

`--now=2027-01-09T00:00:00Z` shows what a later day would list.

## Left out on purpose

| Place | Why it is left out | Effect on the period |
| --- | --- | --- |
| AWStats data of the Explorer hosts | made by the server's statistics program, not an archive; see `statistics-expiry-proposal.md` | **holds visitor rows per month since August 2026, no expiry found** |
| Webalizer and Analog data | same, see `statistics-opt-out.md` | **hold addresses since August 2026 as well, no expiry found** |
| `*.bkup` files | the server puts them there for a short time during its daily run; reported as `unrecognised` | none, unless a run breaks off and leaves them |
| The log being written | the server moves it into the archive itself | about a day |
| `/var/log/nginx/access.log` | shared by all sites, has its own rotation | 21 daily files |
| Archives of other sites | not the Explorer's | none |
| Account settings in cPanel | would change every site of the account | none |
| Snapshots by the hosting companies | cannot be seen from the machine | **unknown** |

So this expiry alone does not make a period true. The statistics and the
snapshots have to be settled as well.

## The step that would delete

It is not written, and needs its own approval. It must:

1. take a manifest that somebody has read, and its checksum
2. accept only entries under `expired`, and read the holds again
3. compare device, inode, size and time of change of each file again just before
   removing it, and stop at the first difference
4. run as the account's own user, not as root
5. write down what it removed, by name and size
6. first run once by hand, and only then on a daily timer

A removed archive cannot be restored. Before the first run it has to be clear
that no open question, such as a security incident, still needs the logs.
