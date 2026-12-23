# Clock test on #233 runs close to its time limit

STATUS: blocked
OWNER: unassigned (written by explorer.bitcoinuniverse.io design-task)
UPDATED: 2026-12-23T08:17Z
DONE: Cause measured and a one-test fix checked on a throwaway copy of ba063192d. Nothing was changed on #233.
NEXT: The owner of #233 applies the patch below, pushes, and lets CI run.
BLOCKER: #233 has no known owner. The user or the coordinator must assign one.
REF: PR #233, run 51204923837, job 158345104175

## What is known

- An earlier "Frontend build" run on ba063192d failed 1 of 3,737 tests: "loads the Clock only when its page opens", timed out at 5000 ms. Reported by the explorer feature-task session, which read that log.
- The 07:22 UTC run on 2026-12-23 also failed in "Unit tests". Its log has not been read yet, so the failing test there is not confirmed.
- The test loads the whole Clock module for the first time. Running only its file took 4206, 3947 and 4004 ms, with host load around 130.
- With the default limit squeezed to 2 s, the original times out and the patched test passes. With normal limits all 13 tests in the file pass. The full suite was not run.

## Patch

```diff
--- a/frontend/src/app/services/bitcoin-clock-routing.spec.ts
+++ b/frontend/src/app/services/bitcoin-clock-routing.spec.ts
@@ -54,7 +54,9 @@
   it('loads the Clock only when its page opens', async () => {
     const { ClockModule } = await import('@components/clock/clock.module');
     expect(await matchClock('/signet/clock/mempool/0').route.loadChildren()).toBe(ClockModule);
-  });
+    // The first load compiles the whole Clock module: about 4 s alone on a busy
+    // host, and over the 5 s default in a full CI run.
+  }, 30_000);
   it('only redirects a bare Clock link, never a complete one', () => {
     const redirects = appRoutes.filter(route => route.path?.startsWith('clock') && route.redirectTo);
     expect(redirects.map(route => route.pathMatch)).toEqual(['full', 'full']);
```
