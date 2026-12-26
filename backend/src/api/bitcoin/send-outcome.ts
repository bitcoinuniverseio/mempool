/**
 * What a failed node call means for the person who sent a transaction.
 *
 * "refused" is only ever the node's own verdict, or our own check of the bytes
 * before anything was sent. When the connection broke, the time ran out or the
 * node reported a fault of its own, the transaction may have reached the
 * network, and saying "refused" would invite a second payment.
 */
export type SendCall = 'sendrawtransaction' | 'submitpackage' | 'testmempoolaccept';
export interface SendFailure { status: 400 | 503; outcome: 'refused' | 'not-sent' | 'unclear'; error: string }

/** Core's verdicts on the transaction or its parameters, and our own input checks (-1 to -5). */
const VERDICTS = new Set([-1, -2, -3, -4, -5, -8, -22, -25, -26, -27, -32602]);

const FALLBACK: Record<SendCall, string> = {
  sendrawtransaction: 'Failed to send raw transaction',
  submitpackage: 'Failed to submit package',
  testmempoolaccept: 'Failed to test transactions',
};

/**
 * The one refusal that is good news: the transaction is already in a block.
 * Core and other callers look for "already known" in this text to tell it from
 * a payment that failed.
 */
const IN_A_BLOCK: Record<string, string | undefined> = { '-27': 'This transaction is already known. It is in a block.' };

export function nodeVerdict(error: unknown): boolean {
  return VERDICTS.has((error as { code?: unknown } | null)?.code as number);
}

/**
 * Before the call began the message is one of our own checks and says what to put
 * right. The node's words stay out of the answer.
 * @param handedOver whether the call to the node had begun when the error arose.
 */
export function describeSendFailure(error: unknown, call: SendCall, handedOver: boolean): SendFailure {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (!handedOver || nodeVerdict(error)) {
    return { status: 400, outcome: 'refused', error: message && code ? `${call} RPC error: ` + JSON.stringify({ code, message: handedOver ? IN_A_BLOCK[String(code)] : message }) : FALLBACK[call] };
  }
  if (call === 'testmempoolaccept') {
    return { status: 503, outcome: 'not-sent', error: 'The node could not check this right now. Nothing was sent. Try again.' };
  }
  // The relay turns these away before the node sees them.
  if (code === 'ERPC_HTTP' && /status 40[13]$/.test(String(message))) {
    return { status: 503, outcome: 'not-sent', error: 'This cannot be sent here right now. Nothing was sent.' };
  }
  return { status: 503, outcome: 'unclear', error: 'No clear answer from the node. This may have been sent. Look up the transaction ID before you pay again.' };
}
