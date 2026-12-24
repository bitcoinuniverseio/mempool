import axios, { AxiosInstance } from 'axios';
import http from 'http';

/** Summaries of different addresses the index works on at the same time. */
export const SUMMARY_READS_AT_ONCE = 4;
/**
 * History pages the index works on at the same time. The Explorer was asked for
 * 152 views a minute on 2026-12-24, each read twice: five at a time when a page
 * takes one second. With two, most of them would wait past their deadline.
 */
export const HISTORY_READS_AT_ONCE = 8;
/** An abandoned page gives up its place after this long, so slow addresses cannot hold them all. */
export const HISTORY_READ_MAX_MS = 30_000;
/** An abandoned summary may still run this long, so that the next reader gets it. */
export const SUMMARY_READ_MAX_MS = 120_000;

interface Flight {
  /** Order of its start, null while it waits for its turn. */
  started: number | null;
  readers: number;
  readonly promise: Promise<string>;
  readonly start: () => void;
}

/**
 * One request to the index per address, shared by everyone who asks for it.
 *
 * The index does not stop when a client hangs up. It reads an address's whole
 * history from disk and, for a large one, saves the totals only at the end.
 * Giving up after 15 seconds and asking again therefore ran the same long read
 * several times over. On 2026-12-24 that kept seven of its workers on the disk.
 *
 * Here a reader may give up, but the request goes on, and the next reader joins
 * it. Requests that nobody waits for any more are dropped if they have not
 * started.
 */
export class AddressSummaryReads {
  private readonly flights = new Map<string, Flight>();
  private readonly queue: Flight[] = [];
  private running = 0;
  private order = 0;

  constructor(private readonly fetch: (path: string, signal: AbortSignal) => Promise<string>,
    private readonly atOnce = SUMMARY_READS_AT_ONCE, private readonly maxMs = SUMMARY_READ_MAX_MS) {}

  /** A point in time: a later read given this mark never gets an answer asked for before it. */
  mark(): number { return ++this.order; }

  /** @asyncUnsafe The caller owns its deadline and handles rejection. */
  async read(path: string, signal: AbortSignal, after?: number): Promise<string> {
    for (;;) {
      if (signal.aborted) { throw cancelled(); }
      const flight = this.flights.get(path);
      if (!flight || after === undefined || flight.started === null || flight.started > after) {
        return this.wait(flight ?? this.open(path), path, signal);
      }
      // Asked for before the mark, so it cannot confirm anything after it.
      await this.wait(flight, path, signal).catch(() => { if (signal.aborted) { throw cancelled(); } });
    }
  }

  /** @asyncUnsafe */
  private async wait(flight: Flight, path: string, signal: AbortSignal): Promise<string> {
    flight.readers++;
    let stop = (): void => undefined;
    const gaveUp = new Promise<never>((_, reject) => {
      stop = (): void => reject(cancelled());
      signal.addEventListener('abort', stop, { once: true });
    });
    try {
      return await Promise.race([flight.promise, gaveUp]);
    } finally {
      signal.removeEventListener('abort', stop);
      flight.readers--;
      if (flight.readers === 0 && flight.started === null) {
        this.queue.splice(this.queue.indexOf(flight), 1);
        this.flights.delete(path);
      }
    }
  }

  private open(path: string): Flight {
    let settle!: (answer: Promise<string>) => void;
    const promise = new Promise<string>(resolve => { settle = resolve; });
    promise.catch(() => undefined);
    const flight: Flight = { started: null, readers: 0, promise, start: () => {
      flight.started = ++this.order;
      this.running++;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.maxMs);
      timer.unref?.();
      const done = (): void => {
        clearTimeout(timer);
        this.running--;
        this.flights.delete(path);
        this.queue.shift()?.start();
      };
      const answer = Promise.resolve().then(() => this.fetch(path, controller.signal));
      answer.then(done, done);
      settle(answer);
    } };
    this.flights.set(path, flight);
    if (this.running < this.atOnce) { flight.start(); } else { this.queue.push(flight); }
    return flight;
  }
}

function cancelled(): Error {
  return Object.assign(new Error('Address HTTP timeout or cancellation'), { code: 'ETIMEDOUT' });
}

export const nativeIndexSockets = (count: number): http.Agent => new http.Agent({ keepAlive: true, maxSockets: count, maxTotalSockets: count });

function nativeIndexConnection(): AxiosInstance {
  return axios.create({
    proxy: false, maxRedirects: 0, maxContentLength: 4 * 1024 * 1024,
    responseType: 'text', transformResponse: [], timeout: 15000,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export interface NativeIndex { readonly connection: AxiosInstance; readonly summaries: AddressSummaryReads }
const byOrigin = new Map<string, NativeIndex>();

/** The one owner of summary requests to an index, whichever feature asks. The caller has already qualified the origin. */
export function nativeIndex(origin: string): NativeIndex {
  let index = byOrigin.get(origin);
  if (!index) {
    const connection = nativeIndexConnection(), httpAgent = nativeIndexSockets(SUMMARY_READS_AT_ONCE);
    const summaries = new AddressSummaryReads(/** @asyncUnsafe */ async (path, signal) =>
      (await connection.get<string>(origin + path, { signal, httpAgent, timeout: SUMMARY_READ_MAX_MS })).data);
    index = { connection, summaries };
    byOrigin.set(origin, index);
  }
  return index;
}
