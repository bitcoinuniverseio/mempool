import BitcoindElectrsApi from '../api/bitcoin/electrum-api';
import { addressBitcoinClient } from '../api/bitcoin/bitcoin-client';
import { verifyAddressSource } from '../api/bitcoin/address-source-checkpoint';
import { AddressReadAdmission, addressReadAdmission } from '../api/bitcoin/address-read-admission';
import { addressErrorStatus, classifyAddressError } from '../api/bitcoin/address-errors';
import { ElectrumDeadlineError, withElectrumDeadline } from '../api/bitcoin/electrum-deadline';
import { readElectrumUtxoMetadata } from '../api/bitcoin/electrum-utxo-metadata';
import { SHARED_READ_BUDGET_MS, SharedReads } from '../api/bitcoin/shared-reads';
import Client from '@mempool/electrum-client';

jest.mock('@mempool/electrum-client', () => jest.fn());
jest.mock('../api/bitcoin/bitcoin-api', () => ({ __esModule: true, default: class {} }));
jest.mock('../api/bitcoin/bitcoin-client', () => ({ addressBitcoinClient: { validateAddress: jest.fn(), rpc: { call: jest.fn() } } }));
jest.mock('../api/bitcoin/address-source-checkpoint', () => ({ verifyAddressSource: jest.fn() }));
jest.mock('../logger', () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn(), err: jest.fn(), debug: jest.fn() } }));
jest.mock('../config', () => ({ __esModule: true, default: { MEMPOOL: { NETWORK: 'mainnet' }, ELECTRUM: { HOST: '127.0.0.1', PORT: 50011 }, ESPLORA: { MAX_BEHIND_TIP: 2 } } }));

const SCRIPT = 'd'.repeat(64), HASH = 'a'.repeat(64);
const proof = { blockHeight: 100, blockHash: HASH, genesisHash: 'c'.repeat(64), network: 'mainnet', signetChallenge: null, verifiedAt: '' };
const row = (vout: number): object => ({ tx_hash: 'b'.repeat(64), tx_pos: vout, height: 100, value: 10000 });
const turn = async (): Promise<void> => { for (let i = 0; i < 60; i++) { await Promise.resolve(); } };
const outcome = (read: Promise<unknown>): Promise<unknown> => read.then(value => value, error => classifyAddressError(error));

