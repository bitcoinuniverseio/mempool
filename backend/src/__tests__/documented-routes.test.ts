jest.mock('../api/websocket-handler', () => ({}));
jest.mock('../api/fee-api', () => ({}));
jest.mock('../api/mempool-blocks', () => ({}));
jest.mock('../api/mempool', () => ({}));
jest.mock('../api/rbf-cache', () => ({}));
jest.mock('../api/bitcoin/bitcoin-api-factory', () => ({ __esModule: true, default: { $getAddressTransactionsPart: jest.fn() }, bitcoinCoreApi: {} }));
jest.mock('../api/common', () => ({ Common: { indexingEnabled: () => true, isLiquid: () => false } }));
jest.mock('../api/backend-info', () => ({}));
jest.mock('../api/transaction-utils', () => ({ $getTransactionExtended: jest.fn() }));
jest.mock('../api/loading-indicators', () => ({}));
jest.mock('../api/blocks', () => ({}));
jest.mock('../api/bitcoin/bitcoin-client', () => ({}));
jest.mock('../api/difficulty-adjustment', () => ({}));
jest.mock('../repositories/TransactionRepository', () => ({}));
jest.mock('../api/cpfp', () => ({}));
jest.mock('../tasks/pools-updater', () => ({}));
jest.mock('../api/chain-tips', () => ({}));
const generate = jest.fn();
jest.mock('../api/intelligence/verification/spv-proof', () => ({ SpvProofReader: jest.fn(() => ({ generate })) }));
import express from 'express';
import http from 'http';
import routes from '../api/bitcoin/bitcoin.routes';
import config from '../config';
import api from '../api/bitcoin/bitcoin-api-factory';
import transactionUtils from '../api/transaction-utils';
import { VerificationEvidenceError } from '../api/intelligence/verification/verification-errors';

const txid = 'ab'.repeat(32), blockHash = '00'.repeat(4) + 'cd'.repeat(28), address = '1wiz18xYmhRX6xStj2b9t1rwWX4GKUgpv';
const part = api.$getAddressTransactionsPart as jest.Mock, lookup = transactionUtils.$getTransactionExtended as jest.Mock;
const oldBackend = config.MEMPOOL.BACKEND;
let server: http.Server, origin: string;
beforeAll(async () => {
  config.MEMPOOL.BACKEND = 'electrum';
  const app = express(); routes.initRoutes(app);
  server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port + config.MEMPOOL.API_URL_PREFIX;
});
afterAll(async () => { config.MEMPOOL.BACKEND = oldBackend; await new Promise<void>(resolve => server.close(() => resolve())); });
beforeEach(() => jest.resetAllMocks());
beforeEach(() => { (jest.requireMock('../api/intelligence/verification/spv-proof').SpvProofReader as jest.Mock).mockImplementation(() => ({ generate })); });

describe('address history in two parts', () => {
  test.each([['chain', 'txs/chain', ''], ['chain', 'txs/chain/' + txid.toUpperCase(), txid], ['mempool', 'txs/mempool', '']])('%s from %s', async (kind, path, cursor) => {
    part.mockResolvedValue([{ txid }]);
    const answer = await fetch(`${origin}address/${address}/${path}`);
    expect([answer.status, await answer.json()]).toEqual([200, [{ txid }]]);
    expect(part).toHaveBeenCalledWith(address, kind, cursor, expect.any(AbortSignal));
  });
  test('asks nothing for a malformed address or cursor', async () => {
    expect((await fetch(`${origin}address/not-an-address/txs/chain`)).status).toBe(400);
    expect((await fetch(`${origin}address/${address}/txs/chain/12`)).status).toBe(400);
    expect(part).not.toHaveBeenCalled();
  });
  test('a failed read never looks like an address without payments', async () => {
    part.mockRejectedValue(Object.assign(new Error('Address HTTP timeout or cancellation'), { code: 'ETIMEDOUT' }));
    const answer = await fetch(`${origin}address/${address}/txs/mempool`);
    expect(answer.status).toBeGreaterThanOrEqual(500); expect(await answer.text()).not.toBe('[]');
  });
});

describe('merkleblock proof', () => {
  const ask = (): Promise<Response> => fetch(`${origin}tx/${txid}/merkleblock-proof`);
  test('hands out the checked proof as plain text', async () => {
    lookup.mockResolvedValue({ status: { confirmed: true, block_hash: blockHash } }); generate.mockResolvedValue({ is_valid: true, proof_hex: '0300ab' });
    const answer = await ask();
    expect([answer.status, answer.headers.get('content-type'), await answer.text()]).toEqual([200, 'text/plain; charset=utf-8', '0300ab']);
    expect(generate).toHaveBeenCalledWith({ txid, block_hash: blockHash });
  });
  test('says that a waiting payment has none yet', async () => {
    lookup.mockResolvedValue({ status: { confirmed: false } });
    expect((await ask()).status).toBe(404); expect(generate).not.toHaveBeenCalled();
  });
  test.each([['a proof that does not fit', () => generate.mockResolvedValue({ is_valid: false, error: 'x' })],
    ['a node that cannot answer', () => generate.mockRejectedValue(new VerificationEvidenceError('unavailable-bitcoin-reader', 'x'))]])('is unavailable, not missing, with %s', async (_, prepare) => {
    lookup.mockResolvedValue({ status: { confirmed: true, block_hash: blockHash } }); prepare();
    const answer = await ask(); expect(answer.status).toBe(503); expect(await answer.text()).not.toContain('0300ab');
  });
  test('an unknown payment is missing, a failed lookup is not', async () => {
    lookup.mockRejectedValueOnce(Object.assign(new Error('No such mempool or blockchain transaction'), { code: -5 })); expect((await ask()).status).toBe(404);
    lookup.mockRejectedValueOnce(new Error('connect ECONNREFUSED')); expect((await ask()).status).toBe(503);
  });
});
