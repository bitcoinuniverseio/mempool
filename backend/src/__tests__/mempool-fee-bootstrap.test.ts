import { isolatedBackend, defaultMock } from '../../test-support/isolated-backend-helper';
import * as prevoutReads from '../api/bitcoin/prevout-reads';

function fixture(client: unknown) {
  const Api = isolatedBackend('api/bitcoin/bitcoin-api.ts', {
    './prevout-reads': prevoutReads,
    '../mempool': defaultMock({ isInSync: () => false }),
  }).default;
  const api = new Api(client);
  return (id: string) => api.$appendMempoolFeeData({ txid: id, fee: 0 });
}

// Cold reads used to share one request for the whole detailed mempool. That is tens of megabytes from a node that is
// already busy, so each fee is now its own small read and the whole mempool is never asked for.
test('eight cold transaction reads take one exact entry each and never the whole detailed mempool', async () => {
  const client = { getRawMemPool: jest.fn(), getMempoolEntry: jest.fn(async (txid: string) => ({ fees: { base: (Number(txid) + 1) / 1e6 } })) };
  const read = fixture(client), ids = Array.from({ length: 8 }, (_, n) => String(n));
  expect((await Promise.all(ids.map(read))).map(tx => tx.fee)).toEqual(ids.map(id => (Number(id) + 1) * 100));
  expect(client.getMempoolEntry.mock.calls).toEqual(ids.map(id => [id]));
  expect(client.getRawMemPool).not.toHaveBeenCalled();
});

test('later reads and retries stay exact entry reads as well', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1000000);
  const client = { getRawMemPool: jest.fn().mockRejectedValue(new Error('controlled response limit')), getMempoolEntry: jest.fn().mockResolvedValue({ fees: { base: 0.000002 } }) };
  try {
    const read = fixture(client);
    expect((await Promise.all(Array.from({ length: 8 }, (_, n) => read(String(n))))).map(tx => tx.fee)).toEqual(Array(8).fill(200));
    expect((await read('later')).fee).toBe(200);
    expect(client.getMempoolEntry).toHaveBeenCalledTimes(9);
    now.mockReturnValue(1030001);
    expect((await read('retry')).fee).toBe(200);
    expect(client.getMempoolEntry).toHaveBeenCalledTimes(10);
    expect(client.getRawMemPool).not.toHaveBeenCalled();
  } finally { now.mockRestore(); }
});

test('failed exact entry reads remain failures rather than fabricated zero fees', async () => {
  const failure = new Error('entry unavailable');
  const client = { getRawMemPool: jest.fn().mockRejectedValue(new Error('bulk unavailable')), getMempoolEntry: jest.fn().mockRejectedValue(failure) };
  await expect(fixture(client)('missing')).rejects.toBe(failure);
});
