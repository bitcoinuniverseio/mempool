import { Observable, Subscription } from 'rxjs';

/**
 * Coalesced non-aborting refresh operator.
 *
 * Unlike `switchMap`, incoming triggers while a request is in flight never
 * cancel or starve that request. Unlike plain `exhaustMap`, triggers that
 * arrive during an in-flight request are coalesced into a single trailing
 * refresh immediately after the active request settles.
 *
 * Unsubscribing from the outer observable (for example on a chain or network
 * switch via an outer `switchMap`, or on component destroy) immediately
 * cancels both the trigger stream and any active inner request.
 */
export function coalescedRefresh<T>(
  trigger$: Observable<unknown>,
  request: () => Observable<T>,
): Observable<T> {
  return new Observable<T>((subscriber) => {
    let inFlight = false;
    let pendingTrailing = false;
    let triggerCompleted = false;
    let activeRequestSub: Subscription | null = null;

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
        } else if (triggerCompleted) {
          subscriber.complete();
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

      // Handle synchronous completion before assignment finished.
      if (settled) {
        activeRequestSub = null;
      }
    };

    const triggerSub = trigger$.subscribe({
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
        triggerCompleted = true;
        if (!inFlight && !subscriber.closed) {
          subscriber.complete();
        }
      },
    });

    return () => {
      triggerSub.unsubscribe();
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
