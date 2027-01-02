import { randomBytes } from 'crypto';
import { asksForTxidList, TxidListReader } from '../rpc-api/txid-list';

const id = (): string => randomBytes(32).toString('hex');
const read = (body: string | Buffer, size = 65536): any => {
  const bytes = Buffer.from(body as string), reader = new TxidListReader();
  for (let at = 0; at < bytes.length; at += size) {
    const part = Buffer.from(bytes.subarray(at, at + size));
    reader.push(part);
    // The socket may use its memory again.
    part.fill(0x30);
  }
  return reader.finish();
};

describe('the list of txids read while it arrives', () => {
  const txids = Array.from({ length: 300 }, id);

  test.each([1, 11, 12, 13, 66, 67, 68, 1000, 65536])('is what JSON.parse gives in parts of %i bytes', size => {
    for (const answer of [{ result: txids, error: null, id: 7 }, { result: txids.slice(0, 1), error: null, id: 7 }, { result: [], error: null, id: 7 },
      { jsonrpc: '2.0', result: txids, id: 7 }, { result: null, error: { code: -28, message: 'Verifying blocks\u2026 \u00e9' }, id: 7 },
      { result: [...txids.slice(0, 5), 'not a txid', 5, null, ...txids.slice(5, 9)], error: null, id: 7 },
      { result: [txids[0].toUpperCase(), txids[1]], error: null, id: 7 }]) {
      expect(read(JSON.stringify(answer), size)).toEqual(answer);
      expect(read(JSON.stringify(answer, null, 1), size)).toEqual(answer);
    }
  });

  test('is refused when it is cut short or damaged', () => {
    const body = JSON.stringify({ result: txids, error: null, id: 7 });
    for (const damaged of ['', body.slice(0, 5), body.slice(0, 400), body.slice(0, -1), body.replace('","', '"|"'), body + 'x']) {
      expect(() => read(damaged, 100)).toThrow(SyntaxError);
    }
  });

  test('stays right when the mempool changes completely again and again', () => {
    for (let round = 0; round < 12; round++) {
      const list = Array.from({ length: round % 2 ? 20 : 2500 }, id);
      expect(read(JSON.stringify({ result: list, error: null, id: round })).result).toEqual(list);
    }
  });

  test('is only expected from the plain form of the call', () => {
    expect([[], [false], [false, false], undefined].map(params => asksForTxidList('getrawmempool', params))).toEqual([true, true, true, true]);
    expect([[true], [false, true]].map(params => asksForTxidList('getrawmempool', params))).toEqual([false, false]);
    expect(asksForTxidList('getblock', [])).toBe(false);
  });
});
