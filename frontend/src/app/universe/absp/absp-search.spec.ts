import { describe, expect, it } from 'vitest';
import { classifyUniverseQuery } from '@app/universe/universe-identifier';
import { localCandidates } from '@app/universe/command-center/command-candidates';
import { DBTC } from './absp';
import { abspMatch } from './absp-search';

const OTHER = '0x' + 'ab'.repeat(20), HASH = '0x' + 'cd'.repeat(32);

describe('finding ABSP tokens from the main search', () => {
  it('opens DBTC, any 0x contract and any 0x transaction first', () => {
    for (const text of ['dbtc', '$DBTC', ' DBTC ', 'Hyper-Deflationary Bitcoin', DBTC.address, DBTC.address.toLowerCase()]) { expect(classifyUniverseQuery(text)[0]).toMatchObject({ kind: 'absp', value: 'DBTC', rank: 0 }); }
    expect(classifyUniverseQuery('absp')[0].route).toEqual(['/protocols', 'absp']);
    expect(classifyUniverseQuery(OTHER)[0].route).toEqual(['/protocols', 'absp', OTHER]);
    expect(classifyUniverseQuery(HASH)[0].route).toEqual(['/protocols', 'absp', 'tx', HASH]);
  });
  it('leaves everything Bitcoin already understands alone', () => {
    for (const text of ['cd'.repeat(32), '840000', '840000:1', 'UNCOMMONGOODS', 'ORDI', 'bitcoin', 'db', '0x12', '', 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq']) { expect(abspMatch(text)).toBeNull(); }
  });
  it('offers DBTC while it is being typed, below exact matches', () => { expect(abspMatch('dbt')).toMatchObject({ value: 'DBTC', rank: 4 }); });
  it('never calls it a Bitcoin token in the command list', () => {
    const found = localCandidates('dbtc', '' as any).filter((entry) => entry.path.startsWith('/protocols/absp'));
    expect(found).toHaveLength(1); expect(found[0]).toMatchObject({ kind: 'token', chain: 'BNB Smart Chain', label: 'DBTC' });
  });
});
