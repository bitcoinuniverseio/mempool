import { ELECTRUM_REQUEST_TIMEOUT_MS } from './electrum-deadline';

/** After this long without a byte, an address read is refused at once. */
export const ELECTRUM_SILENCE_REFUSE_MS = 15_000;

export class ElectrumSilentError extends Error {
  readonly code = 'ETIMEDOUT';
  constructor() {
    super('The Electrum server accepts requests but is not answering');
    this.name = 'ElectrumSilentError';
  }
}

interface ElectrumTransport {
  /** 0 while there is no connection: such a request fails at once and is not silence. */
  status?: number;
  conn?: { destroy?: () => void };
  onClose: (error?: unknown) => void;
  onRecv: (chunk: Buffer | string) => void;
  request: (method: string, params: unknown[]) => Promise<unknown>;
}

/**
 * Notices an Electrum connection that is open but silent.
 *
 * The client library never closes such a connection: it keeps every request
 * until its reply arrives. On 2026-12-23 the server was stuck on its disk, so
 * timed-out address reads held all their slots and every later read was told
 * the lookup was busy. A server that restarts behind a tunnel leaves the same
 * silence for good, because the near end of the connection stays open.
 *
 * Silence starts with the first request after the last received byte. Address
 * reads are then refused after 15 seconds instead of queueing on a stuck
 * server. After 60 seconds, when every caller has given up, the connection is
 * dropped: that settles its requests, and the client connects again. Only a
 * received byte ends the refusal, so a reconnect alone is not recovery.
 */
export class ElectrumSilence {
  private silentSince: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly client: ElectrumTransport, private readonly report: (message: string) => void,
    private readonly refuseMs = ELECTRUM_SILENCE_REFUSE_MS, private readonly dropMs = ELECTRUM_REQUEST_TIMEOUT_MS) {
    const { request, onRecv, onClose } = client;
    client.request = (method, params): Promise<unknown> => {
      if (client.status !== 0) { this.asked(); }
      return request.call(client, method, params);
    };
    client.onRecv = (chunk): void => {
      this.silentSince = null;
      this.stop();
      onRecv.call(client, chunk);
    };
    client.onClose = (error): void => {
      this.stop();
      onClose.call(client, error);
    };
  }

  /** Throws while the server is silent. The requests already sent, or the next connection's greeting, find its return. */
  assertAnswering(): void {
    if (this.client.status !== 0 && this.silentSince !== null && Date.now() - this.silentSince >= this.refuseMs) {
      throw new ElectrumSilentError();
    }
  }

  stop(): void {
    if (this.timer) { clearTimeout(this.timer); }
    this.timer = null;
  }

  private asked(): void {
    this.silentSince ??= Date.now();
    if (this.timer) { return; }
    // One clock per connection: a new one gets its full time to answer.
    this.timer = setTimeout(() => {
      this.timer = null;
      this.report(`Electrum server silent for ${Math.round(this.dropMs / 1000)} s on an open connection; reconnecting`);
      this.client.conn?.destroy?.();
    }, this.dropMs);
    this.timer.unref?.();
  }
}
