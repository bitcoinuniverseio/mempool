import http from 'http';
import net from 'net';
import config from '../config';
import BitcoindElectrsApi from '../api/bitcoin/electrum-api';
import { addressBitcoinClient } from '../api/bitcoin/bitcoin-client';
import { addressReadAdmission } from '../api/bitcoin/address-read-admission';
import { classifyAddressError } from '../api/bitcoin/address-errors';

jest.mock('../api/bitcoin/bitcoin-api', () => ({ __esModule: true, default: class {} }));
jest.mock('../api/bitcoin/bitcoin-client', () => ({ addressBitcoinClient: { rpc: { call: jest.fn() } } }));
// Same rules, shorter waits: refuse after 0.3 s of silence, drop the connection after 2 s.
jest.mock('../api/bitcoin/electrum-silence', () => {
  const actual = jest.requireActual('../api/bitcoin/electrum-silence');
  return { ...actual, ElectrumSilence: class extends actual.ElectrumSilence {
    constructor(client: unknown, report: unknown) { super(client, report, 300, 2000); }
  } };
});
jest.mock('../logger', () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn(), err: jest.fn(), debug: jest.fn() } }));
jest.mock('../config', () => ({ __esModule: true, default: { MEMPOOL: { NETWORK: 'mainnet' },
  ELECTRUM: { ADDRESS_HTTP_URL: '', HOST: '127.0.0.1', PORT: 0, TLS_ENABLED: false }, ESPLORA: { MAX_BEHIND_TIP: 2 } } }));

const hash = (height: number): string => height.toString(16).padStart(64, '0');
const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
const listen = (server: net.Server): Promise<number> => new Promise(resolve =>
  server.listen(0, '127.0.0.1', () => resolve((server.address() as net.AddressInfo).port)));

/** Speaks enough Electrum to answer, to freeze, and to lose what it was asked. */
class FakeFulcrum {
  frozen = false; connections = 0; asked = 0; confirmed = 100;
  private held: Array<() => void> = [];
  private readonly deaf = new WeakSet<net.Socket>();
  private readonly sockets = new Set<net.Socket>();
  readonly server = net.createServer(socket => {
    this.connections++; this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket)); socket.on('error', () => undefined);
    let buffer = '';
    socket.on('data', chunk => {
      buffer += chunk;
      const lines = buffer.split('\n'); buffer = lines.pop() ?? '';
      for (const line of lines) {
        const { id, method } = JSON.parse(line); this.asked++;
        const answer = (): void => { if (!socket.destroyed && !this.deaf.has(socket)) {
          socket.write(JSON.stringify({ jsonrpc: '2.0', id, result: method === 'server.version' ? ['Fake', '1.4'] : { confirmed: this.confirmed, unconfirmed: 0 } }) + '\n'); } };
        if (this.frozen) { this.held.push(answer); } else { answer(); }
      }
    });
  });
  thaw(): void { this.frozen = false; this.held.splice(0).forEach(answer => answer()); }
  /** The far end restarted behind a tunnel: this socket stays open and silent. */
  restartBehindTunnel(): void { this.sockets.forEach(socket => this.deaf.add(socket)); this.held = []; this.frozen = false; }
  async close(): Promise<void> { this.sockets.forEach(socket => socket.destroy()); await new Promise(resolve => this.server.close(resolve)); }
}

const summary = (address: string): string => JSON.stringify({ address,
  chain_stats: { funded_txo_count: 1, funded_txo_sum: 100, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 1 },
  mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 } });

describe('address reads while the Electrum server hangs', () => {
  let fulcrum: FakeFulcrum, electrs: http.Server, api: BitcoindElectrsApi, count = 0;

  // A caller gives up after a second, except where a test says otherwise.
  const read = (patience = 1000): Promise<string> => addressReadAdmission.run(() => api.$getAddress('address' + count++, AbortSignal.timeout(patience)))
    .then(value => 'balance ' + value.chain_stats.funded_txo_sum, error => classifyAddressError(error));
  const load = async (size: number, patience?: number): Promise<Record<string, number>> => {
    const seen: Record<string, number> = {};
    for (const answer of await Promise.all(Array.from({ length: size }, () => read(patience)))) { seen[answer] = (seen[answer] ?? 0) + 1; }
    return seen;
  };
  const until = async (wanted: string, ms: number): Promise<string> => {
    const end = Date.now() + ms; let answer = '';
    while (Date.now() < end && (answer = await read()) !== wanted) { await pause(100); }
    return answer;
  };

  beforeEach(async () => {
    fulcrum = new FakeFulcrum();
    electrs = http.createServer((req, res) => {
      const url = req.url ?? '', last = url.split('/').pop() ?? '';
      res.end(url.endsWith('/blocks/tip/height') ? '20' : url.includes('/block-height/') ? hash(Number(last)) : summary(last));
    });
    Object.assign(config.ELECTRUM, { PORT: await listen(fulcrum.server), ADDRESS_HTTP_URL: 'http://127.0.0.1:' + await listen(electrs) });
    (addressBitcoinClient.rpc.call as jest.Mock).mockImplementation(async (method, params) => method === 'validateaddress'
      ? { isvalid: true, scriptPubKey: '51' } : method === 'getblockchaininfo' ? { chain: 'main', blocks: 20, bestblockhash: hash(20) } : hash(params[0]));
    api = new BitcoindElectrsApi({});
    expect(await until('balance 100', 5000)).toBe('balance 100');
  });
  afterEach(async () => {
    api.closeTransport(); await fulcrum.close();
    electrs.closeAllConnections(); await new Promise(resolve => electrs.close(resolve));
  });

  it('refuses quickly under load, gives every slot back and recovers when the server does', async () => {
    fulcrum.frozen = true;
    const first = await load(200);
    expect(first['balance 100']).toBeUndefined();
    expect(first['address-query-timeout']).toBeGreaterThan(0);
    // Silent by now: nothing more is queued on the stuck server.
    const asked = fulcrum.asked, started = Date.now();
    // Callers with 10 s of patience are refused long before that.
    expect((await load(5, 10000))['balance 100']).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(5000);
    expect(fulcrum.asked).toBe(asked);
    // The dropped connection settles the stranded requests, so the honest reason returns.
    await pause(3500);
    expect(await load(20)).toEqual({ 'address-query-timeout': 20 });
    // Only greetings reached the server meanwhile, one per connection.
    expect(fulcrum.asked - asked).toBeLessThanOrEqual(fulcrum.connections);
    expect(fulcrum.connections).toBeLessThanOrEqual(4);
    fulcrum.thaw();
    expect(await until('balance 100', 5000)).toBe('balance 100');
    expect(await load(100, 14000)).toEqual({ 'balance 100': 100 });
  }, 30000);

  it('recovers when the server restarts behind a connection that stays open', async () => {
    fulcrum.frozen = true;
    await load(130);
    fulcrum.restartBehindTunnel();
    expect(await until('balance 100', 8000)).toBe('balance 100');
    expect(await load(100, 14000)).toEqual({ 'balance 100': 100 });
  }, 30000);

  it('still needs both sources to agree after recovery', async () => {
    fulcrum.frozen = true;
    await load(10);
    fulcrum.confirmed = 99;
    fulcrum.thaw();
    expect(await until('address-source-disagreement', 5000)).toBe('address-source-disagreement');
  }, 30000);
});
