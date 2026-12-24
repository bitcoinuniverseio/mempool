import { IElectrumApi } from './electrum-api.interface';

/** A payment can arrive between the two questions. */
const ATTEMPTS = 3;
/** JSON-RPC: the server does not know this method. */
const UNKNOWN_METHOD = -32601;
const tooLarge = (): Error => Object.assign(new Error('The index holds more for this script than it lists'), { code: 'EADDRESSSIZE' });

/**
 * The unspent outputs of a script, only when they add up to its balance.
 *
 * Fulcrum does not report that a script has more outputs than its limit
 * (`max_history`, 125,000). It answers successfully, with an empty list and with
 * the balance it had counted until then. Passed on, an address full of money
 * would look empty. The two answers differ in that case, so they are compared.
 *
 * A balance of zero on its own is never taken as proof of an empty script: the
 * list decides, and the balance can only contradict it.
 *
 * @asyncUnsafe The caller handles rejection.
 */
export async function readCompleteUnspent(
  list: () => Promise<IElectrumApi.ScriptHashUtxos[]>,
  balance: () => Promise<IElectrumApi.ScriptHashBalance>,
): Promise<IElectrumApi.ScriptHashUtxos[]> {
  let limited = false;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const rows = await list();
    const { confirmed, unconfirmed } = await balance();
    if (!Number.isSafeInteger(confirmed) || !Number.isSafeInteger(unconfirmed)) {
      throw new Error('Electrum returned an inexact balance');
    }
    if (rows.reduce((sum, row) => sum + row.value, 0) === confirmed + unconfirmed) {
      return rows;
    }
    limited = confirmed > 0 && !rows.some(row => row.height > 0);
  }
  throw limited ? tooLarge() : new Error('The unspent outputs do not add up to the balance');
}

/**
 * The history of a script. An empty one counts only when the index knows no
 * first payment either: above its limit Fulcrum answers with an empty history,
 * and not with an error.
 *
 * Only Fulcrum hides the limit, and it knows `get_first_use`. A server that does
 * not know that question reports a history that is too long itself.
 *
 * @asyncUnsafe The caller handles rejection.
 */
export async function readCompleteHistory(
  list: () => Promise<IElectrumApi.ScriptHashHistory[]>,
  firstUse: () => Promise<unknown>,
): Promise<IElectrumApi.ScriptHashHistory[]> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const history = await list();
    if (!Array.isArray(history) || history.length) {
      return history;
    }
    try {
      // The client library hands over the whole message when the result is null.
      const first = await firstUse() as { tx_hash?: unknown } | null;
      if (typeof first?.tx_hash !== 'string') {
        return history;
      }
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === UNKNOWN_METHOD) {
        return history;
      }
      throw error;
    }
  }
  throw tooLarge();
}
