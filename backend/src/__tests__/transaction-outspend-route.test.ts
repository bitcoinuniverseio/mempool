jest.mock('../api/websocket-handler', () => ({}));
jest.mock('../api/fee-api', () => ({}));
jest.mock('../api/mempool-blocks', () => ({}));
jest.mock('../api/bitcoin/bitcoin-api-factory', () => ({ __esModule: true, default: { $getOutspends: jest.fn() } }));
jest.mock('../api/common', () => ({ Common: {} }));
jest.mock('../api/backend-info', () => ({ getBackendInfo: jest.fn() }));
jest.mock('../api/transaction-utils', () => ({}));
jest.mock('../api/loading-indicators', () => ({}));
jest.mock('../api/blocks', () => ({ getBlocks: jest.fn() }));
jest.mock('../api/bitcoin/bitcoin-client', () => ({}));
jest.mock('../api/difficulty-adjustment', () => ({}));
jest.mock('../repositories/TransactionRepository', () => ({}));
jest.mock('../api/cpfp', () => ({}));
jest.mock('../tasks/pools-updater', () => ({}));
jest.mock('../api/chain-tips', () => ({}));

import express from 'express';
import { Server } from 'http';
import { AddressInfo } from 'net';
import config from '../config';
import bitcoinApi from '../api/bitcoin/bitcoin-api-factory';
import bitcoinRoutes from '../api/bitcoin/bitcoin.routes';

const txid = 'a'.repeat(64);
const spender = { spent: true, txid: 'b'.repeat(64), vin: 3, status: { confirmed: false } };
const backend = config.MEMPOOL.BACKEND;
let server: Server;
beforeAll(async () => {
  config.MEMPOOL.BACKEND = 'electrum';
  const app = express();
  bitcoinRoutes.initRoutes(app);
  server = await new Promise(resolve => { const started = app.listen(0, '127.0.0.1', () => resolve(started)); });
});
afterAll(async () => { config.MEMPOOL.BACKEND = backend; await new Promise(resolve => server.close(resolve)); });
beforeEach(() => jest.mocked(bitcoinApi.$getOutspends).mockReset().mockResolvedValue([{ spent: false }, spender, { spent: true }] as any));
const get = async (path: string): Promise<{ status: number; body: any }> => {
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${config.MEMPOOL.API_URL_PREFIX}tx/${path}`);
  const text = await response.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* A plain text error. */ }
  return { status: response.status, body };
};

it('answers for one output exactly as the full list does', async () => {
  expect(await get(`${txid}/outspend/0`)).toEqual({ status: 200, body: { spent: false } });
  expect(await get(`${txid}/outspend/1`)).toEqual({ status: 200, body: spender });
  // Spent, by a transaction the sources could not name.
  expect(await get(`${txid}/outspend/2`)).toEqual({ status: 200, body: { spent: true } });
});
it('never answers "unspent" when the node cannot be read', async () => {
  jest.mocked(bitcoinApi.$getOutspends).mockRejectedValue(new Error('node down'));
  const { status, body } = await get(`${txid}/outspend/0`);
  expect(status).toBe(503);
  expect(JSON.stringify(body)).not.toContain('"spent"');
});
it('refuses an output the transaction does not have, and a malformed one', async () => {
  expect((await get(`${txid}/outspend/3`)).status).toBe(404);
  for (const path of [`${txid}/outspend/-1`, `${txid}/outspend/01`, `${txid}/outspend/x`, 'abc/outspend/0']) { expect((await get(path)).status).toBe(400); }
});