describe('unspent outputs asked for by many readers at once', () => {
  let api: any, unspent: jest.Mock, balance: jest.Mock, tip: jest.Mock, core: jest.Mock;
  const held = new Map<string, number>();
  const read = (script = SCRIPT, signal?: AbortSignal): Promise<any> => addressReadAdmission.run(() => api.$getScriptHashUtxos(script, signal));
  const readers = (count: number, script = SCRIPT): Promise<any>[] => Array.from({ length: count }, () => read(script));

  beforeEach(() => {
    jest.clearAllMocks();
    unspent = jest.fn(async () => [row(0), row(1)]); tip = jest.fn(async () => 100);
    // What the index says it holds follows from its own list, unless a test says otherwise.
    held.clear(); balance = jest.fn(async (script: string) => ({ confirmed: held.get(script) ?? 0, unconfirmed: 0 }));
    (Client as unknown as jest.Mock).mockImplementation(() => ({ initElectrum: () => Promise.resolve(), request: (method: string, [script]: string[]) => method === 'blockchain.scripthash.get_balance' ? balance(script) : Promise.reject(new Error(method)),
      blockchainScripthash_listunspent: async (script: string) => { const rows = await unspent(script); held.set(script, rows.reduce((sum: number, item: any) => sum + item.value, 0)); return rows; } }));
    core = addressBitcoinClient.rpc.call as jest.Mock;
    core.mockImplementation(async (method: string) => method === 'getblockhash' ? HASH : { hash: HASH, height: 100, time: 1700000000 });
    (verifyAddressSource as jest.Mock).mockReset().mockResolvedValue(proof);
    api = new BitcoindElectrsApi({}); api.$getIndexedTip = tip;
  });
  afterEach(() => { jest.useRealTimers(); });

  it('16 readers of one script cost one question, one pair of node calls and both proofs', async () => {
    const answers = await Promise.all(readers(16));
    expect(answers.every(rows => rows.length === 2 && rows[1].status.block_hash === HASH)).toBe(true);
    expect([tip, unspent, core, verifyAddressSource].map(mock => (mock as jest.Mock).mock.calls.length)).toEqual([1, 1, 2, 2]);
  });

  it('different scripts at the same time are read separately and never mixed up', async () => {
    unspent.mockImplementation(async (script: string) => Array.from({ length: Number(script[0]) }, (_, vout) => row(vout)));
    const scripts = Array.from({ length: 32 }, (_, i) => String(i % 8).repeat(64));
    const answers = await Promise.all(scripts.map(script => read(script)));
    expect(answers.map(rows => rows.length)).toEqual(scripts.map(script => Number(script[0])));
    expect(unspent).toHaveBeenCalledTimes(8);
  });

  it('a reader who comes after the question was sent never gets that answer, and ten of them share the next one', async () => {
    let answerFirst!: (rows: object[]) => void;
    unspent.mockImplementationOnce(() => new Promise(resolve => { answerFirst = resolve; })).mockImplementation(async () => [row(0)]);
    const first = read(); await turn();
    const late = readers(10); await turn();
    expect(unspent).toHaveBeenCalledTimes(1);
    answerFirst([]);
    expect(await first).toEqual([]);
    expect((await Promise.all(late)).map(rows => rows.length)).toEqual(Array(10).fill(1));
    expect(unspent).toHaveBeenCalledTimes(2);
  });

  it('an index that hides its limit behind an empty list is never believed', async () => {
    unspent.mockImplementation(async () => []); balance.mockImplementation(async () => ({ confirmed: 432614451, unconfirmed: 0 }));
    const answer = await outcome(read());
    expect(answer).toBe('address-history-too-large'); expect(addressErrorStatus(answer as never)).toBe(413);
    expect(unspent).toHaveBeenCalledTimes(3);
  });

  it('the same when only the unconfirmed outputs are listed', async () => {
    unspent.mockImplementation(async () => [{ ...row(0), height: 0 }]); balance.mockImplementation(async () => ({ confirmed: 432614451, unconfirmed: 10000 }));
    expect(await outcome(read())).toBe('address-history-too-large');
  });

  it('a list that lacks one output is a failure, not an answer', async () => {
    balance.mockImplementation(async () => ({ confirmed: 30000, unconfirmed: 0 }));
    expect(await outcome(read())).toBe('upstream-unavailable');
  });

  it.each([['a failed balance', async () => { throw Object.assign(new Error('gone'), { code: 'ECONNRESET' }); }], ['a balance that is no number', async () => ({ confirmed: null, unconfirmed: 0 })]])('%s does not prove that a script is empty', async (_, answer) => {
    unspent.mockImplementation(async () => []); balance.mockImplementation(answer as never);
    expect(await outcome(read())).toBe('upstream-unavailable');
  });

  it('a payment that arrives between the two questions is read again, not refused', async () => {
    balance.mockImplementationOnce(async () => ({ confirmed: 20000, unconfirmed: 10000 }));
    unspent.mockImplementationOnce(async () => [row(0), row(1)]).mockImplementation(async () => [row(0), row(1), { ...row(2), height: 0 }]);
    balance.mockImplementation(async () => ({ confirmed: 20000, unconfirmed: 10000 }));
    expect(await read()).toHaveLength(3); expect(unspent).toHaveBeenCalledTimes(2);
  });

  it('a script whose confirmed outputs are all being spent is really empty', async () => {
    unspent.mockImplementation(async () => []); balance.mockImplementation(async () => ({ confirmed: 10000, unconfirmed: -10000 }));
    expect(await read()).toEqual([]); expect(unspent).toHaveBeenCalledTimes(1);
  });

  it('a genuinely empty script is empty, and nothing is kept for the next reader', async () => {
    unspent.mockImplementationOnce(async () => []);
    expect(await Promise.all(readers(3))).toEqual([[], [], []]);
    expect(await read()).toHaveLength(2);
  });

  it('a failure reaches every reader as a failure, and a retry asks again', async () => {
    unspent.mockImplementationOnce(async () => { throw Object.assign(new Error('gone'), { code: 'ECONNRESET' }); });
    expect(await Promise.all(readers(16).map(outcome))).toEqual(Array(16).fill('upstream-unavailable'));
    expect(await Promise.all(readers(4))).toEqual(Array(4).fill([expect.anything(), expect.anything()]));
    expect(unspent).toHaveBeenCalledTimes(2);
  });

  it.each([null, undefined, 'busy', {}])('an answer of %p is a failure, not an empty list', async answer => {
    unspent.mockImplementation(async () => answer);
    expect(await outcome(read())).toBe('upstream-unavailable');
  });

  it('a block replaced during the read refuses the answer to every reader, and a retry follows the new chain', async () => {
    const replaced = { ...proof, blockHash: 'e'.repeat(64) };
    (verifyAddressSource as jest.Mock).mockReset().mockResolvedValueOnce(proof).mockResolvedValue(replaced);
    const results = await Promise.all(readers(8).map(reader => reader.then(() => 'answered', error => error.message)));
    expect(results).toEqual(Array(8).fill('Address source changed during UTXO acquisition'));
    expect(await read()).toHaveLength(2);
  });

  it('the proof after the read starts after the answer', async () => {
    const order: string[] = [];
    (verifyAddressSource as jest.Mock).mockImplementation(async () => { order.push('proof'); return proof; });
    unspent.mockImplementation(async () => { order.push('answer'); return [row(0)]; });
    await Promise.all(readers(5));
    expect(order).toEqual(['proof', 'answer', 'proof']);
  });

  it('one reader leaving disturbs nobody', async () => {
    let answer!: (rows: object[]) => void;
    unspent.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
    const leaving = new AbortController(), first = outcome(read(SCRIPT, leaving.signal)), others = readers(3);
    await turn(); leaving.abort();
    expect(await first).toBe('address-query-timeout');
    answer([row(0)]);
    expect((await Promise.all(others)).map(rows => rows.length)).toEqual([1, 1, 1]);
    expect(unspent).toHaveBeenCalledTimes(1);
  });

  it('when all leave before the question, it is never sent', async () => {
    let known!: (height: number) => void;
    tip.mockImplementationOnce(() => new Promise(resolve => { known = resolve; }));
    const leaving = new AbortController(), reader = outcome(read(SCRIPT, leaving.signal));
    await turn(); leaving.abort(); await reader; known(100); await turn();
    expect(unspent).not.toHaveBeenCalled();
    expect(await read()).toHaveLength(2);
  });

  it('when all leave after it, the node is not asked for blocks, and impatient retries do not pile up', async () => {
    let answer!: (rows: object[]) => void;
    unspent.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
    for (let retry = 0; retry < 5; retry++) {
      const leaving = new AbortController(), reader = outcome(read(SCRIPT, leaving.signal));
      await turn(); leaving.abort(); expect(await reader).toBe('address-query-timeout');
    }
    expect(unspent).toHaveBeenCalledTimes(1);
    answer([row(0)]); await turn();
    expect(core).not.toHaveBeenCalled();
    expect(await read()).toHaveLength(2);
  });

  it('a reader is told about the timeout before the public gateway gives up', async () => {
    jest.useFakeTimers();
    unspent.mockImplementation(() => new Promise(() => undefined));
    const reader = outcome(read()); await turn();
    jest.advanceTimersByTime(SHARED_READ_BUDGET_MS); await turn();
    expect(await reader).toBe('address-query-timeout');
    expect(SHARED_READ_BUDGET_MS).toBeLessThan(30_000);
  });

  it('a silent index is refused at once as a timeout', async () => {
    api.silence.assertAnswering = (): void => { throw Object.assign(new Error('silent'), { code: 'ETIMEDOUT' }); };
    expect(await outcome(read())).toBe('address-query-timeout');
    expect(tip).not.toHaveBeenCalled();
  });
});

