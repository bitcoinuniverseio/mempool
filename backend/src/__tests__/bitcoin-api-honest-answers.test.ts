import express from 'express';
import http from 'http';
import { AddressInfo } from 'net';
import { refuseOtherChains } from '../api/bitcoin-only';
import { calculateMempoolTxCpfp } from '../api/cpfp';
import mempool from '../api/mempool';
import miningRoutes from '../api/mining/mining-routes';
import BlocksRepository from '../repositories/BlocksRepository';
import { MempoolTransactionExtended } from '../mempool.interfaces';

let server: http.Server;
let base = '';

beforeAll(async () => {
  const app = express();
  app.use(refuseOtherChains);
  miningRoutes.initRoutes(app);
  app.get('/api/v1/blocks/tip/height', (_req, res) => { res.send('981730'); });
  app.get('/api/v1/universe/sources', (_req, res) => { res.json({ served: true }); });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));
afterEach(() => jest.restoreAllMocks());

const get = async (path: string): Promise<{ status: number; body: string }> => {
  const answer = await fetch(base + path);
  return { status: answer.status, body: await answer.text() };
};

const row = (startBlock: number | null, endBlock: number | null, blockCount: number): Record<string, unknown> =>
  ({ startBlock, endBlock, blockCount, totalReward: '45', totalFee: '5', totalTx: '9' });

describe('a Bitcoin read that names a chain', () => {
  it.each(['zcash', 'dogecoin', 'Bitcoin', ''])('refuses chain=%s instead of giving a Bitcoin height', async (chain) => {
    const answer = await get(`blocks/tip/height?chain=${chain}`);
    expect(answer.status).toBe(400);
    expect(JSON.parse(answer.body).code).toBe('chain-not-served-here');
    expect(answer.body).not.toContain('981730');
  });

  it('refuses a chain that is named twice', async () => {
    expect((await get('blocks/tip/height?chain=bitcoin&chain=zcash')).status).toBe(400);
  });

  it('answers for Bitcoin, and leaves routes that serve several chains alone', async () => {
    expect(await get('blocks/tip/height')).toEqual({ status: 200, body: '981730' });
    expect(await get('blocks/tip/height?chain=bitcoin&network=mainnet')).toEqual({ status: 200, body: '981730' });
    expect((await get('universe/sources?chain=zcash')).status).toBe(200);
  });
});

describe('reward totals', () => {
  it.each(['-1', '0', '1.5', '1e3', 'abc', '99999999'])('refuses %s before it reads anything', async (count) => {
    const read = jest.spyOn(BlocksRepository, '$getBlockStats');
    expect((await get(`mining/reward-stats/${count}`)).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
  });

  it('gives the total of an unbroken range, without a new field', async () => {
    jest.spyOn(BlocksRepository, '$getBlockStats').mockResolvedValue(row(981587, 981730, 144));
    const answer = await get('mining/reward-stats/144');
    expect(answer.status).toBe(200);
    expect(JSON.parse(answer.body)).toEqual({ startBlock: 981587, endBlock: 981730, totalReward: '45', totalFee: '5', totalTx: '9' });
  });

  it('counts the whole chain when it is shorter than asked', async () => {
    jest.spyOn(BlocksRepository, '$getBlockStats').mockResolvedValue(row(0, 99, 100));
    expect((await get('mining/reward-stats/144')).status).toBe(200);
  });

  it.each([
    ['a gap that older blocks filled', row(683521, 981730, 100000), 100000],
    ['fewer blocks than asked', row(981700, 981730, 31), 144],
    ['no block at all', row(null, null, 0), 144],
  ])('gives no total for %s', async (_name, stats, count) => {
    jest.spyOn(BlocksRepository, '$getBlockStats').mockResolvedValue(stats);
    const answer = await get(`mining/reward-stats/${count}`);
    expect(answer.status).toBe(404);
    expect(answer.body).not.toContain('totalReward');
  });
});

describe('the effective rate of a waiting transaction', () => {
  it.each([[562, 438, 0], [1057, 2120, 0], [400, 1000, 80]])('is the same before and after its relatives are read (%i WU)', (weight, fee, sigops) => {
    const adjustedVsize = Math.max(weight / 4, sigops * 5);
    const tx = {
      txid: 'a'.repeat(64), weight, fee, sigops, adjustedVsize, vin: [{ txid: 'b'.repeat(64) }], vout: [],
      effectiveFeePerVsize: fee / adjustedVsize, adjustedFeePerVsize: fee / adjustedVsize,
    } as unknown as MempoolTransactionExtended;
    // The suite's setup replaces the mempool, which has no spends here.
    (mempool as unknown as { getSpendMap: () => Map<string, string> }).getSpendMap = () => new Map();
    const info = calculateMempoolTxCpfp(tx, { [tx.txid]: tx });
    expect(info.effectiveFeePerVsize).toBe(fee / adjustedVsize);
    expect(tx.effectiveFeePerVsize).toBe(fee / adjustedVsize);
  });
});
