import axios, { AxiosInstance } from 'axios';
import http from 'http';
import logger from '../../logger';

/** Summaries of different addresses the index works on at the same time. */
export const SUMMARY_READS_AT_ONCE = 4;
/**
 * History pages the index works on at the same time. The Explorer was asked for
 * 152 views a minute on 2026-12-24, each read twice: five at a time when a page
 * takes one second. With two, most of them would wait past their deadline.
 */
export const HISTORY_READS_AT_ONCE = 8;
/** A history page gives up its place after this long, so slow addresses cannot hold them all. */
export const HISTORY_READ_TURN_MS = 30_000;
/** The same for a summary. */
export const SUMMARY_READ_TURN_MS = 120_000;
/** Reads past their turn that may stay open beside the others. More than these keep their places. */
export const OVERDUE_READS = 4;
/** The index can work for hours on a very large address. Only after this is a read given up for good. */
export const INDEX_READ_MAX_MS = 6 * 3_600_000;

/** What the index said, and when it had said it. A repeat given that point never gets an answer asked for before it. */
export interface IndexAnswer { text: string; answered: number }

interface Flight {
  /** Order of its start, null while it waits for its turn. */
  started: number | null;
  readers: number;
  /** Past its turn: still open, but no longer counted among the running. */
  overdue: boolean;
  readonly promise: Promise<IndexAnswer>;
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
 *
 * A request that takes too long gives its place to the next address, but it is
 * not closed: the index would go on with it unseen, and the next reader would
 * start the same work a second time. So the open requests are the work this
 * process has caused, and there are never more than `atOnce + overdueAtOnce`.
 */
export class AddressSummaryReads {
  private readonly flights = new Map<string, Flight>();
  private readonly queue: Flight[] = [];
  private running = 0;
  private overdue = 0;
  private order = 0;
  /** Requests past their turn that found no room beside the others yet. */
  private readonly late: (() => void)[] = [];

  constructor(private readonly fetch: (path: string, signal: AbortSignal) => Promise<string>,
    private readonly atOnce = SUMMARY_READS_AT_ONCE, private readonly turnMs = SUMMARY_READ_TURN_MS,
    private readonly kind = 'summary', private readonly overdueAtOnce = OVERDUE_READS, private readonly maxMs = INDEX_READ_MAX_MS) {}

  /** Now, for a reader who takes no answer that was asked for before. */
  mark(): number { return ++this.order; }

  /**
   * With `after`, a mark or the point of an earlier answer, this is a request that started later. Readers
   * who had the same first answer share one repeat, because it follows that answer for all of them.
   * @asyncUnsafe The caller owns its deadline and handles rejection.
   */
  async read(path: string, signal: AbortSignal, after?: number): Promise<IndexAnswer> {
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
  private async wait(flight: Flight, path: string, signal: AbortSignal): Promise<IndexAnswer> {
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
    let settle!: (answer: Promise<IndexAnswer>) => void;
    const promise = new Promise<IndexAnswer>(resolve => { settle = resolve; });
    promise.catch(() => undefined);
    const flight: Flight = { started: null, readers: 0, overdue: false, promise, start: () => {
      flight.started = ++this.order;
      this.running++;
      const startedAt = Date.now(), controller = new AbortController();
      const makeRoom = (): void => {
        if (this.overdue >= this.overdueAtOnce) { this.late.push(makeRoom); return; }
        flight.overdue = true;
        this.overdue++;
        this.running--;
        this.report('overdue', startedAt, flight);
        this.queue.shift()?.start();
      };
      const turn = setTimeout(makeRoom, this.turnMs), end = setTimeout(() => controller.abort(), this.maxMs);
      turn.unref?.(); end.unref?.();
      const done = (): void => {
        clearTimeout(turn); clearTimeout(end);
        this.flights.delete(path);
        const waiting = this.late.indexOf(makeRoom);
        if (waiting >= 0) { this.late.splice(waiting, 1); }
        if (flight.overdue) {
          this.overdue--;
          this.report('ended', startedAt, flight);
          this.late.shift()?.();
        } else {
          this.running--;
          this.queue.shift()?.start();
        }
      };
      const answer = Promise.resolve().then(() => this.fetch(path, controller.signal)).then(text => ({ text, answered: ++this.order }));
      answer.then(done, done);
      settle(answer);
    } };
    this.flights.set(path, flight);
    if (this.running < this.atOnce) { flight.start(); } else { this.queue.push(flight); }
    return flight;
  }

  /** Long work at the index and how much of it is open. Never names the address. */
  private report(event: 'overdue' | 'ended', startedAt: number, flight: Flight): void {
    logger.warn('[index-read] ' + JSON.stringify({ kind: this.kind, event, elapsedMs: Date.now() - startedAt,
      readers: flight.readers, running: this.running, overdue: this.overdue, waiting: this.queue.length }));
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
    const connection = nativeIndexConnection(), httpAgent = nativeIndexSockets(SUMMARY_READS_AT_ONCE + OVERDUE_READS);
    const summaries = new AddressSummaryReads(/** @asyncUnsafe */ async (path, signal) =>
      (await connection.get<string>(origin + path, { signal, httpAgent, timeout: INDEX_READ_MAX_MS })).data);
    index = { connection, summaries };
    byOrigin.set(origin, index);
  }
  return index;
}