describe('admission of shared reads', () => {
  it('the last reader keeps a place until the raw request has settled, the others give theirs back', async () => {
    const admission = new AddressReadAdmission(3), reads = new SharedReads<number>(25_000, admission);
    let settle!: (value: number) => void;
    const leaving = [new AbortController(), new AbortController()];
    const read = (signal?: AbortSignal): Promise<number> => admission.run(() => reads.read('key', step =>
      step.ask(() => admission.track(() => new Promise<number>(resolve => { settle = resolve; }))), signal));
    const both = leaving.map(({ signal }) => outcome(read(signal))); await turn();
    leaving.forEach(controller => controller.abort()); await Promise.all(both); await turn();
    let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; });
    const taken = [admission.run(() => held), admission.run(() => held)];
    await expect(admission.run(async () => 1)).rejects.toMatchObject({ code: 'EADDRESSBUSY' });
    settle(1); await turn();
    await expect(admission.run(async () => 1)).resolves.toBe(1);
    release(); await Promise.all(taken);
  });

  it('the first reader leaving does not refuse the later requests of the shared read', async () => {
    const admission = new AddressReadAdmission(4), reads = new SharedReads<number>(25_000, admission), leaving = new AbortController();
    let settle!: () => void;
    const read = (signal?: AbortSignal): Promise<number> => admission.run(() => reads.read('key', async step => {
      await step.ask(() => admission.track(() => new Promise<void>(resolve => { settle = resolve; })));
      return admission.track(async () => 7);
    }, signal));
    const first = outcome(read(leaving.signal)), second = read(); await turn();
    leaving.abort(); await first; settle();
    await expect(second).resolves.toBe(7);
  });
});

describe('a deadline is a timeout, a failure is not', () => {
  const status = (read: Promise<unknown>): Promise<number> => read.then(() => 200, error => addressErrorStatus(classifyAddressError(error)));
  const pending = (): Promise<never> => new Promise(() => undefined);

  it('Electrum, block details and a wrapped deadline answer 504', async () => {
    expect(await status(withElectrumDeadline(pending(), 'blockchain.scripthash.listunspent', 10))).toBe(504);
    expect(await status(readElectrumUtxoMetadata([row(0) as any], pending, 10))).toBe(504);
    expect(classifyAddressError(new ElectrumDeadlineError('blockchain.scripthash.get_history', 1))).toBe('address-query-timeout');
  });
  it('one failed block ends the others, and that is no timeout', async () => {
    const rows = [1, 2, 3, 4].map(height => ({ ...row(height), height })) as any;
    const reader = (_method: string, [height]: any[], signal: AbortSignal): Promise<any> => height === 3 ? Promise.reject(new Error('RPC response status 503'))
      : new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('RPC request cancelled'))));
    expect(await status(readElectrumUtxoMetadata(rows, reader, 5_000))).toBe(502);
  });
});
