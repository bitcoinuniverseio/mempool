/**
 * What a failed send means for the person who pressed Send.
 *
 * Only the node can refuse a transaction, and only with one of the codes in
 * VERDICTS. A broken connection, a timeout or a gateway error says nothing
 * about the payment: it may already be on its way. Calling that "failed" invites
 * a second payment, so everything without a clear verdict is "unknown".
 */
export interface SendOutcome {
  kind: 'refused' | 'not-sent' | 'unknown' | 'confirmed' | 'waiting';
  title: string;
  text: string;
  /** Transactions to look up, when that is the next step. */
  txids: string[];
}

/** Turned away before any node was asked. Not 404 or 405: a proxy can answer those after passing the payment on. */
const NEVER_REACHED = new Set([401, 403, 413, 414, 415, 429]);

/**
 * The node's codes that are a verdict on the transaction, as in the backend's own
 * send-outcome.ts. Others, such as -32603 (a fault inside the node) or -28 (still
 * starting), say nothing about the payment.
 */
const VERDICTS = new Set(['-1', '-2', '-3', '-4', '-5', '-8', '-22', '-25', '-26', '-27', '-32602']);

const REASONS: Record<string, string> = {
  '-1': 'This is not a complete signed transaction. Copy it again.',
  '-2': 'This is not a complete signed transaction. Copy it again.',
  '-22': 'This is not a complete signed transaction. Copy it again.',
  '-25': 'The fee, or the amount it destroys, is far too high.',
  '-26': 'The network refused it. The fee may be too low, or its coins are already being spent.',
};

const MESSAGES: [RegExp, string][] = [
  [/decode failed/i, REASONS['-22']],
  [/min relay fee|mempool min fee|insufficient fee/i, 'The fee is too low. Raise it and sign again.'],
  [/non-?final/i, 'It cannot be sent yet. It is locked until later.'],
  [/conflict/i, 'Its coins are already being spent by another payment.'],
];

export function sendOutcome(error: unknown, known: readonly string[] = []): SendOutcome {
  const { status, error: raw } = (error ?? {}) as { status?: number; error?: unknown };
  let body = raw as { error?: unknown; outcome?: unknown; txids?: unknown } | string | undefined;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { /* Plain text is read below. */ } }
  const fields = body && typeof body === 'object' ? body : {};
  const words = String(typeof body === 'string' ? body : fields.error ?? '').replace(/\\/g, '');
  const code = words.match(/"code"\s*:\s*(-\d+)/)?.[1];
  const named = (Array.isArray(fields.txids) ? fields.txids : []).filter(id => /^[0-9a-f]{64}$/.test(id));
  const txids = named.length ? named : [...known];

  if (fields.outcome === 'not-sent' || NEVER_REACHED.has(status)) {
    return { kind: 'not-sent', title: 'Nothing was sent', text: 'Try again in a moment.', txids: [] };
  }
  if (status === 400 && fields.outcome !== 'unclear' && VERDICTS.has(code)) {
    if (code === '-27') { return { kind: 'confirmed', title: 'Already confirmed', text: 'This payment is in a block.', txids }; }
    if (/already-(in-mempool|known)/i.test(words)) { return { kind: 'waiting', title: 'Already sent', text: 'It is waiting for a block.', txids }; }
    // Coins also read as spent when this very payment went through earlier.
    if (/missingorspent/i.test(words) || (code === '-25' && !/exceed/i.test(words))) {
      return { kind: 'refused', title: 'Not sent this time', text: (/missingorspent/i.test(words) ? 'Its coins are missing or already spent.' : 'Its coins are missing or already spent, or its fee is far too high.') + ' If you sent it before, check that first.', txids };
    }
    const text = MESSAGES.find(([pattern]) => pattern.test(words))?.[1] ?? REASONS[code] ?? 'The node refused it. Check the transaction.';
    return { kind: 'refused', title: 'Not sent', text, txids: [] };
  }
  return { kind: 'unknown', title: 'This may have been sent', text: 'Check it before you pay again.', txids };
}

/** The IDs of raw transactions, worked out on this device. Empty when one cannot be read. */
export async function idsOf(hexes: readonly string[], network: string): Promise<string[]> {
  try {
    const { decodeRawTransaction } = await import('@app/shared/transaction-codec.utils');
    return hexes.map(hex => decodeRawTransaction(hex, network).tx.txid).filter(id => /^[0-9a-f]{64}$/.test(id));
  } catch { return []; }
}
