import BitcoindElectrsApi from '../api/bitcoin/electrum-api';
import { addressBitcoinClient } from '../api/bitcoin/bitcoin-client';
import { verifyAddressSource } from '../api/bitcoin/address-source-checkpoint';
import { classifyAddressError } from '../api/bitcoin/address-errors';
import Client from '@mempool/electrum-client';

jest.mock('@mempool/electrum-client', () => jest.fn());
jest.mock('../api/bitcoin/bitcoin-api', () => ({ __esModule: true, default: class {} }));
jest.mock('../api/bitcoin/bitcoin-client', () => ({ addressBitcoinClient: { validateAddress: jest.fn(), rpc: { call: jest.fn() } } }));
jest.mock('../api/bitcoin/address-source-checkpoint', () => ({ verifyAddressSource: jest.fn() }));
jest.mock('../api/memory-cache', () => ({ __esModule: true, default: { get: () => null, set: () => undefined } }));
jest.mock('../logger', () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn(), err: jest.fn(), debug: jest.fn() } }));
jest.mock('../config', () => ({ __esModule: true, default: { MEMPOOL: { NETWORK: 'mainnet' }, ELECTRUM: { HOST: '127.0.0.1', PORT: 50011 }, ESPLORA: { MAX_BEHIND_TIP: 2 } } }));

const proof = { blockHeight: 100, blockHash: 'a'.repeat(64), genesisHash: 'c'.repeat(64), network: 'mainnet', signetChallenge: null, verifiedAt: '' };
const ADDRESS = 'an-address', TXID = 'b'.repeat(64);
const outcome = (read: Promise<unknown>): Promise<unknown> => read.then(value => value, error => classifyAddressError(error));

/** Fulcrum answers an empty history, without an error, above 125,000 entries. */
describe.each([
  ['the summary of an address', (api: any) => api.$getAddress(ADDRESS).then((value: any) => value.chain_stats.tx_count)],
  ['the payments of an address', (api: any) => api.$getAddressTransactions(ADDRESS, '').then((rows: any[]) => rows.length)],
  ['the payments of a script', (api: any) => api.$getScriptHashTransactions('d'.repeat(64)).then((rows: any[]) => rows.length)],
])('an empty history in %s', (_, read) => {
  let api: any, history: jest.Mock, firstUse: jest.Mock;
  beforeEach(() => {
    history = jest.fn(async () => []); firstUse = jest.fn(async () => ({ id: 7, jsonrpc: '2.0', result: null }));
    (Client as unknown as jest.Mock).mockImplementation(() => ({ initElectrum: () => Promise.resolve(), blockchainScripthash_getHistory: history,
      request: (method: string) => method === 'blockchain.scripthash.get_history' ? history() : method === 'blockchain.scripthash.get_first_use' ? firstUse()
        : method === 'blockchain.scripthash.get_balance' ? Promise.resolve({ confirmed: 0, unconfirmed: 0 }) : method === 'blockchain.headers.subscribe' ? Promise.resolve({ height: 100, hex: '00'.repeat(80) }) : Promise.reject(new Error(method)) }));
    (addressBitcoinClient.validateAddress as jest.Mock).mockResolvedValue({ isvalid: true, scriptPubKey: '51' });
    (addressBitcoinClient.rpc.call as jest.Mock).mockImplementation(async (method: string) => method === 'validateaddress' ? { isvalid: true, scriptPubKey: '51' } : null);
    (verifyAddressSource as jest.Mock).mockResolvedValue(proof);
    api = new BitcoindElectrsApi({}); api.$getIndexedTip = async (): Promise<number> => 100;
  });

  it('is empty when the index knows no first payment', async () => { expect(await outcome(read(api))).toBe(0); });
  it('is too large when the index knows a first payment, even with a zero balance', async () => {
    firstUse.mockImplementation(async () => ({ tx_hash: TXID, height: 5, block_height: 5 }));
    expect(await outcome(read(api))).toBe('address-history-too-large');
  });
  it('is unknown when the question for the first payment fails', async () => {
    firstUse.mockImplementation(async () => { throw Object.assign(new Error('gone'), { code: 'ECONNRESET' }); });
    expect(await outcome(read(api))).toBe('upstream-unavailable');
  });
  it('stays empty at an index that does not know the question, because only Fulcrum hides its limit', async () => {
    firstUse.mockImplementation(async () => { throw { code: -32601, message: 'Unsupported request' }; });
    expect(await outcome(read(api))).toBe(0);
  });
});
