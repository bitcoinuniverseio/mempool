/** Decimal URL integer; no partial parsing, signs, fractions or unsafe values. */
export function readUnsignedInteger(value: unknown, maximum = Number.MAX_SAFE_INTEGER): number | null {
  if (typeof value !== 'string' || !/^[0-9]{1,16}$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number <= maximum ? number : null;
}

function errorText(error: unknown): string {
  if (!error) return '';
  if (error instanceof Error) return error.message || '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object') {
    const record = error as Record<string, unknown>;
    if (typeof record.message === 'string') return record.message;
    try { return JSON.stringify(error); } catch { return String(error); }
  }
  return String(error);
}

export function sourceNotFound(error: any): boolean {
  const msg = errorText(error).toLowerCase();
  const code = typeof error?.code === 'number' ? error.code : null;
  return error?.response?.status === 404
    || code === -5
    || code === -8
    || msg.includes('block not found')
    || msg.includes('block height out of range')
    || msg.includes('out of range')
    || msg.includes('no such mempool or blockchain transaction')
    || msg.includes('no such transaction')
    || msg.includes('transaction not found')
    || msg.includes('missing transaction');
}
