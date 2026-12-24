import { IElectrumApi } from './electrum-api.interface';

/** A payment can arrive between the two questions. */
const ATTEMPTS = 3;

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
  throw limited
    ? Object.assign(new Error('The index holds more unspent outputs than it lists'), { code: 'EADDRESSSIZE' })
    : new Error('The unspent outputs do not add up to the balance');
}
