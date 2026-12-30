import { Observable, concatMap, defer, from, map, retry, throwError, timer } from 'rxjs';

/** Our node needs some seconds for a few fresh blocks and gives up on many at once. */
export const PART = 4;
export interface FilterPart { readonly start: number; readonly end: number; readonly ranges: any }

/** True when the answer came but its content was wrong, which is not an outage. */
export const cameWrong = (error: any): boolean => typeof error?.status !== 'number';

/**
 * Reads a long run of filters in small parts, newest first and one at a time.
 * A part the node was too slow for is asked for once more. Each part has to
 * link to the one after it, just as if all had come in one answer.
 */
export function readInParts(read: (start: number, end: number) => Observable<any>, start: number, end: number): Observable<FilterPart> {
  const parts: { start: number; end: number }[] = [];
  for (let last = end; last >= start; last -= PART) { parts.push({ start: Math.max(start, last - PART + 1), end: last }); }
  let wanted: string | null = null;
  return from(parts).pipe(concatMap((part) => defer(() => read(part.start, part.end)).pipe(
    retry({ count: 1, delay: (error) => error?.status === 503 ? timer(1500) : throwError(() => error) }),
    map((ranges) => {
      const filters = ranges?.[0]?.filters;
      if (wanted !== null && filters?.[filters.length - 1]?.filter_header !== wanted) { throw Error('These parts do not fit together.'); }
      wanted = filters?.[0]?.prev_filter_header ?? '';
      return { ...part, ranges };
    }),
  )));
}
