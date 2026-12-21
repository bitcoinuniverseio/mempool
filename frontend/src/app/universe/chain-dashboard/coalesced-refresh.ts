import { Observable, Subscription } from 'rxjs';

/**
 * Coalesced non-aborting refresh operator.
 *
 * - Never aborts or overlaps an in-flight request when same-context triggers
 *   arrive.
 * - `trailingTrigger$` (live websocket events, manual retries): if a request is
 *   already in flight, coalesces all triggers during that request into a single
 *   trailing refresh immediately after completion.
 * - `idleTrigger$` (optional periodic poll timer): starts a request only when
 *   idle, so a stale timer tick does not immediately re-hammer a slow endpoint
 *   the instant a long request finishes.
 * - Unsubscribing from the outer observable (for example on a chain or network
 *   switch via an outer `switchMap`, or on component destroy) immediately
 *   cancels all triggers and any active inner request.
 */
export function coalescedRefresh<T>(
  trailingTrigger$: Observable<unknown>,
  request: () => Observable<T>,
  idleTrigger$?: Observable<unknown>,
): Observable<T> {
  return new Observable<T>((subscriber) => {
    let inFlight = false;
    let pendingTrailing = false;
    let trailingCompleted = false;
    let idleCompleted = !idleTrigger$;
    let activeRequestSub: Subscription | null = null;

    const maybeComplete = (): void => {
      if (!inFlight && trailingCompleted && idleCompleted && !subscriber.closed) {
        subscriber.complete();
      }
    };

    const launch = (): void => {
      if (subscriber.closed) {
        return;
      }
      inFlight = true;
      pendingTrailing = false;
      let settled = false;

      const finish = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        inFlight = false;
        activeRequestSub = null;
        if (subscriber.closed) {
          return;
        }
        if (pendingTrailing) {
          launch();
        } else {
          maybeComplete();
        }
      };

      let inner$: Observable<T>;
      try {
        inner$ = request();
      } catch (err) {
        subscriber.error(err);
        return;
      }

      activeRequestSub = inner$.subscribe({
        next: (value) => {
          if (!subscriber.closed) {
            subscriber.next(value);
          }
        },
        error: (err) => {
          activeRequestSub = null;
          inFlight = false;
          if (!subscriber.closed) {
            subscriber.error(err);
          }
        },
        complete: () => {
          finish();
        },
      });

      if (settled) {
        activeRequestSub = null;
      }
    };

    const trailingSub = trailingTrigger$.subscribe({
      next: () => {
        if (inFlight) {
          pendingTrailing = true;
        } else {
          launch();
        }
      },
      error: (err) => {
        if (!subscriber.closed) {
          subscriber.error(err);
        }
      },
      complete: () => {
        trailingCompleted = true;
        maybeComplete();
      },
    });

    const idleSub = idleTrigger$?.subscribe({
      next: () => {
        if (!inFlight) {
          launch();
        }
      },
      error: (err) => {
        if (!subscriber.closed) {
          subscriber.error(err);
        }
      },
      complete: () => {
        idleCompleted = true;
        maybeComplete();
      },
    });

    return () => {
      trailingSub.unsubscribe();
      idleSub?.unsubscribe();
      activeRequestSub?.unsubscribe();
      activeRequestSub = null;
    };
  });
}

/**
 * Emits `fallback` synchronously on subscribe ONLY when `source$` does not
 * already produce a synchronous value (for example a warm `shareReplay(1)`
 * cache or `of(...)`). Eliminates both cold-load `combineLatest` deadlocks
 * and warm-cache skeleton flashes.
 */
export function withImmediateFallback<T>(
  source$: Observable<T>,
  fallback: T,
): Observable<T> {
  return new Observable<T>((subscriber) => {
    let emitted = false;
    const sub = source$.subscribe({
      next: (value) => {
        emitted = true;
        subscriber.next(value);
      },
      error: (err) => subscriber.error(err),
      complete: () => subscriber.complete(),
    });
    if (!emitted && !subscriber.closed) {
      subscriber.next(fallback);
    }
    return sub;
  });
}
