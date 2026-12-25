import mempool from '../api/mempool';
import BitcoinApi from '../api/bitcoin/bitcoin-api';

jest.mock('../api/bitcoin/bitcoin-api-factory', () => ({ __esModule: true, default: {}, bitcoinCoreApi: {} }));
jest.mock('../api/blocks', () => ({ __esModule: true, default: { getCurrentBlockHeight: () => 978925 } }));
jest.mock('../api/mempool', () => ({ __esModule: true, default: { getMempool: jest.fn(() => ({})) } }));
jest.mock('../logger', () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn(), err: jest.fn(), debug: jest.fn(), tags: {} } }));

const id = (n: number): string => n.toString(16).padStart(64, '0');
const CHILD = id(0xffff), BLOCK = 'b'.repeat(64);
const script = { hex: '0014' + 'a'.repeat(40), asm: '0 ' + 'a'.repeat(40), type: 'witness_v0_keyhash', address: 'bc1qexample' };
const parentValue = (n: number): number => 0.00001 * (n + 1);
const missing = (): Error => Object.assign(new Error('No such mempool or blockchain transaction'), { code: -5 });
const later = (ms = 1): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** A node, a payment of `inputs` inputs that all spend different transactions, and what it was asked. */
function node(inputs: number, options: { confirmed?: boolean; undo?: boolean; perParent?: number } = {}) {
  const asked: string[] = []; let open = 0, most = 0; let fail: ((txid: string) => Error | null) = () => null;
  const each = options.perParent ?? 1;
  const vin = Array.from({ length: inputs }, (_, n) => ({ txid: id(1 + Math.floor(n / each)), vout: n % each, scriptSig: { hex: '', asm: '' }, sequence: 1, txinwitness: [] }));
  const total = vin.reduce((sum, input) => sum + Math.round(parentValue(input.vout) * 1e8), 0);
  const child = { txid: CHILD, version: 2, locktime: 0, size: 100, weight: 400, vin, vout: [{ n: 0, value: (total - 777) / 1e8, scriptPubKey: script }], ...(options.confirmed ? { confirmations: 3, blockhash: BLOCK } : {}) };
  const client = {
    getRawTransaction: async (txid: string, verbosity: number | boolean): Promise<unknown> => {
      asked.push(txid === CHILD ? 'child ' + Number(verbosity) : 'parent ' + parseInt(txid, 16)); most = Math.max(most, ++open);
      await later(); open--; const error = fail(txid); if (error) { throw error; }
      if (txid !== CHILD) { return { txid, vin: [], vout: Array.from({ length: each }, (_, n) => ({ n, value: parentValue(n), scriptPubKey: script })) }; }
      return structuredClone(verbosity === 2 && options.undo !== false && options.confirmed ? { ...child, vin: vin.map(input => ({ ...input, prevout: { value: parentValue(input.vout), scriptPubKey: script } })) } : child);
    },
    getBlockHeader: async (): Promise<unknown> => ({ hash: BLOCK, height: 5, time: 1000, confirmations: 3 }),
    getMempoolEntry: async (): Promise<unknown> => ({ fees: { base: 0.00000777 } }),
    getBlock: async (): Promise<unknown> => { throw missing(); }, getBlockHash: async (): Promise<unknown> => { throw missing(); },
  };
  const api = new BitcoinApi(client);
  return { api, asked, most: () => most, failWith: (rule: typeof fail) => { fail = rule; }, parents: () => asked.filter(question => question.startsWith('parent')) };
}
const complete = (tx: any, inputs: number): void => {
  expect(tx.vin).toHaveLength(inputs); expect(tx.vin.every((vin: any) => vin.prevout?.value > 0 && vin.prevout.scriptpubkey === script.hex && !vin.lazy)).toBe(true); expect(tx.fee).toBe(777);
};

