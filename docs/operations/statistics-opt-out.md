# Switching the web statistics off for the Explorer

Status on 26 December 2026: a plan for review. No setting was changed and no
record was removed.

## Why

The web server's statistics programs (AWStats, Webalizer, Analog) read the
Explorer's access log every day and keep their own data. It holds visitors' IP
addresses, goes back to August 2026 and has no expiry. All three have to be off:
switching off AWStats alone would leave the other two running.

## What was checked, read only

| Question | Answer |
| --- | --- |
| Can one site be switched off? | Yes. cPanel 11.138 stores a choice per site and program, through `StatsManager save_configuration`. |
| May our account do that today? | **No.** cPanel follows such a choice only for accounts named under `VALIDUSERS` in `/etc/stats.conf`, or if all accounts may (`ALLOWALL=yes`). Neither is set. |
| Does it touch other sites? | Saving writes a line for all 46 sites of the account. The other 44 get the default they already have, so nothing changes for them. No earlier choice exists that could be lost. |
| Does the log or its archive stop? | No. Both are separate from the statistics in cPanel's code. |
| Does traffic metering stop? | No. It uses its own byte log. |
| Does one of our tools use the statistics? | None found, in our repositories, the scheduled jobs or the services on the server. Whether a person looks at them in cPanel is not known. |
| Does a Universe rule require or forbid them? | None found in the shared instructions. |
| What happens to existing records? | They stay as they are. |

## The step that needs approval

`/etc/stats.conf` belongs to the whole server. The change there is one line that
gives one account the right to choose; by itself it switches nothing off.

1. Keep a copy: `cp -p /etc/stats.conf /root/stats.conf.before-explorer`
2. Check that no choice file exists, and make the plan again:

   ```sh
   uapi --user=ACCOUNT --output=json StatsManager get_configuration \
     | node statistics-opt-out-plan.mjs --choice-file=no
   ```

3. Add `VALIDUSERS=ACCOUNT` as a line of its own. Never use `ALLOWALL`.
4. Make the plan again. Go on only if it says `"ready": true` and names 44
   unchanged sites.
5. Save the plan's `changes`, and nothing else, with `StatsManager
   save_configuration`.
6. Read the configuration back. The two Explorer hosts must show 0 for all three
   programs, and every other site must show what it showed before.
7. After the next daily run, check that:
   - the statistics files of the two hosts are unchanged
   - those of one other site are newer
   - the Explorer's log was archived and its traffic counted

Do this outside the daily run of the log service. On 26 December it was at work
at 12:47 UTC.

## The way back

Save the plan's `undo` list. If no other choice was made since, remove
`~/tmp/stats.conf` and the `VALIDUSERS` line, which restores the state before.
The statistics then go on with the next run. Days that were already archived in
between may be missing from them.

## What it does not solve

The existing records stay, by decision, and still have no expiry. Until that is
decided, the privacy page may not name a period for them.
