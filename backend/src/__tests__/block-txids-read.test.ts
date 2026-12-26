import { isolatedBackend, defaultMock, quietLogger } from '../../test-support/isolated-backend-helper';
import * as prevoutReads from '../api/bitcoin/prevout-reads';

const hash = (n: number): string => String(n).padStart(64, '0');
const blockOf = (id: string, tx: unknown[] = ['a', 'b']) => ({ hash: id, height: 5, confirmations: 3, version: 2, time: 1, bits: '1d00ffff', nonce: 0,
  difficulty: 1, merkleroot: '', nTx: tx.length, size: 1, weight: 4, previousblockhash: '', mediantime: 1, tx });

function fixture(answer: (id: string) => unknown = blockOf) {
  const Api = isolatedBackend('api/bitcoin/bitcoin-api.ts', {
    './prevout-reads': prevoutReads, '../blocks': defaultMock({ getBlocks: () => [] }), '../../logger': quietLogger,
    '../../config': defaultMock({ CORE_RPC: {}, ESPLORA: {} }),
  }).default;
  const getBlock = jest.fn(async (id: string) => answer(id));
  return { api: new Api({ getBlock }), getBlock };
}

afterEach(() => jest.restoreAllMocks());

test('the IDs that came with a block need no second read', async () => {
  const { api, getBlock } = fixture();
  expect(await api.$getBlock(hash(1))).toMatchObject({ id: hash(1), tx_count: 2, stale: false });
  expect(await api.$getTxIdsForBlock(hash(1))).toEqual(['a', 'b']);
  expect(getBlock).toHaveBeenCalledTimes(1);
});

test('a list is handed out once, and IDs without a block read still ask the node', async () => {
  const { api, getBlock } = fixture();
  await api.$getBlock(hash(1));
  await api.$getTxIdsForBlock(hash(1));
  expect(await api.$getTxIdsForBlock(hash(1))).toEqual(['a', 'b']);
  expect(await api.$getTxIdsForBlock(hash(2))).toEqual(['a', 'b']);
  expect(getBlock.mock.calls.map(call => call[0])).toEqual([hash(1), hash(1), hash(2)]);
});

test('an old list and one of many blocks ago are not kept', async () => {
  const { api, getBlock } = fixture();
  let now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  await api.$getBlock(hash(1));
  now += 30_000;
  await api.$getTxIdsForBlock(hash(1));
  expect(getBlock).toHaveBeenCalledTimes(2);
  for (let n = 1; n <= 9; n++) { await api.$getBlock(hash(n)); }
  getBlock.mockClear();
  await api.$getTxIdsForBlock(hash(1));
  await api.$getTxIdsForBlock(hash(2));
  expect(getBlock.mock.calls.map(call => call[0])).toEqual([hash(1)]);
});

test.each([
  ['another block', () => blockOf(hash(9))],
  ['a list shorter than the block says', () => ({ ...blockOf(hash(1)), nTx: 3 })],
  ['no list', () => ({ ...blockOf(hash(1)), tx: undefined })],
])('keeps nothing from an answer with %s', async (_name, answer) => {
  const { api, getBlock } = fixture(answer);
  await api.$getBlock(hash(1));
  await api.$getTxIdsForBlock(hash(1)).catch(() => undefined);
  expect(getBlock).toHaveBeenCalledTimes(2);
});

test('a failed block read fails and leaves no list', async () => {
  const { api } = fixture(() => { throw new Error('node'); });
  await expect(api.$getBlock(hash(1))).rejects.toThrow('node');
  await expect(api.$getTxIdsForBlock(hash(1))).rejects.toThrow('node');
});
