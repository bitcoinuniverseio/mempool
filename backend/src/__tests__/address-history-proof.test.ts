import { createHash } from 'crypto';
import http from 'http';
import { AddressInfo } from 'net';
import Client from '@mempool/electrum-client';
import config from '../config';
import { AddressHistoryProof, HistoryPoint, HistoryProbe } from '../api/bitcoin/address-history-proof';
import { ChainSourceIdentity } from '../api/bitcoin/chain-source-identity';
import BitcoindElectrsApi from '../api/bitcoin/electrum-api';

jest.mock('@mempool/electrum-client', () => jest.fn());
jest.mock('../api/bitcoin/bitcoin-api', () => ({ __esModule: true, default: class {} }));
jest.mock('../api/bitcoin/bitcoin-client', () => ({ __esModule: true, default: {}, addressBitcoinClient: {} }));
jest.mock('../logger', () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn(), err: jest.fn(), debug: jest.fn() } }));

/** Block hashes and transaction ids of one branch, so a reorganisation gives different ones. */
const id = (text: string): string => createHash('sha256').update(text).digest('hex');
const blockHash = (height: number, branch = 'a'): string => id(`${height}${branch}`);
const txidsOf = (hash: string): string[] => [0, 1, 2, 3, 4].map(position => id(`${hash}${position}`));
const point = (height: number, branch = 'a'): HistoryPoint => ({ height, blockHash: blockHash(height, branch) });

/** A node with headers up to `tip`, and an index that has written history up to `written`. */
function world(tip: number, written: number) {
  const state = { tip, written, forkAt: Infinity, busy: new Set<string>(), calls: [] as string[] };
  const at = (height: number): string => blockHash(height, height >= state.forkAt ? 'b' : 'a');
  const core = async (method: string, params: any[]): Promise<any> => {
    state.calls.push(method);
    if (method === 'getblockchaininfo') { return { chain: 'main', blocks: state.tip, bestblockhash: at(state.tip), initialblockdownload: false }; }
    if (method === 'getblockhash') { return at(params[0]); }
    if (method === 'getblock') {
      const height = [...Array(state.tip + 1).keys()].find(candidate => at(candidate) === params[0])!;
      return { hash: params[0], height, previousblockhash: at(height - 1), tx: txidsOf(params[0]) };
    }
    return { txid: params[0], blockhash: params[2], vout: [
      { scriptPubKey: { type: 'nulldata', hex: '6a00' } },
      { scriptPubKey: { address: `paid-by-${params[0]}`, hex: '0014' + params[0].slice(0, 40) } },
    ] };
  };
  const lookup = async (probe: HistoryProbe): Promise<boolean> => {
    if (state.busy.has(probe.txid)) { throw new Error('history too large'); }
    return probe.height <= state.written && at(probe.height) === probe.blockHash;
  };
  return { state, core, lookup, at };
}
const prove = (w: ReturnType<typeof world>, proof = new AddressHistoryProof(), tip = { height: w.state.tip, blockHash: w.at(w.state.tip) }) =>
  proof.prove(tip, w.core, w.lookup, new AbortController().signal);

describe('how far address history is written', () => {
  it('names the tip once its history is written', async () => {
    expect(await prove(world(100, 100))).toEqual(point(100));
  });
  it('names the last written block while the index only has the newer headers', async () => {
    expect(await prove(world(100, 98))).toEqual(point(98));
  });
  it('claims nothing when the gap is deeper than it looks', async () => {
    expect(await prove(world(100, 90))).toBeNull();
  });
  it('keeps an older proof through a stall, and moves on when the index does', async () => {
    const w = world(100, 100), proof = new AddressHistoryProof();
    await prove(w, proof);
    w.state.tip = 110;
    expect(await prove(w, proof)).toEqual(point(100));
    w.state.written = 110;
    expect(await prove(w, proof)).toEqual(point(110));
  });
  it('drops a proof for a block that left the active chain', async () => {
    const w = world(100, 100), proof = new AddressHistoryProof();
    await prove(w, proof);
    w.state.forkAt = 99; w.state.tip = 101; w.state.written = 98;
    expect(await prove(w, proof)).toBeNull();
    w.state.written = 100;
    expect(await prove(w, proof)).toEqual(point(100, 'b'));
  });
  it('asks the node once per block, not once per request', async () => {
    const w = world(100, 100), proof = new AddressHistoryProof();
    await prove(w, proof);
    const before = w.state.calls.length;
    await prove(w, proof);
    expect(w.state.calls).toHaveLength(before);
  });
  it('tries another transaction when an address is too busy, and claims nothing when all are', async () => {
    const w = world(100, 100), txids = txidsOf(blockHash(100));
    w.state.busy = new Set([txids[4], txids[2]]);
    expect(await prove(w)).toEqual(point(100));
    w.state.busy = new Set([100, 99, 98].flatMap(height => txidsOf(blockHash(height))));
    expect(await prove(w)).toBeNull();
  });
});

