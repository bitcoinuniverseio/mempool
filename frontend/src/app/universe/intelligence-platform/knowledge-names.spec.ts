import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { arrange, findNames, LIGHT_POOL_LOGOS, logoOf, miningNow, POOL_LOGOS, proofOf, slugOf } from './knowledge-names';

const label = (name: string, evidence: any[] = [], category = 'mining_pool'): any => ({ name, entity_id: 'pool-1', category, evidence });
const said = (description: string, reference_uri = 'https://pool.test'): any => ({ evidence_type: 'x', description, reference_uri, verified_at_utc: null });

describe('names on Bitcoin', () => {
  it('splits what a name is recognised by, and repeats nothing', () => {
    const proof = proofOf(label('A', [said('Coinbase tag "/say \\"hi\\"/" in the pools definition.'), said('Coinbase tag "/a/" in the pools definition.'),
      said('Payout address 1PzVut5X6Nx7Mv4JHHKPtVM9Jr9LJ4Rbry in the pools definition.'), said('Said so in public.', '')]));
    expect(proof.marks).toEqual(['/say "hi"/', '/a/']);
    expect(proof.addresses).toEqual(['1PzVut5X6Nx7Mv4JHHKPtVM9Jr9LJ4Rbry']);
    expect(proof.notes).toContain('Said so in public.');
    expect(proof.references).toEqual(['https://pool.test']);
  });

  it('puts pools finding blocks first, largest first, then names with a logo, then the rest by name', () => {
    const active = miningNow({ pools: [{ name: 'Mining-Dutch', slug: 'miningdutch', blockCount: 1 }, { name: 'AntPool', slug: 'antpool', blockCount: 3 }] });
    const { now, others } = arrange([label('zeta'), label('Poolin'), label('Mining-Dutch'), label('Alpha'), label('AntPool')], active);
    expect(now.map((l) => l.name)).toEqual(['AntPool', 'Mining-Dutch']); expect(others.map((l) => l.name)).toEqual(['Poolin', 'Alpha', 'zeta']);
    expect(active.get('antpool')?.share).toBe(0.75);
  });

  it('shows no share when the answer is missing or makes no sense', () => {
    for (const answer of [null, {}, { pools: 'x' }, { pools: [{ name: 'A', slug: 'a', blockCount: -1 }, { name: 'B', blockCount: 2 }, null] }]) { expect(miningNow(answer).size).toBe(0); }
  });

  it('never calls something else a miner because it shares a pool name', () => {
    expect(arrange([label('AntPool', [], 'exchange')], miningNow({ pools: [{ name: 'AntPool', slug: 'antpool', blockCount: 3 }] })).now).toEqual([]);
  });

  it('finds a name by its mark or its address', () => {
    const all = [label('A', [said('Coinbase tag "/zed/" in the pools definition.')]), label('B', [said('Payout address 1Pz in the pools definition.')])];
    expect(findNames(all, '/ZED/').map((l) => l.name)).toEqual(['A']); expect(findNames(all, '1pz').map((l) => l.name)).toEqual(['B']); expect(findNames(all, ' ')).toHaveLength(2);
    expect(slugOf('1THash & 58.com')).toBe('1thash58com');
  });

  it('lists exactly the logos that exist', () => {
    const files = readdirSync('src/resources/mining-pools').filter((file) => !/^(default|unknown)\./.test(file));
    expect([...POOL_LOGOS].sort()).toEqual(files.filter((file) => !file.endsWith('.light.svg')).map((file) => file.replace('.svg', '')).sort());
    expect([...LIGHT_POOL_LOGOS].sort()).toEqual(files.filter((file) => file.endsWith('.light.svg')).map((file) => file.replace('.light.svg', '')).sort());
  });

  it('uses the drawing that shows on the background, and none for a pool without a logo', () => {
    expect(logoOf('Foundry USA', true)).toBe('/resources/mining-pools/foundryusa.light.svg');
    expect(logoOf('Foundry USA', false)).toBe('/resources/mining-pools/foundryusa.svg');
    expect(logoOf('AntPool', true)).toBe('/resources/mining-pools/antpool.svg');
    expect(logoOf('175btc', true)).toBeNull();
  });
});
