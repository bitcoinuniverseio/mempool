import { ZcashPrivateTrendReader, trendHeights } from './zcash-private-trend';
import { zebraAtTip } from './zcash-owned-reader';
import { ZcashPrivacyService } from './zcash-privacy.service';
import { ZCASH_GENESIS } from './zcash-owned-reader';

const TIP = 3706667;
function fixture(mutate?: (block: any) => void) {
  return {implementation: 'zebra' as const, ready: jest.fn().mockResolvedValue(true), call: jest.fn(async (method: string, params: unknown[]) => {
    if (method === 'getblockchaininfo') return {chain: 'main', blocks: TIP};
    const height = Number(params[0]);
    const block = {height, time: 1500000000 + height, chainSupply: {chainValueZat: 60}, valuePools: ['transparent', 'sprout', 'sapling', 'orchard', 'lockbox', 'ironwood', 'fdldf'].map((id, index) => ({id, chainValueZat: index === 0 ? 39 : index}))};
    mutate?.(block); return block;
  })};
}
describe('private balance trend', () => {
  it('spaces heights evenly in time across the block time changes', () => {
    const heights = trendHeights(TIP);
    expect(heights.length).toBeGreaterThan(45);
    expect(heights.every((height, index) => index === 0 || height > heights[index - 1])).toBe(true);
    expect(heights.at(-1)).toBeLessThan(TIP - 999);
  });
  it('reads each old block once and shares one read between visitors', async () => {
    const reader = fixture(); const trend = new ZcashPrivateTrendReader(reader);
    const [first, second] = await Promise.all([trend.read('mainnet'), trend.read('mainnet')]);
    expect(second).toBe(first);
    expect(first.points[0]).toMatchObject({supplyZat: '60', privateZat: {sprout: '1', sapling: '2', orchard: '3', ironwood: '5'}});
    const calls = reader.call.mock.calls.length;
    await trend.read('mainnet');
    expect(reader.call.mock.calls.length).toBe(calls + 1);
  });
  it('rejects balances that do not add up, and other networks', async () => {
    await expect(new ZcashPrivateTrendReader(fixture(block => {block.chainSupply.chainValueZat = 61;})).read('mainnet')).rejects.toMatchObject({code: 'invalid-pool-evidence'});
    await expect(new ZcashPrivateTrendReader(fixture()).read('testnet')).rejects.toMatchObject({status: 404});
  });
});
describe('Zebra without its health server', () => {
  const info = {chain: 'main', blocks: 100, estimatedheight: 110, verificationprogress: 0.99999};
  it('is ready near its own estimated tip only', () => {
    expect(zebraAtTip(info)).toBe(true);
    expect(zebraAtTip({...info, estimatedheight: 125})).toBe(false);
    expect(zebraAtTip({...info, verificationprogress: 0.9})).toBe(false);
    expect(zebraAtTip({...info, chain: 'test'})).toBe(false);
    expect(zebraAtTip({})).toBe(false);
  });
});
describe('shared pool summary', () => {
  function reader() {
    const tip = 'a'.repeat(64);
    return {implementation: 'zebra' as const, ready: jest.fn().mockResolvedValue(true), call: jest.fn(async (method: string, params: unknown[]) => method === 'getblockhash' ? params[0] === 0 ? ZCASH_GENESIS.mainnet : tip
      : {chain: 'main', blocks: TIP, bestblockhash: tip, consensus: {chaintip: '42e13092', nextblock: '42e13092'}, chainSupply: {chainValueZat: 10}, valuePools: ['transparent', 'sprout', 'sapling', 'orchard', 'lockbox', 'ironwood', 'fdldf'].map((id, index) => ({id, chainValueZat: index === 0 ? 10 : 0}))})};
  }
  it('answers many visitors from one read and covers a short outage with the last answer', /** @asyncUnsafe */ async () => {
    jest.useFakeTimers();
    try {
      const source = reader(); const service = new ZcashPrivacyService(source);
      const answers = await Promise.all([1, 2, 3, 4].map(() => service.$getSummary('mainnet')));
      expect(new Set(answers).size).toBe(1);
      const calls = source.call.mock.calls.length;
      await service.$getSummary('mainnet'); expect(source.call.mock.calls.length).toBe(calls);
      jest.setSystemTime(Date.now() + 20000); source.call.mockRejectedValue(new Error('down'));
      expect(await service.$getSummary('mainnet')).toBe(answers[0]);
      jest.setSystemTime(Date.now() + 300000);
      await expect(service.$getSummary('mainnet')).rejects.toThrow();
    } finally {jest.useRealTimers();}
  });
});
