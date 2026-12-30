# List an ordinary address's payments within a few seconds

STATUS: pending
OWNER: none
UPDATED: 2026-12-30T05:55:22Z
DONE: Measured live. Ten reads for an address with 5 payments gave three answers, all slower than 9 seconds. The BRC-20 install was ruled out as the main cause by pausing it.
NEXT: Find why the address index answers so slowly under the present disk load, and repair it.
BLOCKER: none
REF: [Finding](../findings/2026-12-30-small-address-histories-time-out.md)

## Accept when

1. Ten addresses with fewer than 100 payments list them within 5 seconds, in three rounds at different hours.
2. No 502 or 504 appears in those reads.
3. Checked on the live site while the indexes on both hosts keep running.
