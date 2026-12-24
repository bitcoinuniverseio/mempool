import { BLOCK_PAGE_BUDGET_MS, BlockPageSource, readBlockPage } from '../api/bitcoin/block-page-read';

const error = (code?: string | number): Error => Object.assign(new Error('fixture'), code === undefined ? {} : { code });
const never = <T>(): Promise<T> => new Promise<T>(() => undefined);
const source = (whole?: () => Promise<string[]>): jest.Mocked<Required<BlockPageSource<string>>> => ({
  whole: jest.fn(whole), txids: jest.fn(() => Promise.resolve(['a', 'b', 'c'])), transaction: jest.fn((txid: string) => Promise.resolve('tx ' + txid)), progress: jest.fn(),
}) as never;
const turn = async (): Promise<void> => { for (let i = 0; i < 20; i++) { await Promise.resolve(); } };

describe('one page of a block', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { expect(jest.getTimerCount()).toBe(0); jest.useRealTimers(); });

  it('comes from one read of the block', async () => {
    const from = source(() => Promise.resolve(['x']));
    await expect(readBlockPage(from)).resolves.toEqual(['x']);
    expect(from.txids).not.toHaveBeenCalled(); expect(from.transaction).not.toHaveBeenCalled();
  });

  it.each([['its own error', -32603], ['a block that lacks its spent outputs', undefined], ['a block too large for one answer', 'ERPC_SIZE']])('is read one by one when the node answers with %s', async (_, code) => {
    const from = source(() => Promise.reject(error(code)));
    await expect(readBlockPage(from)).resolves.toEqual(['tx a', 'tx b', 'tx c']);
    expect(from.progress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it.each(['ETIMEDOUT', 'ERPC_TRANSPORT', 'ERPC_HTTP', 'ERPC_BODY', 'ERPC_RESPONSE'])('asks no further questions of a node that did not answer: %s', async code => {
    const from = source(() => Promise.reject(error(code)));
    await expect(readBlockPage(from)).rejects.toMatchObject({ code });
    expect(from.txids).not.toHaveBeenCalled(); expect(from.transaction).not.toHaveBeenCalled();
  });

  it('is given up before the gateway does, and the running read stays usable', async () => {
    let finish = (_: string[]): void => undefined; const block = new Promise<string[]>(resolve => { finish = resolve; });
    const from = source(() => block), first = readBlockPage(from).catch(e => e.code);
    jest.advanceTimersByTime(BLOCK_PAGE_BUDGET_MS - 1); await turn();
    await expect(Promise.race([first, Promise.resolve('waiting')])).resolves.toBe('waiting');
    jest.advanceTimersByTime(1);
    await expect(first).resolves.toBe('ETIMEDOUT'); expect(BLOCK_PAGE_BUDGET_MS).toBeLessThan(30_000);
    finish(['x']);
    await expect(readBlockPage(from)).resolves.toEqual(['x']); expect(from.txids).not.toHaveBeenCalled();
  });

  it.each(['the reader leaves', 'the time is up'])('asks for no further transaction once %s', async reason => {
    const from = source(() => Promise.reject(error(-1))), left = new AbortController();
    let answer = (_: string): void => undefined; from.transaction.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
    const page = readBlockPage(from, left.signal).catch(e => e.code); await turn();
    expect(from.transaction).toHaveBeenCalledTimes(1);
    if (reason === 'the reader leaves') { left.abort(); } else { jest.advanceTimersByTime(BLOCK_PAGE_BUDGET_MS); }
    await expect(page).resolves.toBe('ETIMEDOUT');
    answer('tx a'); await turn(); expect(from.transaction).toHaveBeenCalledTimes(1);
  });

  it('asks nothing for a reader who has already left', async () => {
    const from = source(never), left = new AbortController(); left.abort();
    await expect(readBlockPage(from, left.signal)).rejects.toMatchObject({ code: 'ETIMEDOUT' });
    expect(from.whole).not.toHaveBeenCalled();
  });

  it('never passes off a page with a failed transaction as complete', async () => {
    const from = source(() => Promise.reject(error(-1))); from.transaction.mockRejectedValueOnce(error('ERPC_TRANSPORT'));
    await expect(readBlockPage(from)).rejects.toMatchObject({ code: 'ERPC_TRANSPORT' });
  });
});
