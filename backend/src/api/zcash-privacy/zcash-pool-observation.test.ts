import { observeZcashPools } from './zcash-pool-observation';
import { ZCASH_GENESIS } from './zcash-owned-reader';
const tip = 'a'.repeat(64);
function fixture(mutate?: (info: any, count: number) => void) {
  let count = 0;
  const call = jest.fn(async (method: string, params: unknown[]) => {
    if (method === 'getblockhash') return params[0] === 0 ? ZCASH_GENESIS.testnet : tip;
    const info = {chain: 'test', blocks: 280000, bestblockhash: tip, consensus: {chaintip: '76b809bb', nextblock: '76b809bb'}, chainSupply: {chainValueZat: 100000003}, valuePools: ['transparent', 'sprout', 'sapling', 'orchard', 'lockbox', 'ironwood'].map((id, index) => ({id, chainValueZat: index === 0 ? 100000000 : index === 3 ? 3 : 0, monitored: index === 0 || index === 3}))};
    mutate?.(info, ++count); return info;
  });
  return {implementation: 'zebra' as const, ready: jest.fn().mockResolvedValue(true), call};
}
describe('checkpoint-bound Zcash node pool accounting', () => {
  it('retains exact atomic values, Ironwood zero, and unknown history instead of fabricated circulation', async () => {
    const result = await observeZcashPools(fixture(), 'testnet');
    expect(result.nodeAccountedSupplyZec).toBe('1.00000003');
    expect(result.totalShieldedSupplyZat).toBe('3');
    expect(result.pools.find(pool => pool.id === 'orchard')?.balanceZec).toBe('0.00000003');
    expect(result.pools.find(pool => pool.id === 'ironwood')).toMatchObject({balanceZat: '0', monitored: false, txCount: null});
    expect(result).toMatchObject({totalCirculatingSupplyZat: null, recentFlows: null, historyStatus: 'unavailable', source: {genesis: ZCASH_GENESIS.testnet, tipHash: tip}});
  });
  it.each(['duplicate', 'missing', 'unsafe', 'sum', 'branch', 'network'])('rejects malformed source %s', async mutation => {
    const reader = fixture(info => {
      if (mutation === 'duplicate') info.valuePools[5].id = 'sprout';
      if (mutation === 'missing') info.valuePools.splice(5, 1);
      if (mutation === 'unsafe') info.valuePools[0].chainValueZat = Number.MAX_SAFE_INTEGER + 1;
      if (mutation === 'sum') info.chainSupply.chainValueZat++;
      if (mutation === 'branch') info.consensus.chaintip = 'wrong';
      if (mutation === 'network') info.chain = 'main';
    });
    await expect(observeZcashPools(reader, 'testnet')).rejects.toThrow();
  });
  // Zebra 8.0.1 answers: seven pools that sum to chainSupply, with the NSM balance reported beside them.
  function mainnet(blocks: number, chaintip: string, nextblock: string, mutate?: (info: any) => void) {
    const call = jest.fn(async (method: string, params: unknown[]) => {
      if (method === 'getblockhash') return params[0] === 0 ? ZCASH_GENESIS.mainnet : tip;
      const amounts = {transparent: 1000, sprout: 20, sapling: 300, orchard: 4000, lockbox: 50, ironwood: 600, fdldf: 7};
      const info = {chain: 'main', blocks, bestblockhash: tip, consensus: {chaintip, nextblock}, chainSupply: {chainValueZat: 5977},
        valuePools: Object.entries(amounts).map(([id, chainValueZat]) => ({id, chainValueZat, monitored: true})), nsmValueBalance: {id: 'nsm', chainValueZat: 900, monitored: true}};
      mutate?.(info); return info;
    });
    return {implementation: 'zebra' as const, ready: jest.fn().mockResolvedValue(true), call};
  }
  const withoutFdldf = (info: any) => { info.valuePools.pop(); info.chainSupply.chainValueZat -= 7; };
  it.each([
    [3543403, '37a5165b', '37a5165b'], [3543404, '37a5165b', '77190ad9'], [3543405, '77190ad9', '77190ad9'],
    [3684998, '77190ad9', '77190ad9'], [3684999, '77190ad9', '42e13092'], [3685000, '42e13092', '42e13092'], [3706209, '42e13092', '42e13092'],
  ])('observes mainnet height %i under branch %s, next %s', async (height, chaintip, nextblock) => {
    const result = await observeZcashPools(mainnet(height, chaintip, nextblock), 'mainnet');
    expect(result).toMatchObject({tipHeight: height, nodeAccountedSupplyZat: '5977', totalShieldedSupplyZat: '4920', source: {branchId: chaintip, nextBranchId: nextblock}});
    expect(result.pools).toHaveLength(7);
    expect(result.pools.find(pool => pool.id === 'fdldf')).toMatchObject({name: 'Future Dev and Legal Defense Fund', balanceZat: '7', shielded: false});
    expect(result.pools.some(pool => (pool.id as string) === 'nsm')).toBe(false);
  });
  it.each([
    [3543404, '37a5165b', '37a5165b'], [3543405, '37a5165b', '77190ad9'],
    [3684999, '77190ad9', '77190ad9'], [3685000, '77190ad9', '42e13092'], [3706209, '42e13092', 'fffffffd'],
  ])('refuses mainnet height %i reported under branch %s, next %s', async (height, chaintip, nextblock) => {
    await expect(observeZcashPools(mainnet(height, chaintip, nextblock), 'mainnet')).rejects.toMatchObject({code: 'unavailable-branch'});
  });
  it('needs the FDLDF pool from NU8 and accepts an earlier six-pool node before it', async () => {
    await expect(observeZcashPools(mainnet(3685000, '42e13092', '42e13092', withoutFdldf), 'mainnet')).rejects.toMatchObject({code: 'invalid-pool-evidence'});
    await expect(observeZcashPools(mainnet(3684999, '77190ad9', '42e13092', withoutFdldf), 'mainnet')).resolves.toMatchObject({nodeAccountedSupplyZat: '5970'});
  });
  it('refuses a pool it does not know instead of dropping it from the total', async () => {
    const reader = mainnet(3706209, '42e13092', '42e13092', info => { info.valuePools[6].id = 'nsm'; });
    await expect(observeZcashPools(reader, 'mainnet')).rejects.toMatchObject({code: 'invalid-pool-evidence'});
  });
  it('answers as soon as an unready node becomes ready', async () => {
    const reader = mainnet(3706209, '42e13092', '42e13092'); reader.ready.mockResolvedValueOnce(false);
    await expect(observeZcashPools(reader, 'mainnet')).rejects.toMatchObject({code: 'unavailable-checkpoint'});
    await expect(observeZcashPools(reader, 'mainnet')).resolves.toMatchObject({tipHeight: 3706209});
  });
  it('rejects changed accounting at the same purported checkpoint', async () => {
    await expect(observeZcashPools(fixture((info, count) => {if (count === 2) info.valuePools[0].chainValueZat++;}), 'testnet')).rejects.toMatchObject({code: 'source-changed', status: 409});
  });
  it('rejects a syncing source before any pool result or block lookup', async () => {
    const reader = fixture(); reader.ready.mockResolvedValue(false);
    await expect(observeZcashPools(reader, 'testnet')).rejects.toMatchObject({code: 'unavailable-checkpoint'});
    expect(reader.call).toHaveBeenCalledTimes(1);
  });
  it('bounds an unresponsive injected readiness provider and releases capacity', async () => {
    jest.useFakeTimers();
    try {
      const reader = fixture(); reader.ready.mockImplementation(() => new Promise(() => {}));
      const result = expect(observeZcashPools(reader, 'testnet')).rejects.toMatchObject({code: 'source-timeout'});
      await jest.advanceTimersByTimeAsync(15000); await result;
      await expect(observeZcashPools(fixture(), 'testnet')).resolves.toMatchObject({tipHeight: 280000});
    } finally {jest.useRealTimers();}
  });
});
