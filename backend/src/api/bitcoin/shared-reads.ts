import { AddressReadAdmission, addressReadAdmission } from './address-read-admission';

/** The public gateway ends a request after 30 seconds. A reader is told before that it was a timeout. */
export const SHARED_READ_BUDGET_MS = 25_000;

const outOfTime = (): Error => Object.assign(new Error('Address read timeout or cancellation'), { code: 'ETIMEDOUT' });

export interface SharedStep {
  /** Ends when no reader is left after the question was sent. */
  readonly signal: AbortSignal;
  /** Throws when nobody waits for this read any more. */
  active(): void;
  /** Sends the question whose answer is shared. Nobody joins this read after that. */
  ask<R>(question: () => Promise<R>): Promise<R>;
}

interface Flight<T> {
  asked: boolean;
  readers: number;
  readonly controller: AbortController;
  result: Promise<T>;
  /** When the read is over, whatever came of it. Never rejects. */
  ended: Promise<void>;
  /** When the requests it sent are over too. Never rejects. */
  settled: Promise<void>;
}

/**
 * One read for everyone who asks the same question at the same time.
 *
 * A reader joins only while the question has not been sent, so nobody gets an
 * answer to a question older than their own request. That matters for a payment
 * that arrived a moment ago. Later readers wait for the read in progress and
 * then share the next one: per key there is at most one running and one waiting.
 *
 * Nothing is kept after a read has ended, neither an answer nor a failure.
 *
 * Every reader has its own time budget and can leave without ending the read for
 * the others. Requests to the index cannot be withdrawn, so the last reader to
 * leave keeps its admission place until they have settled.
 */
export class SharedReads<T> {
  private readonly flights = new Map<string, Flight<T>>();

  constructor(private readonly budgetMs = SHARED_READ_BUDGET_MS, private readonly admission: AddressReadAdmission = addressReadAdmission) {}

  /** @asyncUnsafe The caller handles rejection. */
  async read(key: string, work: (step: SharedStep) => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) { throw outOfTime(); }
    let leave = (): void => undefined;
    const left = new Promise<never>((_, reject) => { leave = (): void => reject(outOfTime()); });
    left.catch(() => undefined);
    const timer = setTimeout(leave, this.budgetMs);
    signal?.addEventListener('abort', leave, { once: true });
    try {
      let flight = this.flights.get(key);
      while (flight?.asked) {
        await Promise.race([flight.ended, left]);
        flight = this.flights.get(key);
      }
      return await this.join(flight ?? this.open(key, work), left);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', leave);
    }
  }

  /** @asyncUnsafe */
  private async join(flight: Flight<T>, left: Promise<never>): Promise<T> {
    flight.readers++;
    try {
      return await Promise.race([flight.result, left]);
    } finally {
      if (--flight.readers === 0) {
        if (flight.asked) { flight.controller.abort(); }
        this.admission.track(() => flight.settled).catch(() => undefined);
      }
    }
  }

  private open(key: string, work: (step: SharedStep) => Promise<T>): Flight<T> {
    const controller = new AbortController();
    const active = (): void => {
      if (controller.signal.aborted) { throw outOfTime(); }
      // Closed in the same step, so that nobody joins a read that has just been given up.
      if (flight.readers === 0) { flight.asked = true; throw outOfTime(); }
    };
    const flight: Flight<T> = { asked: false, readers: 0, controller, result: undefined as never, ended: undefined as never, settled: undefined as never };
    // Not in the first reader's own place, which is given back when that reader leaves.
    const { result, settled } = this.admission.detached(() => work({ signal: controller.signal, active, ask: question => {
      active();
      flight.asked = true;
      return question();
    } }));
    const end = (): void => { this.flights.delete(key); };
    flight.result = result; flight.settled = settled; flight.ended = result.then(end, end);
    this.flights.set(key, flight);
    return flight;
  }
}