describe('the source check', () => {
  const network = config.MEMPOOL.NETWORK;
  beforeEach(() => { config.MEMPOOL.NETWORK = 'mainnet'; });
  afterEach(() => { config.MEMPOOL.NETWORK = network; });
  const observe = (w: ReturnType<typeof world>, history: unknown, budget = 3000) => new ChainSourceIdentity({
    index: () => ({ selector: {}, tip: async () => w.state.tip, hash: async (height: number) => w.at(height), ...(history ? { history: history as any } : {}) }),
    releaseSha: () => 'a'.repeat(40), core: { rpc: { call: w.core } },
  }, budget).observe();

  it('reports the header tip and the written history as two separate blocks', async () => {
    const w = world(100, 98), result = await observe(w, w.lookup);
    expect(result.checkpoint).toEqual({ heightAtomic: '100', blockHash: blockHash(100) });
    expect(result.addressHistory).toEqual({ heightAtomic: '98', blockHash: blockHash(98) });
  });
  it.each([
    ['the index cannot be asked', undefined],
    ['every read fails', async () => { throw new Error('down'); }],
    ['a read never ends', () => new Promise(() => undefined)],
  ])('still answers, without a history claim, when %s', async (_name, history) => {
    const result = await observe(world(100, 100), history, 900);
    expect(result.checkpoint.heightAtomic).toBe('100');
    expect(result.addressHistory).toBeNull();
  });
});

describe('the connections address reads use', () => {
  const probe: HistoryProbe = { ...point(100), txid: id('paid'), address: 'bc1qexample', scriptPubKey: '0014' + 'ab'.repeat(20) };
  const signal = new AbortController().signal;
  const confirmed = { txid: probe.txid, status: { confirmed: true, block_height: 100, block_hash: probe.blockHash } };
  const previous = config.ELECTRUM.ADDRESS_HTTP_URL;
  afterEach(() => { if (previous === undefined) { delete config.ELECTRUM.ADDRESS_HTTP_URL; } else { config.ELECTRUM.ADDRESS_HTTP_URL = previous; } });

  async function has(electrum: unknown, httpRows?: unknown): Promise<boolean> {
    const request = jest.fn(async () => electrum);
    (Client as unknown as jest.Mock).mockImplementation(() => ({ initElectrum: () => Promise.resolve(), request }));
    let server: http.Server | undefined, path = '';
    if (httpRows === undefined) { delete config.ELECTRUM.ADDRESS_HTTP_URL; }
    else {
      server = http.createServer((req, res) => { path = req.url!; res.end(JSON.stringify(httpRows)); });
      await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
      config.ELECTRUM.ADDRESS_HTTP_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    }
    try {
      const answer = await new BitcoindElectrsApi({}).$hasIndexedHistory(probe, signal);
      if (server) { expect(path).toBe('/address/bc1qexample/txs/chain?max_txs=25'); }
      return answer;
    } finally { server?.closeAllConnections(); server?.close(); }
  }

  it('accepts a transaction the index itself lists at that height', async () => {
    expect(await has([{ tx_hash: probe.txid, height: 100 }])).toBe(true);
  });
  it.each([0, -1, 99])('does not accept one the index lists at height %s', async height => {
    expect(await has([{ tx_hash: probe.txid, height }])).toBe(false);
  });
  it('needs both connections to agree when history has its own', async () => {
    const row = [{ tx_hash: probe.txid, height: 100 }];
    expect(await has(row, [confirmed])).toBe(true);
    expect(await has(row, [])).toBe(false);
    expect(await has([], [confirmed])).toBe(false);
    expect(await has(row, [{ ...confirmed, status: { confirmed: false } }])).toBe(false);
    expect(await has(row, [{ ...confirmed, status: { ...confirmed.status, block_hash: 'f'.repeat(64) } }])).toBe(false);
  });
  it('cannot say when the index does not answer with a list', async () => {
    await expect(has(null)).rejects.toThrow('Invalid indexed address history');
  });
});