describe('what the inputs of a transaction spend', () => {
  it('a confirmed payment with 131 inputs costs the node two questions, not 131', async () => {
    const { api, asked } = node(131, { confirmed: true });
    const tx = await api.$getRawTransaction(CHILD, false, true); complete(tx, 131);
    expect(tx.status).toMatchObject({ confirmed: true, block_height: 5 }); expect(asked).toEqual(['child 1', 'child 2']);
  });

  it('a confirmed payment with few inputs does not make the node read a whole block', async () => {
    const { api, asked } = node(3, { confirmed: true });
    complete(await api.$getRawTransaction(CHILD, false, true), 3); expect(asked).toEqual(['child 1', 'parent 1', 'parent 2', 'parent 3']);
  });

  it.each([['the node has no undo data', { confirmed: true, undo: false }], ['the payment is unconfirmed', {}]])('reads every parent once and at most four at a time when %s', async (_, options) => {
    const { api, parents, most } = node(130, { ...options, perParent: 2 });
    complete(await api.$getRawTransaction(CHILD, false, true), 130);
    expect(parents()).toHaveLength(65); expect(new Set(parents()).size).toBe(65); expect(most()).toBeLessThanOrEqual(4);
  });

  it('visitors of the same payment share the parents, and a later one needs none, but each asks for the state itself', async () => {
    const { api, asked, parents } = node(40);
    const answers = await Promise.all(Array.from({ length: 8 }, () => api.$getRawTransaction(CHILD, false, true))); answers.forEach(tx => complete(tx, 40));
    expect(parents()).toHaveLength(40); await api.$getRawTransaction(CHILD, false, true);
    expect(parents()).toHaveLength(40); expect(asked.filter(question => question === 'child 1')).toHaveLength(9);
    answers[0].vin[0].prevout!.value = 1; complete(answers[1], 40);
  });

  it('a retry after a failure goes on where the first attempt ended', async () => {
    const { api, parents, failWith } = node(40);
    failWith(txid => txid === id(30) ? Object.assign(new Error('gone'), { code: 'ERPC_TRANSPORT' }) : null);
    await expect(api.$getRawTransaction(CHILD, false, true)).rejects.toMatchObject({ code: 'ERPC_TRANSPORT' });
    const first = parents().length; expect(first).toBeLessThan(35); failWith(() => null);
    complete(await api.$getRawTransaction(CHILD, false, true), 40); expect(parents().length).toBeLessThanOrEqual(44);
  });

  it('a silent node gets no question for each parent after the one for the whole payment failed', async () => {
    const { api, asked, failWith } = node(131, { confirmed: true }); let seen = 0;
    failWith(txid => txid === CHILD && ++seen > 1 ? Object.assign(new Error('late'), { code: 'ETIMEDOUT' }) : null);
    await expect(api.$getRawTransaction(CHILD, false, true)).rejects.toMatchObject({ code: 'ETIMEDOUT' }); expect(asked).toEqual(['child 1', 'child 2']);
  });

  it('a missing parent never makes the payment itself look missing', async () => {
    const { api, failWith } = node(3); failWith(txid => txid === id(2) ? missing() : null);
    const error: any = await api.$getRawTransaction(CHILD, false, true).then(() => null, e => e);
    expect(error).toBeInstanceOf(Error); expect(error.code).toBeUndefined(); expect(error.message).not.toMatch(/no such/i);
  });

  it('takes parents that wait in the mempool from memory', async () => {
    (mempool.getMempool as jest.Mock).mockReturnValue({ [id(1)]: { vout: [{ value: 1000, scriptpubkey: script.hex }] } });
    const { api, parents } = node(2); complete(await api.$getRawTransaction(CHILD, false, true), 2); expect(parents()).toEqual(['parent 2']);
    (mempool.getMempool as jest.Mock).mockReturnValue({});
  });

  it('a payment in the mempool with 131 inputs reads its parents at most four at a time', async () => {
    const { api, parents, most } = node(131), waiting: any = { txid: CHILD, vin: Array.from({ length: 131 }, (_, n) => ({ txid: id(n + 1), vout: 0, prevout: null, witness: [], scriptsig: '' })), vout: [], status: { confirmed: false }, fee: 777, version: 2, locktime: 0, weight: 400, size: 100, vsize: 100 };
    (mempool.getMempool as jest.Mock).mockImplementation(() => ({ [CHILD]: waiting }));
    expect((await api.$getRawTransaction(CHILD, false, true)).vin.every(vin => vin.prevout!.value === 1000)).toBe(true);
    expect(parents()).toHaveLength(131); expect(most()).toBe(4); (mempool.getMempool as jest.Mock).mockReset().mockReturnValue({});
  });

  it.each([[13, 777], [14, -1]])('a list shows 13 inputs: with %i the fee is %i', async (inputs, fee) => {
    const { api } = node(inputs, { confirmed: true }), tx = await api.$getRawTransaction(CHILD, false, true, true);
    expect(tx.fee).toBe(fee); expect(tx.vin.filter(vin => vin.prevout)).toHaveLength(13); expect(tx.vin.filter((vin: any) => vin.lazy)).toHaveLength(inputs - 13);
  });
});
