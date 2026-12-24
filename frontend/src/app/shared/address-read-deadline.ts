import { HttpErrorResponse } from '@angular/common/http';
import { MonoTypeOperatorFunction, OperatorFunction, retry, throwError, timeout, timer } from 'rxjs';

export const ADDRESS_READ_DEADLINE_MS = 60_000;

/** Cancel an unanswered browser request without changing the native query limits. */
export function addressReadDeadline<T>(): OperatorFunction<T, T> {
  return timeout({ first: ADDRESS_READ_DEADLINE_MS,
    with: () => throwError(() => new HttpErrorResponse({ status: 504, error: { code: 'address-query-timeout' } })) });
}

/** A cold address is slow once: the second read finds it warm, so ask again before giving up. */
export function retryOnceIfBusy<T>(): MonoTypeOperatorFunction<T> {
  return retry({ count: 1, delay: (error) =>
    [502, 503, 504].includes(error?.status) ? timer(500) : throwError(() => error) });
}
